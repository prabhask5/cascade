-- Cascade · 0001 · core: the version table, the pull cursor, sources, the catalogue, items and
-- their texts, what the owner did with each, episodes and how far they are heard, settings,
-- devices and the sign-in log, API tokens, and the notes devices send.
-- Every statement is idempotent, so the whole file can be run more than once.

create table if not exists public.cr_schema_version (
  version int primary key,
  applied_at timestamptz not null default now()
);
alter table public.cr_schema_version enable row level security;
drop policy if exists cr_schema_version_read on public.cr_schema_version;
create policy cr_schema_version_read on public.cr_schema_version
  for select to authenticated, service_role using (true);
revoke all on public.cr_schema_version from anon;
grant select on public.cr_schema_version to authenticated;
grant all on public.cr_schema_version to service_role;

-- ── the pull cursor ────────────────────────────────────────────────────────
-- Every synced row carries `seq`, taken from one sequence on every insert and update. A
-- device pulls "everything after the last seq I have", so a row must never commit with a seq
-- lower than one already handed out. A sequence alone does not give that: a transaction that
-- took 5 can commit after one that took 6. So a transaction that writes a synced table first
-- takes a lock that it holds until it commits, by a statement trigger, before any row is
-- locked, so that two writers cannot wait on each other.
create sequence if not exists public.cr_seq as bigint;
revoke all on sequence public.cr_seq from public, anon;
grant usage on sequence public.cr_seq to authenticated, service_role;

create or replace function public.cr_seq_lock()
returns trigger language plpgsql as $fn$
begin
  perform pg_advisory_xact_lock(815260318);
  return null;
end;
$fn$;

create or replace function public.cr_seq_stamp()
returns trigger language plpgsql as $fn$
begin
  new.seq := nextval('public.cr_seq');
  return new;
end;
$fn$;

create or replace function public.cr_set_updated_at()
returns trigger language plpgsql as $fn$
begin
  new.updated_at := now();
  return new;
end;
$fn$;

-- ── sources ────────────────────────────────────────────────────────────────
-- The built-in ones and the owner's feeds. A source that is taken away is marked, not
-- deleted: what came from it stays, and devices hear of it like any other change.
create table if not exists public.cr_sources (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  subtitle text,
  address text,
  enabled boolean not null default true,
  removed boolean not null default false,
  last_checked_at timestamptz,
  last_error text,
  -- What the feed's server said last time, so that it can answer "nothing new".
  etag text,
  last_modified text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  constraint cr_sources_kind_chk check (kind in ('wiki-unusual', 'wiki-best', 'scp-page', 'scp-tale', 'scp-group', 'feed')),
  constraint cr_sources_address_chk check ((kind = 'feed') = (address is not null)),
  constraint cr_sources_title_chk check (char_length(btrim(title)) between 1 and 300)
);
create unique index if not exists cr_sources_feed_uniq on public.cr_sources (user_id, address) where address is not null;
create unique index if not exists cr_sources_builtin_uniq on public.cr_sources (user_id, kind) where address is null;
create index if not exists cr_sources_seq_idx on public.cr_sources (user_id, seq);

-- ── the catalogue ──────────────────────────────────────────────────────────
-- Everything that could be dealt: titles, not texts. Rebuilt from its sources every week.
create table if not exists public.cr_catalogue (
  key text primary key,
  -- wiki, scp (a page), tale, group.
  kind text not null,
  -- wiki: unusual or best. SCP: the series a page or a tale belongs to.
  list text,
  -- When it was written, for what comes next in a series of tales.
  written_at timestamptz,
  title text not null,
  author text,
  class text,
  url text not null,
  -- Where the text is: the file of the SCP data, or nothing.
  file text,
  words int,
  rating int,
  updated_at timestamptz not null default now(),
  constraint cr_catalogue_kind_chk check (kind in ('wiki', 'scp', 'tale', 'group'))
);
create index if not exists cr_catalogue_kind_idx on public.cr_catalogue (kind, list, class);
create index if not exists cr_catalogue_title_idx on public.cr_catalogue (kind, lower(title));

