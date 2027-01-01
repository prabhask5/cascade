# How Cascade works

One rule decides most of the rest: **the screen never waits for the network.** What you see comes from the device, what you do is written down on the device, and the server hears of it when it can.

```
 iPhone, laptop                      your server                       the world
┌──────────────────────┐   notes   ┌───────────────────────┐        ┌──────────────┐
│ screens              │ ────────▶ │ /api/v1               │ ─────▶ │ feeds        │
│   ▲ read             │           │   rules in Postgres   │        │ Wikipedia    │
│ store (IndexedDB)    │ ◀──────── │ library, jobs, art    │        │ scp-data     │
│ episodes (OPFS)      │   sync    │ /data                 │        │ the show     │
└──────────────────────┘           └──────────┬────────────┘        └──────────────┘
         ▲        hints (Realtime)            │
         └──────────────────────────  your Supabase
```

## The parts

|                          |                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------- |
| `apps/web/app/api/v1`    | The routes. Thin: they check the request and call `lib/server`.                     |
| `apps/web/lib/server`    | Setup, passcode, sources, the library, episodes, pictures, the clock of jobs.       |
| `apps/web/lib/client`    | The app's controller, downloads, the player, history, movements.                    |
| `apps/web/components`    | The screens.                                                                        |
| `apps/web/sw`, `workers` | The service worker, and the worker that saves episodes.                             |
| `packages/shared`        | The API's shapes and list of routes (OpenAPI is made from it), and the mix.         |
| `packages/db`            | The migrations. Every rule about what a note does is here, in SQL.                  |
| `packages/local`         | The device's store and sync, with no React and no DOM: a client can be built on it. |
| `packages/paper`         | The cut paper: waves, rivers, the art of every card, made from its name.            |
| `packages/ui-tokens`     | Colours, letters and movements, as JSON, CSS and TypeScript.                        |

## Browse never repeats

A story is in one state: `table`, `open`, `later`, `finished` or `removed`. The server keeps a reserve of stories it has already fetched and cleaned, and `cr_deal` moves some to the table by the widths of the four kinds. An entry that has ever had an item is never picked again. Nothing leaves the table by itself. `kept` says that a story is saved: it is out of Browse then (`later`), and stays in Saved when it is finished.

## Sync

Every synced row takes its `seq` from one sequence on each write. Writers take a lock until they commit, so a row can never appear with a number lower than one already given out; a device pulls "everything after my last number" and misses nothing.

What the owner does becomes a **note**: an id, a time, a kind. The device applies it to its own copy at once and keeps it in an outbox. The server applies each id once, and the time in it settles what two devices did apart. The device keeps the server's last word and its own notes separately, so a pull never undoes, even for a moment, something it has not sent yet. A note that the server refuses is kept as well, until its owner has tried it again or let it go.

What fails is tried again after 1 second, then 2, 4 and so on up to 30, and at once when the signal is back or the app is opened. What another device did is shown in its place with a line of light around it (`lib/client/news.ts`, `packages/local/src/elsewhere.ts`): nothing that is being read is moved for it.

The rules exist twice, in SQL (`cr_apply_note`) and in TypeScript (`rules.ts`). `tests/db/rules.test.ts` runs both over the same random notes and compares every row.

## No signal

- **The app** is kept by the service worker: its page, scripts, fonts and icons. It never answers for the API and never touches audio. A new version is fetched beside the one in use and waits. It is said at the bottom, with _Reload_, and never comes in by itself (`lib/client/edition.ts`). Every answer of the server names its build, so an app that is open the whole time hears of a new one with the next answer.
- **Stories** are in IndexedDB: rows, texts and notes. Pictures and art are in a cache of their own.
- **Episodes** are written in 1 MB pieces to the origin private file system by a worker, then joined, and played from an address in memory. That is what lets iOS play them from the lock screen with no connection. A download that is cut off goes on where it stopped.

## The server at work

One clock (`jobs.ts`) checks feeds every twenty minutes, keeps the reserve full every hour, and tidies once a day: fetched episodes go after two weeks, and the texts of finished stories a day after they are finished. SCP pages come from scp-data, not from the wiki's own site. Everything fetched passes `net.ts`, which refuses addresses inside your network, follows few redirects, and has limits of size and time; every text passes `clean.ts`, which keeps a short list of tags.

## Getting in

