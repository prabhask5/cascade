-- Cascade · 0007 · the newest number a pull would give, for the live stream (`/live`): is there
-- anything a device has not heard of? What is only waiting in the reserve does not count. Each part
-- is the end of an index, so it can be asked every few seconds.
-- Every statement is idempotent.

create or replace function public.cr_newest(owner uuid)
returns bigint language sql stable as $fn$
  select coalesce(greatest(
    (select seq from public.cr_states where user_id = owner order by seq desc limit 1),
    (select i.seq from public.cr_items i
      where i.user_id = owner and exists (select 1 from public.cr_states s where s.item_id = i.id)
      order by i.seq desc limit 1),
    (select seq from public.cr_sources where user_id = owner order by seq desc limit 1),
    (select seq from public.cr_episodes where user_id = owner order by seq desc limit 1),
    (select seq from public.cr_listens where user_id = owner order by seq desc limit 1),
    (select seq from public.cr_settings where user_id = owner)
  ), 0);
$fn$;
revoke all on function public.cr_newest(uuid) from public, anon, authenticated;
grant execute on function public.cr_newest(uuid) to service_role;
