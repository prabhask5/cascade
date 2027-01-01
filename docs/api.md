# Building a client

Everything the web app does goes through `/api/v1`, and nothing is kept back for it. The full description, with every field, is at `/api/v1/openapi.json` on your own server (OpenAPI 3.1; feed it to a generator). This page is the order of things.

Errors are always `{ "error": { "code", "message", "retry_after_seconds"? } }`, at an address of nothing too. The message can be shown to a person as it is. `429` and `503` come with `Retry-After`.

## 1. Find the server

`GET /instance` needs no sign-in. It says that this is a Cascade, its `version`, whether it is `configured`, how many digits the passcode has, and the limits: notes in one request, rows in one pull, bytes in one piece of audio.

(The setup has routes too, under `/setup`. `POST /setup/migrate` answers when all is done; with `Accept: application/x-ndjson` it tells of each step on a line of its own.)

## 2. Get in

The simplest is an API token, made in **Settings → API tokens**. It does not run out, and can be stopped there.

```http
Authorization: Bearer cr_…
```

Alone it opens everything except what is only the owner's: signing out, devices, the passcode and passkeys, updating the tables, and making or stopping tokens. Those answer `403 needs_proof`, and take the token with the passcode in the body of that very request: `"proof": { "passcode": "…" }` beside whatever the route takes ([more](iphone-app.md#8-what-needs-the-passcode)). Making a passkey and connecting another Supabase are for a browser alone.

A client can also sign in with the passcode:

```http
POST /api/v1/auth/passcode
{ "passcode": "123456", "device": { "name": "Ada's iPhone", "kind": "client" } }
```

A `client` is answered with `access_token`, `expires_at` (epoch seconds) and `refresh_token`. Send the access token the same way. Before it expires, `POST /auth/refresh` gives new ones; a refresh token works once, so save the new one before anything else. After five wrong passcodes the server answers `423` with `retry_after_seconds`: 30, then twice as long each time, up to an hour.

## 3. Pull

```http
GET /api/v1/sync?after=0&limit=500
```

Every row carries a number that only grows. Keep the `seq` of each answer and ask from there next time; go on while `more` is true. The first answer to `after=0` has `total`, how many stories and episodes there are in all (its few sources and places heard are not counted). Tables that did not change are absent. Rows replace the ones you have with the same id. Nothing is ever deleted from the feed: a story that is finished or removed says so in `state`.

| `state`    | Where it is shown    |
| ---------- | -------------------- |
| `table`    | Browse               |
| `open`     | Browse, and Carry on |
| `later`    | Saved                |
| `finished` | Finished, and search |
| `removed`  | Only search          |

`dealt` is the order in Browse, highest first. `kept` says that a story is saved: it is out of Browse, and stays in Saved until it is taken out, also when it is finished. So Saved shows every story with `kept`, and Finished every one that is `finished`.

Texts are fetched apart: `POST /items/bodies` with up to 60 ids. Ask one at a time at `/items/{id}` for those in `missing`; the server may have to fetch them from the source. The HTML is clean, with a small set of tags, and pictures as `/api/v1/pictures/{hash}`. The cut-paper art of a card is at `/api/v1/art/{art}/card.webp` and `/api/v1/art/{art}/wide.webp`.

## 4. Send what was done

Whatever happens on the device is written down there first and sent when there is a connection:

```http
POST /api/v1/notes
{ "notes": [
  { "id": "<uuid>", "at": "2026-01-02T08:30:00.000Z", "kind": "done", "item": "<item id>" },
  { "id": "<uuid>", "at": "2026-01-02T08:31:10.000Z", "kind": "listen", "number": 361, "second": 1220.5, "base": "2026-01-01T19:02:41.113Z" }
] }
```

- `id` is made by the device. Send the same note as often as you like: it is applied once, and answered `replayed` after that.
- `at` is when it happened, not when it is sent. Between two devices the later one wins, whatever order they arrive in; a finished story is not opened again by an older note.
- Up to 100 in a request, in order. `refused` means that it will not be taken as it is, and `message` says why: keep it, and show it to whoever did it.

Kinds: `open`, `place` (0 to 1), `later`, `keep`, `remove`, `done`, `undo` for stories. `keep` saves a story, or with `"kept": false` takes it out of Saved, back to where it was; `later` is an older name for saving it. For the rest: `listen`, `heard`, `list` for episodes; `settings`.

Of two places in an episode the furthest counts. So that going back on purpose counts too, a `listen` note has in `base` the `at` of the place that the device went on from: while that is still the newest there is, the note is taken as it is.

`packages/local/src/rules.ts` holds the same rules for a device, so that the screen can change before the server has answered. A test runs both over the same random notes and compares them.

## 5. Ask for more

`POST /table/deal` with `count`, and `kind` for only one kind, puts more in Browse: on top, or under what is there with `"below": true`. They arrive with the next pull. A tale's next part is at `/items/{id}/next`.

## 6. Episodes

1. `GET /episodes?year=2009`, or `?q=`, or `?list=mine`; `GET /episodes/{number}` for its acts.
2. `POST /episodes/{number}/fetch` has the server get the audio. `GET` the same address says how far it is: `have` of `size` bytes.
3. When it is `ready`, `GET /episodes/{number}/audio` with a `Range`. An answer holds 4 MB at most, so ask piece by piece; a download that was cut off goes on from its last byte.

The server deletes its copy two weeks after it fetched it. Keep yours.

Send a `listen` note every five seconds while playing, and when it stops.

## 7. Hear of changes at once

`GET /live` stays open and says that something changed, with the newest `seq`; pull when it is newer than yours. How to use it, and everything else a phone needs, is in [An iPhone app](iphone-app.md).
