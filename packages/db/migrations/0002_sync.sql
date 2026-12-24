-- Cascade · 0002 · sync: applying a device's notes exactly once, pulling what changed, and
-- dealing. Every statement is idempotent, so the whole file can be run more than once.

-- A device's clock may be wrong. What it says of the future is taken as now, so that one bad
-- clock cannot hold a row against every other device.
create or replace function public.cr_moment(said text)
returns timestamptz language sql stable as $fn$
  select least(coalesce(said::timestamptz, now()), now());
$fn$;

-- One note, as its own function so that a refusal undoes only itself.
--   open | later | keep | remove | done   { item, at, kept? }
--   place    { item, at, place }            the furthest place wins
--   undo     { item, at, state, kept? }     back to what it was: the only way out of finished
--   listen   { number, at, second, duration?, device? }   the latest listening wins
--   heard    { number, at, heard }
--   list     { number, at, on }
--   settings { at, changes: { theme?, text_size?, speed?, widths? } }
create or replace function public.cr_apply_note(note jsonb)
returns void language plpgsql as $fn$
declare
  kind text := note ->> 'kind';
  moment timestamptz := public.cr_moment(note ->> 'at');
  item uuid := (note ->> 'item')::uuid;
  episode int := (note ->> 'number')::int;
  c jsonb := coalesce(note -> 'changes', '{}'::jsonb);
  s public.cr_states;
  wanted text;
begin
  if kind in ('open', 'later', 'keep', 'remove', 'done', 'place', 'undo') then
    if item is null or not exists (select 1 from public.cr_items i where i.id = item) then
      raise exception 'There is no such item' using errcode = 'P0002';
    end if;
    insert into public.cr_states (item_id, at) values (item, '-infinity') on conflict (item_id) do nothing;
    select * into s from public.cr_states where item_id = item for update;

    if kind = 'place' then
      update public.cr_states set place = greatest(place, least(greatest((note ->> 'place')::real, 0), 1)) where item_id = item;
      return;
    end if;
    if kind = 'undo' then
      if s.at > moment then return; end if;
      wanted := coalesce(note ->> 'state', 'table');
      perform set_config('cr.undo', 'yes', true);
      update public.cr_states set state = wanted, kept = coalesce((note ->> 'kept')::boolean, kept), at = moment where item_id = item;
      perform set_config('cr.undo', '', true);
      return;
    end if;
    -- Finished wins over anything; keeping something is not a way back from it either.
    if kind = 'done' then
      if s.state <> 'finished' then
        update public.cr_states set state = 'finished', place = 1, at = moment where item_id = item;
      end if;
      return;
    end if;
    if kind = 'keep' then
      update public.cr_states set kept = coalesce((note ->> 'kept')::boolean, true) where item_id = item;
      return;
    end if;
    if s.state = 'finished' or s.at > moment then return; end if;
    -- Opening something kept for later leaves it there: it is still the owner's to come back to.
    if kind = 'open' and s.state <> 'table' then return; end if;
    update public.cr_states
       set state = case kind when 'open' then 'open' when 'later' then 'later' else 'removed' end, at = moment
     where item_id = item;
    return;
  end if;

  if kind in ('listen', 'heard', 'list') then
    if episode is null or not exists (select 1 from public.cr_episodes e where e.number = episode) then
      raise exception 'There is no such episode' using errcode = 'P0002';
    end if;
    insert into public.cr_listens (number, at) values (episode, '-infinity') on conflict (user_id, number) do nothing;
    if kind = 'listen' then
      update public.cr_listens
         set second = (note ->> 'second')::real,
             furthest = greatest(furthest, (note ->> 'second')::real),
             duration = coalesce((note ->> 'duration')::real, duration),
             device = left(note ->> 'device', 120),
             at = moment
       where number = episode and at <= moment;
    elsif kind = 'heard' then
      update public.cr_listens
         set heard = coalesce((note ->> 'heard')::boolean, true),
             heard_at = case when coalesce((note ->> 'heard')::boolean, true) then moment end,
             second = case when coalesce((note ->> 'heard')::boolean, true) then second else 0 end,
             furthest = case when coalesce((note ->> 'heard')::boolean, true) then furthest else 0 end,
             at = greatest(at, moment)
       where number = episode;
    else
      update public.cr_listens
         set on_list = coalesce((note ->> 'on')::boolean, true),
             list_order = coalesce((note ->> 'order')::int, list_order)
       where number = episode;
    end if;
    return;
  end if;

  if kind = 'settings' then
    insert into public.cr_settings default values on conflict (user_id) do nothing;
    update public.cr_settings set
      theme = coalesce(c ->> 'theme', theme),
      text_size = coalesce((c ->> 'text_size')::int, text_size),
      speed = coalesce((c ->> 'speed')::real, speed),
      widths = coalesce(c -> 'widths', widths);
    return;
  end if;
  raise exception 'Unknown note: %', coalesce(kind, '(none)') using errcode = '22023';
