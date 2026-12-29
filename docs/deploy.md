# Running Cascade

One container, one volume, your Supabase. Everything below applies to any way of running containers.

## What it needs

- **A Supabase** the container can reach: its address, the anon key and the service role key. Cascade makes one user in it and its own tables, all named `cr_…`, and touches nothing else.
- **A way to make its tables.** Give it a Postgres connection string in setup, or leave that empty: it then tries your Supabase's own pg-meta, and if that is closed it shows the SQL to paste in the SQL editor.
- **HTTPS.** Without it a browser refuses to keep the app and its episodes on the device.
- **A volume at `/data`.** A gigabyte or two is plenty; fetched episodes are let go after devices have taken them.

The container listens on port 3000 and says how it is at `/api/v1/health`.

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
- **Sources → In and out** gives one file with everything you have read, kept and heard, which can be imported into another Cascade.

## A forgotten passcode

Set `RESET_PASSCODE=true`, restart, open the app and choose another. Then take the variable away and restart. Nothing you have read is touched.

## The lock

Sources, Lock asks for the passcode again when Cascade was out of sight for as long as you choose. It is off until you switch it on, and then it is on for every device. The device checks the passcode itself, so it opens with no signal. It keeps other people's eyes off the app; what is kept on the device is not encrypted by it.

## The connection

Sources, Connection shows what goes over the connection as it happens: between your device and the server, and between the server and Supabase. How long answers take, what failed and whether it was well again, whether changes are told live, what still waits to be sent, and whether every device knows of the last change. It says where everything is kept and whether the tables are the newest, and tries the connection when you ask. "Copy a report" puts all of it on the clipboard, with no keys in it, for whoever helps you. If your Supabase has no way in for Cascade to update its tables, the SQL to paste is there after an update.

## Taking it away

Stop the container and delete its volume. In Supabase's SQL editor:

```sql
do $$ declare t record; begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename like 'cr\_%' loop
    execute format('drop table public.%I cascade', t.tablename);
  end loop;
end $$;
```