-- ── items ──────────────────────────────────────────────────────────────────
-- What has been fetched and cleaned. An item with no row in cr_states is ready and waiting to
-- be dealt.
create table if not exists public.cr_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- The catalogue's key, or the post's own address: the same thing never comes twice.
  key text not null,
  source_id uuid references public.cr_sources(id) on delete set null,
  kind text not null,
  title text not null,
  -- "Wikipedia", "SCP page, Safe", "SCP tale by qntm", the feed's name.
  label text not null,
  author text,
  class text,
  blurb text not null default '',
  minutes int not null default 1,
  url text not null,
  credit text not null default '',
  -- What its cut paper is made from. Never changes, so the same thing always looks the same.
  art text not null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  constraint cr_items_kind_chk check (kind in ('wiki', 'scp', 'tale', 'group', 'feed')),
  constraint cr_items_minutes_chk check (minutes between 1 and 2000)
);
create unique index if not exists cr_items_key_uniq on public.cr_items (user_id, key);
create index if not exists cr_items_seq_idx on public.cr_items (user_id, seq);

-- The text, apart, so that lists stay light. Deleted a day after an item is finished or
-- removed, and fetched again if it is opened after that.
create table if not exists public.cr_bodies (
  item_id uuid primary key references public.cr_items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  html text not null,
  -- The pictures in it: [{ "hash": "…", "url": "…" }]. The page asks this server for them.
  pictures jsonb not null default '[]',
  created_at timestamptz not null default now()
);

-- ── what the owner did with each ───────────────────────────────────────────
create table if not exists public.cr_states (
  item_id uuid primary key references public.cr_items(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  -- table: in Browse. open: begun. later: kept for later. finished, removed: gone from Browse.
  state text not null default 'table',
  kept boolean not null default false,
  -- How far it is read, 0 to 1.
  place real not null default 0,
  -- Its order in Browse: higher is nearer the top.
  dealt double precision not null default 0,
  -- When the owner did it, by the device's clock; what is older than this changes nothing.
  at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  constraint cr_states_state_chk check (state in ('table', 'open', 'later', 'finished', 'removed')),
  constraint cr_states_place_chk check (place between 0 and 1)
);
create index if not exists cr_states_seq_idx on public.cr_states (user_id, seq);
create index if not exists cr_states_state_idx on public.cr_states (user_id, state);

-- ── episodes ───────────────────────────────────────────────────────────────
create table if not exists public.cr_episodes (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  number int not null,
  title text not null,
  aired date,
  summary text not null default '',
  -- [{ "title": "Prologue", "minutes": 6 }], when the episode's own page has been read.
  acts jsonb not null default '[]',
  minutes int,
  url text not null,
  -- When its page was read. The download address is never kept: it is looked up when asked for.
  read_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  primary key (user_id, number),
  constraint cr_episodes_number_chk check (number > 0)
);
create index if not exists cr_episodes_seq_idx on public.cr_episodes (user_id, seq);

create table if not exists public.cr_listens (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  number int not null,
  second real not null default 0,
  -- The furthest it has been heard: a place well before this is asked about.
  furthest real not null default 0,
  duration real,
  heard boolean not null default false,
  heard_at timestamptz,
  on_list boolean not null default false,
  list_order int,
  at timestamptz not null default now(),
  device text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  primary key (user_id, number),
  constraint cr_listens_second_chk check (second >= 0 and furthest >= 0)
);
create index if not exists cr_listens_seq_idx on public.cr_listens (user_id, seq);

-- ── settings ───────────────────────────────────────────────────────────────
create table if not exists public.cr_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  theme text not null default 'system',
  text_size int not null default 19,
  speed real not null default 1,
  -- How much of each kind Browse is dealt, in percent.
  widths jsonb not null default '{"wiki": 34, "scp": 22, "tale": 20, "feed": 24}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  seq bigint not null default 0,
  constraint cr_settings_theme_chk check (theme in ('system', 'day', 'night')),
  constraint cr_settings_text_chk check (text_size between 15 and 27),
  constraint cr_settings_speed_chk check (speed between 0.5 and 3)
);

-- ── devices, the sign-in log, API tokens ───────────────────────────────────
create table if not exists public.cr_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  kind text not null,
  last_seen_at timestamptz not null default now(),
  auth_session_id uuid,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cr_devices_kind_chk check (kind in ('web', 'pwa', 'client')),
  constraint cr_devices_name_chk check (char_length(btrim(name)) between 1 and 120)
);
create index if not exists cr_devices_user_idx on public.cr_devices (user_id, last_seen_at desc);
create index if not exists cr_devices_session_idx on public.cr_devices (auth_session_id);