end;
$fn$;

-- Applies a device's notes in order, each exactly once. One the database refuses is answered
-- `refused` with the reason and undone by itself; the ones after it still apply. A fault that
-- is not about the note (a deadlock, a timeout) fails the whole call, which is sent again.
create or replace function public.cr_apply_notes(notes jsonb)
returns jsonb language plpgsql as $fn$
declare
  note jsonb;
  results jsonb := '[]'::jsonb;
  fresh int;
  state text;
  message text;
begin
  if jsonb_typeof(notes) is distinct from 'array' then
    raise exception 'Notes are sent as an array' using errcode = '22023';
  end if;
  if jsonb_array_length(notes) > 100 then
    raise exception 'At most 100 notes at a time' using errcode = '22023';
  end if;
  for note in select value from jsonb_array_elements(notes) loop
    begin
      insert into public.cr_notes (id) values ((note ->> 'id')::uuid) on conflict (id) do nothing;
      get diagnostics fresh = row_count;
      if fresh = 0 then
        results := results || jsonb_build_object('id', note ->> 'id', 'status', 'replayed');
      else
        perform public.cr_apply_note(note);
        results := results || jsonb_build_object('id', note ->> 'id', 'status', 'applied');
      end if;
    exception when others then
      get stacked diagnostics state = returned_sqlstate, message = message_text;
      if left(state, 2) in ('22', '23', 'P0') or state = '42501' then
        results := results || jsonb_build_object('id', note ->> 'id', 'status', 'refused', 'code', state, 'message', message);
      else
        raise;
      end if;
    end;
  end loop;
  return results;
end;
$fn$;

-- Everything with a seq after `since`, oldest change first, at most `lim` rows of all kinds
-- together, with the seq to ask from next.
-- An item waiting to be dealt is not a device's business yet: it is told of when it is on the
-- table, so its state's seq counts, whichever of the two is later.
create or replace function public.cr_pull(since bigint default 0, lim int default 500)
returns jsonb language plpgsql stable as $fn$
declare
  upto bigint;
  found int;
  size int := least(greatest(coalesce(lim, 500), 1), 2000);
begin
  select max(seq), count(*) into upto, found from (
    select seq from (
      select greatest(i.seq, s.seq) as seq from public.cr_states s join public.cr_items i on i.id = s.item_id where s.seq > since or i.seq > since
      union all select seq from public.cr_sources where seq > since
      union all select seq from public.cr_episodes where seq > since
      union all select seq from public.cr_listens where seq > since
      union all select seq from public.cr_settings where seq > since
    ) every order by seq limit size
  ) page;
  if upto is null then
    return jsonb_build_object('seq', since, 'more', false);
  end if;
  return jsonb_build_object(
    'seq', upto,
    'more', found = size,
    'items', (select coalesce(jsonb_agg(
        to_jsonb(i) - 'user_id' - 'seq' - 'updated_at' - 'created_at' - 'key' - 'source_id'
        || jsonb_build_object('source_id', i.source_id, 'state', s.state, 'kept', s.kept, 'place', s.place, 'dealt', s.dealt, 'at', s.at, 'finished_at', s.finished_at)
        order by greatest(i.seq, s.seq)), '[]')
      from public.cr_states s join public.cr_items i on i.id = s.item_id
      where greatest(i.seq, s.seq) > since and greatest(i.seq, s.seq) <= upto),
    'sources', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id' - 'seq' - 'etag' - 'last_modified' - 'updated_at' order by x.seq), '[]') from public.cr_sources x where x.seq > since and x.seq <= upto),
    'episodes', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id' - 'seq' - 'updated_at' - 'created_at' - 'read_at' order by x.seq), '[]') from public.cr_episodes x where x.seq > since and x.seq <= upto),
    'listens', (select coalesce(jsonb_agg(to_jsonb(x) - 'user_id' - 'seq' - 'updated_at' - 'created_at' order by x.seq), '[]') from public.cr_listens x where x.seq > since and x.seq <= upto),
    'settings', (select to_jsonb(x) - 'user_id' - 'seq' - 'updated_at' - 'created_at' from public.cr_settings x where x.seq > since and x.seq <= upto)
  );
end;
$fn$;

