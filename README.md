# Cascade

**A self-hosted reader and podcast player that works with no signal: your feeds, unusual Wikipedia, the SCP library and This American Life, already on your phone before you go underground.**

You open Cascade and see many stories at once, each under a picture cut from paper. You pick one, read it, and it never comes back. It is one container on your own server, keeps everything in your own [Supabase](https://supabase.com), installs on an iPhone like any app, and does all of it offline.

**[Try the live demo](https://reader.prabhas.io/demo)**: the real app with made-up contents, in your browser, with nothing to sign up for. _Journeys_ on its sign plays all of Cascade by itself, like a film.

![Browse, a story, the player, and Browse at night, on a phone](docs/images/screens.webp)

## What it does

- **Made for the subway.** Everything you see is already on the device. Reading, finishing, saving, searching and listening work the same with no connection, and your devices agree again when it returns.
- **Four kinds of things to read.** Any RSS or Atom feed; featured and unusual articles of Wikipedia; pages and tales of the SCP Wiki. You choose how much of each comes.
- **Never the same thing twice.** A story leaves Browse only when you finish it or take it away yourself. After that, only search finds it.
- **Episodes to keep.** Every episode of This American Life, to download, play from the lock screen, and go on with on another device where you were.
- **Several devices, at once.** What you do on one is on the others in about a second.
- **See how it is connected.** A page in Settings shows what goes over the connection, how long it takes and what went wrong, and tests it for you.
- **In and out.** Feeds as OPML; everything you have read, kept and heard as one file.
- **An API** for everything the app does, with an OpenAPI document and tokens you can take back. It is enough to [build a phone app on](docs/iphone-app.md).
- **Private.** One person, one passcode, and a passkey if you like. No accounts, no analytics. The server asks only the sources you switch on, and your Supabase.

### What it is not

Cascade is for one person: there is no sharing, and no second user. The only show it plays is This American Life; it is not a general podcast app. Wikipedia and the SCP Wiki are read in English.

## Run it

You need:

- **Docker** with Compose, on amd64 or arm64.
- **A Supabase project** of yours, on [supabase.com](https://supabase.com) or self-hosted. Cascade can share one with other apps: its tables are all named `cr_…`.
- **HTTPS** in front of it, to install it on a phone and to use it offline. On your own computer `http://localhost` will do.

```bash
git clone https://github.com/prabhask5/cascade.git && cd cascade
docker compose up -d --build
```

Then open <http://localhost:3000>. Setup is three pages: it asks for your Supabase (its address and two keys) and makes its tables, has you choose a passcode, and asks what you like to read. There is no configuration file to write, and no environment variable is required.

Only want to look at it? The demo is in every Cascade, at <http://localhost:3000/demo>, and needs no Supabase.

**To use it for real**, read [docs/deploy.md](docs/deploy.md): where to find the Supabase keys, HTTPS, updating, and what to back up. Serverless platforms such as Vercel will not do, because Cascade keeps files on disk and runs jobs in the server.

**On an iPhone**, open your address in Safari and choose **Share → Add to Home Screen**.

## Documentation

| For                                                      | Read                                           |
| -------------------------------------------------------- | ---------------------------------------------- |
| Deploying, Supabase, updates, backups                    | [docs/deploy.md](docs/deploy.md)               |
| Every optional variable                                  | [docs/configuration.md](docs/configuration.md) |
| The API: signing in, syncing, sending changes, audio     | [docs/api.md](docs/api.md)                     |
| Building a phone app for it, with an address and a token | [docs/iphone-app.md](docs/iphone-app.md)       |
| How it works and why                                     | [ARCHITECTURE.md](ARCHITECTURE.md)             |
| What has changed                                         | [CHANGELOG.md](CHANGELOG.md)                   |

## Development

With Node 24 or newer, [pnpm](https://pnpm.io/installation) 12 and Docker:

```bash
pnpm install
pnpm stack:up     # a small local Supabase; its keys are in dev/supabase/dev.env
pnpm dev          # the app on http://localhost:3000, the demo at /demo
```

[docs/development.md](docs/development.md) goes on from there, and [CONTRIBUTING.md](CONTRIBUTING.md) says how a change goes. It is TypeScript throughout: Next.js and React, IndexedDB on the device, Postgres functions on the server.

A vulnerability is best reported [privately](SECURITY.md).

## Whose words these are

Cascade fetches from the sources for you, for your own reading, and shows where each piece came from. Wikipedia's text is under CC BY-SA 4.0 and the SCP Wiki's under CC BY-SA 3.0; the credit and a link are at the end of every story. SCP pages come from [scp-data](https://github.com/scp-data/scp-data). Episodes of This American Life belong to This American Life: Cascade downloads them from its own site for one listener, and is not connected with the show. If you like it, [support it](https://www.thisamericanlife.org).

## Licence

[MIT](LICENSE), © 2026 Prabhas Kurapati.