create or replace function public.cr_device_seen()
returns void language sql volatile security definer set search_path = public, pg_temp as $fn$
  update public.cr_devices d
     set last_seen_at = now()
   where d.user_id = auth.uid()
     and d.revoked_at is null
     and d.auth_session_id = nullif(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id', ''), '')::uuid
     and d.last_seen_at < now() - interval '1 minute';
$fn$;

create table if not exists public.cr_auth_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  device_kind text,
  ip text,
  created_at timestamptz not null default now(),
  constraint cr_auth_events_kind_chk check (kind in (
    'pin_success', 'pin_failure', 'pin_locked', 'pin_changed', 'pin_reset',
    'signed_out', 'signed_out_everywhere', 'device_revoked', 'token_created', 'token_revoked'))
);
create index if not exists cr_auth_events_user_idx on public.cr_auth_events (user_id, created_at desc);

-- An API token is shown once; only its SHA-256 is kept.
create table if not exists public.cr_api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  token_hash text not null,
  hint text not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  constraint cr_api_tokens_hash_uniq unique (token_hash),
  constraint cr_api_tokens_name_chk check (char_length(btrim(name)) between 1 and 120)
);
create index if not exists cr_api_tokens_user_idx on public.cr_api_tokens (user_id, created_at desc);

-- A note from a device that has been applied: sending it again changes nothing.
create table if not exists public.cr_notes (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  applied_at timestamptz not null default now()
);
create index if not exists cr_notes_age_idx on public.cr_notes (applied_at);

-- ── triggers ───────────────────────────────────────────────────────────────
do $do$
declare
  t text;
begin
  foreach t in array array['cr_sources', 'cr_items', 'cr_states', 'cr_episodes', 'cr_listens', 'cr_settings'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_seq_lock', t);
    execute format('create trigger %I before insert or update or delete on public.%I for each statement execute function public.cr_seq_lock()', t || '_seq_lock', t);
    execute format('drop trigger if exists %I on public.%I', t || '_seq', t);
    execute format('create trigger %I before insert or update on public.%I for each row execute function public.cr_seq_stamp()', t || '_seq', t);
  end loop;
  foreach t in array array['cr_sources', 'cr_items', 'cr_states', 'cr_episodes', 'cr_listens', 'cr_settings', 'cr_devices'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_updated', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.cr_set_updated_at()', t || '_updated', t);
  end loop;
end;
$do$;

-- Finished never goes back by itself: only the undo note may do it, and it says so.
create or replace function public.cr_states_guard()
returns trigger language plpgsql as $fn$
begin
  if old.state = 'finished' and new.state <> 'finished'
     and coalesce(current_setting('cr.undo', true), '') <> 'yes' then
    raise exception 'A finished item only comes back by undo' using errcode = 'P0001';
  end if;
  new.item_id := old.item_id;
  new.user_id := old.user_id;
  if new.state = 'finished' and old.state <> 'finished' then
    new.finished_at := new.at;
  elsif new.state <> 'finished' then
    new.finished_at := null;
  end if;
  return new;
end;
$fn$;
drop trigger if exists cr_states_guard on public.cr_states;
create trigger cr_states_guard before update on public.cr_states
  for each row execute function public.cr_states_guard();

-- ── row level security ─────────────────────────────────────────────────────
-- The owner reads their own rows and no one else's. A device changes nothing directly: it
-- sends notes, which cr_apply_notes applies, and the server writes the rest.
do $do$
declare
  t text;
begin
  foreach t in array array['cr_states', 'cr_listens', 'cr_settings', 'cr_notes'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format('create policy %I on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))', t || '_owner', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  foreach t in array array['cr_sources', 'cr_items', 'cr_bodies', 'cr_episodes', 'cr_devices', 'cr_auth_events', 'cr_api_tokens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_owner', t);
    execute format('create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))', t || '_owner', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end;
$do$;
revoke select on public.cr_api_tokens from authenticated;
grant select (id, user_id, name, hint, last_used_at, revoked_at, created_at) on public.cr_api_tokens to authenticated;

-- The catalogue is public knowledge, but only for the server to read: the Supabase project may
-- have other users, and it is reached through this app's API.
alter table public.cr_catalogue enable row level security;
revoke all on public.cr_catalogue from anon, authenticated;
grant all on public.cr_catalogue to service_role;

-- Realtime tells an open app that there is something to pull.
do $do$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['cr_states', 'cr_listens', 'cr_sources', 'cr_settings'] loop
      if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = t) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$do$;