There is one owner and one passcode of 6 to 12 digits, hashed with argon2id. After five wrong ones everybody waits, 30 seconds and then twice as long each time, up to an hour; the count is kept in `/data`, so a restart does not forget it (`lib/server/passcode.ts`). Passkeys are optional and open the same session. They are checked on the server with SimpleWebAuthn (`lib/server/passkeys.ts`), each for the address it was made at. Behind it is one Supabase user whose password only the server knows. A browser has a key in an HttpOnly cookie that stays the same while it is signed in, and the page holds an access token in memory; a client is given both tokens. The refresh token behind a browser's key stays on the server, in `/data/sessions.json`: the auth server (GoTrue v2.198.0) ends a whole session when it is shown a token that is two behind, which a phone that lost two answers would do. Only the auth server's own word that a session is over signs anybody out; a limit it has reached, or a gateway that answers for it, does not. Row level security is on for every table, and the API acts as the owner, not as the service role, wherever it can. Keys are in `/data/config.json`; it and the sessions are encrypted with AES-GCM.

Every way out has an order (`lib/server/leaving.ts`): the device leaves the list, and last ends its session, which whoever asks may be using and could not ask again without. Where one device's session is ended by SQL it goes first: without a way to do that, nothing is touched. A step counts only when Supabase itself says that it is done; until then the same request sent again does the rest. Choosing a passcode after `RESET_PASSCODE` goes by the same order, and there is no new passcode before it is through. `tests/unit/false-answers.test.ts` has each step fail in each way.

The lock (`lib/client/lock.ts`, `components/lock.tsx`) is each device's own. When a passcode is right the device makes an argon2id verifier of it, in a worker, and keeps that; a script before the first paint decides whether the page may be seen. `passcode_version` tells a device that the passcode was changed elsewhere: with signal the server is asked and a new verifier is made, and without it the old passcode still opens the device. A passkey opens the lock too, checked by the device alone.

Signing out with no signal empties the device at once. What is left is a mark that nobody is signed in here, which the page looks at before anything else, and the server is told when there is signal (`lib/client/left.ts`).

## Hearing of changes

The web app listens to Supabase itself. A phone has only this server's address and a token, so it listens at `/live` (`lib/server/live.ts`), a stream of server-sent events that say "something changed, up to this number" and never what. However many listen, the server has one subscription to Supabase, from the first to the last of them. What a request to this server changes is told at once. Realtime tells of the rest, and `cr_newest` is read every three seconds for what it missed or has no word for. All three only lead to one question, whether there is a newer number, so nothing is told twice.

An API token alone never opens what would let whoever finds it get further: devices, passkeys, the passcode, the tables' updates and the tokens themselves take it only with the passcode in the body of the same request (`proven`), and a passkey is made, and another Supabase connected, by a browser alone (`authenticateOwner`). The passcode is taken out of the body before a route reads it, is kept nowhere, and counts with everybody's wrong tries; a stopped token is refused before it is looked at. Its refusals are never a 401, which tells an app that its token is dead. Changing the passcode touches nothing at Supabase.

## The connection

Both sides count what passes, in memory and nowhere else. The device counts in the one function that asks the server (`lib/client/watch.ts`), and the server in the `fetch` its Supabase clients use (`lib/server/watch.ts`). That one asks through `lib/server/asked.ts`: a gateway that is starting answers in Supabase's place, with a `404` and a list, or a `200` and nothing, which supabase-js takes for "no rows, and all is well". It becomes a 502 there, so it is a failure to whoever asked and to the count. An empty list of the database's own (`200`, `[]`) stays one. `/connection` gives the server's side, and asks Supabase once to find out how it is now. The page asks every three seconds, only while it is on the screen, and says in one sentence what all of it comes to (`components/settings/connection.tsx`).

## What unfolds

A card grows into the page of its story, and the bar at the bottom unfolds into the player. Nothing is drawn twice for it: the picture on the page is the card's own, moved from where it was, and the title and the river of the player begin where the bar has them. Only position, scale and opacity move, plus the outline of what grows, so the browser plays it apart from the page. Closed halfway, it turns round.

## The demo

`/demo` is one page (`app/demo/app`), whatever it shows: the app itself, setup or signing in. It is the real app with another backend. `lib/demo/server.ts` takes the place of `fetch` and answers every route as the server would, from what is in `lib/demo/world.ts`: rows with numbers that go up, changed by the app's own rules. `lib/demo/app.ts` has the stories and episodes, `files.ts` and `sound.ts` stand in for the worker that writes episodes to the device and for the sound. What the app would remember is kept in memory. So the owner can open it in a browser that is signed in, and nothing of theirs is shown, changed or signed out.

It lasts for its tab (`lib/demo/door.ts`): a word in `sessionStorage` leads every other page of the app back to `/demo`, until the tab is closed or _Exit_. It has a service worker of its own, the app's one built with another scope (`/demo/sw.js`), so that it opens from a Home Screen with no signal.

### What the demo may not do

Three rules, each of them tested in `tests/e2e/demo-rules.spec.ts`. Whatever is changed later keeps them.

