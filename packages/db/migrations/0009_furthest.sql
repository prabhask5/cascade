-- Cascade · 0009 · the place in an episode. Of two devices that listened without knowing of each other,
-- the one that got further is right, whichever is told of last. A device that had seen the place that is
-- here (`base`: the `at` it had), and the one the place is from, go where they say: also back.
-- Every statement is idempotent.

create or replace function public.cr_apply_note(note jsonb)
returns void language plpgsql as $fn$
declare
  kind text := note ->> 'kind';
  moment timestamptz := public.cr_moment(note ->> 'at');
  item uuid := (note ->> 'item')::uuid;
  episode int := (note ->> 'number')::int;
  c jsonb := coalesce(note -> 'changes', '{}'::jsonb);
  s public.cr_states;
  l public.cr_listens;
  follows boolean;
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
    -- Finished wins over anything; saving something is not a way back from it either.
    if kind = 'done' then
      if s.state <> 'finished' then
        update public.cr_states set state = 'finished', place = 1, at = moment where item_id = item;
      end if;
      return;
    end if;
    if kind = 'keep' then
      -- That it is read says nothing about whether it is saved; anything else later than this does.
      if s.state <> 'finished' and s.at > moment then return; end if;
      wanted := case
        when s.state = 'finished' then 'finished'
        when coalesce((note ->> 'kept')::boolean, true) then 'later'
        when s.state = 'later' then case when s.place > 0 then 'open' else 'table' end
        else s.state end;
      update public.cr_states
         set kept = coalesce((note ->> 'kept')::boolean, true),
             state = wanted,
             at = case when wanted <> s.state then moment else at end
       where item_id = item;
      return;
    end if;
    if s.state = 'finished' or s.at > moment then return; end if;
    -- Opening something saved leaves it there: it is still the owner's to come back to.
    if kind = 'open' and s.state <> 'table' then return; end if;
    update public.cr_states
       set state = case kind when 'open' then 'open' when 'later' then 'later' else 'removed' end,
           -- To put something by for later was another thing once. It is saving now.
           kept = case kind when 'later' then true when 'remove' then false else kept end,
           at = moment
     where item_id = item;
    return;
  end if;

  if kind in ('listen', 'heard', 'list') then
    if episode is null or not exists (select 1 from public.cr_episodes e where e.number = episode) then
      raise exception 'There is no such episode' using errcode = 'P0002';
    end if;
    insert into public.cr_listens (number, at) values (episode, '-infinity') on conflict (user_id, number) do nothing;
    if kind = 'listen' then
      select * into l from public.cr_listens where number = episode for update;
      -- It goes on from what is here: by the same device, or by one that had seen this.
      follows := l.at <= moment
        and (l.device is not distinct from left(note ->> 'device', 120)
             or l.at = public.cr_moment(coalesce(note ->> 'base', '-infinity')));
      if not follows and (note ->> 'second')::real <= l.second then
        -- Two devices, and neither knew of the other: the furthest stays.
        return;
      end if;
      update public.cr_listens
         set second = (note ->> 'second')::real,
             furthest = greatest(furthest, (note ->> 'second')::real),
             duration = coalesce((note ->> 'duration')::real, duration),
             device = left(note ->> 'device', 120),
             at = greatest(at, moment)
       where number = episode;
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
      widths = coalesce(c -> 'widths', widths),
      lock_after_s = case when c ? 'lock_after_s' then (c ->> 'lock_after_s')::int else lock_after_s end
     where user_id = auth.uid();
    return;
  end if;
  raise exception 'Unknown note: %', coalesce(kind, '(none)') using errcode = '22023';
end;
$fn$;
