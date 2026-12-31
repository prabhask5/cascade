# The local stack

`dev/supabase` is a small Supabase-compatible stack for tests and local development: Postgres, GoTrue, PostgREST, Realtime and pg-meta behind one gateway.

```bash
pnpm stack:up      # http://127.0.0.1:24521, Postgres on 24522
pnpm dev:seed      # invented stories and episodes, with Cascade running (pnpm dev)
pnpm stack:down    # stops it and deletes its data
```

The keys in `dev/supabase/dev.env` are made for this stack alone: they are signed with a secret that is written in the compose file and open nothing else.

The two ports (24521 for the gateway, 24522 for Postgres) are below the range an operating system hands out for outgoing connections (32768 and up on Linux), so that nothing can be holding one when the stack starts.