1. **The demo is the live app.** Layout, spacing, sizes, words, rows, messages and movements are the same to the last pixel, and only the data is invented. Nothing moves, shrinks, makes room, is worded otherwise, hidden or added because it is the demo. So no component asks whether it is in the demo, and no style of the app names it. What may differ is where data comes from and where it is kept, and that goes through `Backend` (`lib/client/app.ts`) and `forgetful()` (`lib/client/device.ts`). _Demo mode_ in Settings is there in the demo too, and opens its sign.
2. **All that the demo has of its own floats, and folds into one dot.** The dot is in the page's margin, 42% down, where nothing can be read or pressed: 20 px, 2 px from the edge, with room for a finger as wide as the margin and 72 px tall. A phone's margin is 16 px here, so there it is 12 px. The sign (`sign.tsx`) grows out of it when the demo is first come to, and goes back at the first touch or letter, which does what it was meant to do as well; then it is a dot on every page of that tab until it is touched. Where a passcode is asked for the sign has it, at the top, until it was typed. The list of the journeys floats too, over the page it was opened on, which stays in sight. The bar of a journey (`bar.tsx`) folds into the same dot, with the line as a ring in it. Nothing of it is behind the clock, or in the first 34 px of the Home Screen's app, which iOS blurs. With less motion it changes at once.
3. **Light and dark stay as the viewer has them,** on every frame: `viewersTheme()` in `lib/demo/door.ts`, which `THEME_SCRIPT` reads before the first paint too. Only a journey that is about the light changes it (`night`, or the moments of _Making it yours_), and gives it back.

**The journeys** are all that Cascade can show, as walks through the app that play by themselves:

- `components/demo/journeys.ts` is what is played. A journey is a name, a page it opens with, and moments: the line that is said and what is done. A moment with a `part` begins one; one with `touch` or `wide` is only on a phone or a computer. What is done goes through `hand.ts`, which presses the app's own keys, writes, pushes and scrolls, with a dot where the finger is. What life does goes through the world (`signal`, `inHand`, `elsewhere`, `world.answers` and the rest).
- `player.ts` plays them, and is not React's. `bar.tsx` is the bar, which reads from it on every frame how far it is; `line.ts` is the shape of its line on the way between straight and curled up into the dot, and `parts.ts` how a journey is cut. How long each moment takes is measured by `pnpm demo:lengths` and kept in `lengths.json`; a test says when a journey has moments that nobody has measured.
- A touch holds everything: while a journey plays, `lib/demo/clock.ts` is in the place of the browser's timers and frames, and holds them together with every running animation.
- A jump is the same journey in a hurry: the clock goes sixty times as fast, animations are finished as they start, and the hand does not travel. Forward it goes on from where it is, back it opens the journey anew. A moment whose outcome nobody needs further on says so with `passed`.
- That they show everything is tested: `tests/support/shown.ts` reads from the source every string that is read or heard and every movement, all journeys are played, and what comes by is compared (`tests/e2e/shown.spec.ts`). What cannot be in one is in `tests/support/unshown.ts` with its reason.

`cr-demo-quick` in `sessionStorage` (0.1, say) hurries a journey; `cr-demo-over-0` has what the first one could not do and how long its moments took, and `cr-demo-jumps` how long each jump took.

Whatever a page is made of (scripts, letters, icons, workers) is served under `/demo` too. A sign-in page of the owner's proxy can then stand in front of everything but `/demo` and `/api`. The service worker notices when that sign-in has run out, and lets the next opening go out to it; until then the app opens from the device and syncs through the API.

## Opening, and what is not there

**Nobody zooms it, and a phone shows it upright** (`globals.css`, `tests/e2e/upright.spec.ts`), as [Apps for one person](https://github.com/prabhask5/standards/blob/main/docs/one-person-apps.md) has it. Meanwhile nothing reaches the page under it (`lib/client/upright.ts`): the keyboard goes, and no key and no tap arrives, and no field keeps the cursor, so neither the passcode, nor a shortcut, nor an undo. The page does not hear that the cursor was taken out, so nothing half written is saved or closed by it; turned back, the cursor is where it was. The cards stay as they were laid out for the phone, and what is scrolled is where it was. A journey of the demo waits.

The film as the app is started is drawn on a canvas by a worker (`workers/opening.worker.ts`), from the time alone. A script before the page's own begins it, so that nothing waits for it and it holds nothing up. While the whole app is not ready after that, a boat goes by (`public/demo/pictures/way.svg`); then the shape of the page that comes.

Every page has a wall around it (`components/keeps.tsx`). One that breaks is replaced by a picture and a way out, and the rest of the app goes on. An address of nothing has a page of the same kind.

## Paper and movement

Every picture is made here from the name of the thing it belongs to: the same name gives the same cut, on any machine. While scrolling, only position, scale and opacity move, and Browse draws only the cards near the screen. Springs are `linear()` curves worked out ahead of time. With Reduce Motion, movements become fades.

The limits are in `budgets.json` and tests hold them: the first scripts, the time from a tap to readable text, and frames while scrolling.
