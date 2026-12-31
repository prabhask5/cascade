# Running Cascade

One container, one volume, your Supabase. Everything below applies to any way of running containers.

## What it needs

- **A Supabase** the container can reach: [its address and two keys](#where-the-supabase-keys-are). Cascade makes one user in it and its own tables, all named `cr_…`, and touches nothing else.
- **A way to make its tables.** Give it a Postgres connection string in setup, or leave that empty: it then tries your Supabase's own pg-meta, and if that is closed it shows the SQL to paste in the SQL editor.
- **HTTPS.** Without it a browser refuses to keep the app and its episodes on the device.
- **A volume at `/data`.** A gigabyte or two is plenty; fetched episodes are let go after devices have taken them.

The container listens on port 3000 and says how it is at `/api/v1/health`.

Serverless platforms will not do: Cascade keeps files in `/data` and runs jobs in the server.

## Where the Supabase keys are

|                                | On supabase.com                                                           | Self-hosted, in its `.env`                              |
| ------------------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------- |
| **Address**                    | _Connect_ at the top, or Integrations → Data API: `https://….supabase.co` | `API_EXTERNAL_URL`: the gateway, not the dashboard      |
| **Publishable key (anon)**     | Settings → API Keys: `sb_publishable_…`                                   | `ANON_KEY`                                              |
| **Secret key (service role)**  | The same page: `sb_secret_…`                                              | `SERVICE_ROLE_KEY`                                      |
| **Postgres connection string** | _Connect_, the session pooler's. It is optional                           | `postgresql://postgres:<password>@<host>:5432/postgres` |

The older keys, _anon_ and _service_role_, work as well. Supabase is retiring them on supabase.com. The secret key stays on your server, encrypted, and is never sent to a browser.

## Behind a reverse proxy

Pass the usual `X-Forwarded-Proto` and `X-Forwarded-Host`. Episodes are large, so the proxy must stream answers and allow range requests (almost all do by default).

**With a sign-in page of the proxy's own in front**, let two paths through without it, and all that is under them:

- `/api`: the app's data. Every route asks for a session or a token of its own, except the few that say so in `/api/v1/openapi.json`.
- `/demo`: the demo, which holds nothing of yours, and the code, letters and icons every page is made of.

The installed app opens from the device, so it would not notice that the proxy's sign-in ran out, and would get no new edition. It looks for that itself, and leads to the sign-in page the next time it is opened with signal.

Your phone also talks to Supabase itself, to hear of changes at once. If it cannot reach that address, Cascade still syncs, only a little later.

## Updating

```bash
git pull
docker compose up -d --build
```

Tables are updated when the container starts, if you gave it a way in. If you did not, the app shows the SQL.

## Backing up

- `config.json` and `secret` in `/data`: your keys, encrypted, and what opens them. Without `sessions.json` every browser signs in once more; the rest of `/data` can be fetched again.
- Your Supabase's database, as you already do.
- **Settings → Bring in and take out** gives one file with everything you have read, kept and heard, which can be imported into another Cascade.

## A forgotten passcode

Start the container once with `RESET_PASSCODE=1`, open the app and choose another. Then take the variable away and restart. Nothing you have read is touched. A passkey, if you have one, goes on working all the while.

## Wrong passcodes

After five wrong ones the server waits 30 seconds, then twice as long each time, up to an hour, and a restart does not forget it. Everybody's tries count together, because the page can be reached by anybody. A passkey, and a device that is signed in, go on working meanwhile.

## Passkeys

Settings, Passcode adds one: Face ID, Touch ID or a security key then opens Cascade too. A passkey belongs to one address, so it is offered only where it was made. The passcode always works as well.

## The lock

Settings, Lock asks for the passcode again when Cascade was out of sight for as long as you choose under Passcode: at once, or after 1 minute, 5 minutes or 1 hour. It is off until you switch it on, and then it is on for every device. The device checks the passcode itself, so it opens with no signal, and a passkey opens it too. It keeps other people's eyes off the app; what is kept on the device is not encrypted by it.

## The connection

Settings, Connection says in one sentence whether all is well, or what is not. Under it is what goes over the connection as it happens, between your device and the server, and between the server and Supabase: how long answers take, whether changes are told live, what waits to be sent, and a tape of what went over. _Test it_ goes through all that setup looked at, _Update the tables_ does so, and _Copy a report_ puts all of it on the clipboard, with no keys in it, for whoever helps you. If Cascade has no way in to update its tables by itself, the SQL to paste is there after an update.

## Taking it away

Stop the container and delete its volume. In Supabase's SQL editor:

```sql
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cr\_%' loop
    execute format('drop table public.%I cascade', t.tablename);
  end loop;
end $$;
```