-- ── dealing (the server's) ─────────────────────────────────────────────────
-- Puts items on the table in the order given: the first ends up on top.
create or replace function public.cr_deal(owner uuid, items uuid[], below boolean default false)
returns int language plpgsql as $fn$
declare
  base double precision;
  n int;
begin
  perform pg_advisory_xact_lock(815260318);
  -- On top of what is there; or under it, for whoever has scrolled to the end.
  select case when below then coalesce(min(dealt), 1) - cardinality(items) - 1 else coalesce(max(dealt), 0) end
  into base from public.cr_states where user_id = owner;
  insert into public.cr_states (item_id, user_id, state, dealt)
  select i.id, owner, 'table', base + cardinality(items) - x.n + 1
  from unnest(items) with ordinality as x(id, n)
  join public.cr_items i on i.id = x.id and i.user_id = owner
  on conflict (item_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$fn$;

-- What is ready and waiting to be dealt: ids by kind, the newest posts first and the rest in
-- the order they were made ready.
create or replace function public.cr_ready(owner uuid)
returns table (id uuid, kind text, minutes int, source_id uuid) language sql stable as $fn$
  select i.id, i.kind, i.minutes, i.source_id
  from public.cr_items i
  left join public.cr_states s on s.item_id = i.id
  left join public.cr_sources x on x.id = i.source_id
  where i.user_id = owner and s.item_id is null and coalesce(x.enabled and not x.removed, true)
  order by i.published_at desc nulls last, i.created_at;
$fn$;

-- Some of the catalogue nobody has seen, at random.
create or replace function public.cr_pick(owner uuid, of_kind text, of_list text default null, of_file text default null, lim int default 10)
returns setof public.cr_catalogue language sql volatile as $fn$
  select c.* from public.cr_catalogue c
  where c.kind = of_kind
    and (of_list is null or c.list = of_list)
    and (of_file is null or c.file = of_file)
    and not exists (select 1 from public.cr_items i where i.user_id = owner and i.key = c.key)
  order by random() limit least(greatest(lim, 1), 200);
$fn$;

-- Searching the catalogue: words anywhere in the title, best placed first, with what the owner
-- did with each.
create or replace function public.cr_search(owner uuid, q text default null, of_kind text default null, of_class text default null, after_title text default null, after_key text default null, lim int default 50)
returns jsonb language sql stable as $fn$
  select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (
    select c.key, c.kind, c.list, c.title, c.author, c.class, c.url, c.words,
           i.id as item_id, s.state, s.finished_at, s.at, i.minutes, i.blurb
    from public.cr_catalogue c
    left join public.cr_items i on i.key = c.key and i.user_id = owner
    left join public.cr_states s on s.item_id = i.id
    where (of_kind is null or c.kind = of_kind)
      and (of_class is null or c.class = of_class)
      and (q is null or q = '' or c.title ilike '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           or c.author ilike replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
      and (after_title is null or (lower(c.title), c.key) > (lower(after_title), after_key))
    order by case when q is not null and q <> '' and lower(c.title) like lower(q) || '%' then 0 else 1 end, lower(c.title), c.key
    limit least(greatest(lim, 1), 200)
  ) r;
$fn$;

-- The tale after this one in its series, by when they were written; not one that is done with.
create or replace function public.cr_next(owner uuid, of_key text)
returns jsonb language sql stable as $fn$
  select jsonb_build_object('series', c.list, 'next', (
    select to_jsonb(r) from (
      select n.key, n.kind, n.list, n.title, n.author, n.class, n.url, n.words,
             i.id as item_id, s.state, s.finished_at, s.at, i.minutes, i.blurb
      from public.cr_catalogue n
      left join public.cr_items i on i.key = n.key and i.user_id = owner
      left join public.cr_states s on s.item_id = i.id
      where n.kind = 'tale' and n.list = c.list and n.key <> c.key and n.written_at > c.written_at
        and coalesce(s.state, '') not in ('finished', 'removed')
      order by n.written_at, n.key limit 1
    ) r))
  from public.cr_catalogue c where c.key = of_key;
$fn$;

create or replace function public.cr_catalogue_counts()
returns jsonb language sql stable as $fn$
  select coalesce(jsonb_object_agg(kind, jsonb_build_object('all', n, 'classes', classes)), '{}') from (
    select kind, sum(n)::int as n, jsonb_object_agg(coalesce(class, ''), n) as classes
    from (select kind, class, count(*)::int as n from public.cr_catalogue group by kind, class) each_class
    group by kind
  ) every;
$fn$;

do $do$
declare
  f text;
begin
  foreach f in array array['cr_moment(text)', 'cr_apply_note(jsonb)', 'cr_apply_notes(jsonb)', 'cr_pull(bigint, int)', 'cr_device_seen()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated, service_role', f);
  end loop;
  foreach f in array array['cr_deal(uuid, uuid[], boolean)', 'cr_ready(uuid)', 'cr_pick(uuid, text, text, text, int)', 'cr_search(uuid, text, text, text, text, text, int)', 'cr_next(uuid, text)', 'cr_catalogue_counts()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end;
$do$;
