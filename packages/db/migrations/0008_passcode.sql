-- Cascade · 0008 · the word is passcode, and there may be passkeys beside it: the sign-in log says so.
-- Every statement is idempotent.
alter table public.cr_auth_events drop constraint if exists cr_auth_events_kind_chk;
update public.cr_auth_events set kind = 'passcode' || substr(kind, 4) where kind like 'pin\_%';
alter table public.cr_auth_events add constraint cr_auth_events_kind_chk check (kind in (
  'passcode_success', 'passcode_failure', 'passcode_locked', 'passcode_changed', 'passcode_reset',
  'passkey_success', 'passkey_failure', 'passkey_added', 'passkey_removed',
  'signed_out', 'signed_out_everywhere', 'device_revoked', 'token_created', 'token_revoked'));
