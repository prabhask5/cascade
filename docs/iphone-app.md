# What an iPhone app needs

The server's address and an API token, and nothing else. Everything below is under `https://<your Cascade>/api/v1`; the machine-readable description, with every field, is at `/api/v1/openapi.json`, and [Building a client](api.md) explains the parts one by one. Supabase is never talked to directly, so a sign-in page in front of Cascade needs to leave out only `/api` (and `/demo`, if you want it).

## 1. Connect

1. `GET /instance` needs no token. It says that this is a Cascade (`"name": "Cascade"`), its `version`, and whether it is set up (`configured`). Anything else than JSON means that something in front of Cascade covers `/api`.
2. The token is made in Settings, under _API tokens_, where it is shown once beside the address, each with a button that copies it. Send it with everything: `Authorization: Bearer cr_…`. It does not run out, and is stopped in the same place. Keep it in the Keychain.
3. `GET /settings` tells whether it is good: `200`, or `401` when it is not known or was stopped.

## 2. Fill the phone's store

`GET /sync?after=0&limit=500` is the first page of everything: `items` (stories), `sources`, `episodes`, `listens` (places heard) and `settings`. `total` in the first answer says how many `items` and `episodes` there are in all, for showing how far it is. Keep the `seq` of each answer and ask from there while `more` is true. A table with nothing new is absent from an answer, and a row replaces the one with the same `id` (an episode's is its `number`). The app can be used as soon as the first page is there.

The other things a story is made of are asked for apart, and kept:

| What               | How                                                                                                                                                  |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Texts              | `POST /items/bodies` with up to 60 ids. Those it names in `missing` one at a time: `GET /items/{id}`                                                 |
| Pictures in a text | `GET /pictures/{hash}`, as the HTML names them. A web view does not send the token: fetch them yourself, and give it files or a `WKURLSchemeHandler` |
| The art of a card  | `GET /art/{art}/card.webp` and `wide.webp`, by the `art` of the story. They need no token                                                            |
| An episode's sound | [Below](#6-sound)                                                                                                                                    |

What stands where is in `state`, `kept` and `dealt`: see [Pull](api.md#3-pull).

## 3. Hear of changes in real time

`GET /live` stays open and answers with [server-sent events](https://html.spec.whatwg.org/multipage/server-sent-events.html):

```
event: ready
data: {"seq":48213}

event: change
data: {"seq":48220}

: beat
```

- `ready` comes at once. From then on, whatever changes is told of, usually within a third of a second.
- On `ready` and on every `change`: if its `seq` is higher than yours, `GET /sync?after=<yours>`. An event never says what changed.
- A line that begins with `:` says only that the connection lives. It comes every 20 seconds: after 45 seconds of nothing at all, take the connection for dead.
- When it ends, connect again after 1 second, then 2, 4 and so on up to 30. `ready` tells you whether you missed something.
- If it cannot be had, pull every 2 seconds while the app is open. As a safety net, pull every 30 seconds in any case.
- Hang up when the app has been in the background for 30 seconds; connect when it is back, and `ready` says what was missed.
- A stream whose token is stopped ends at once. Connecting again then answers `401`: ask for a new token, and keep what is on the phone.
- One server holds 20 streams. One more is answered `429`.

`URLSession.bytes(for:)` reads it line by line. Give the request a `timeoutInterval` of 45 seconds: it counts from the last byte.

## 4. What the owner does, also with no signal

Put it in the phone's own store and in a queue, show it, and send the queue in order: `POST /notes` with `{ "notes": [...] }`, a hundred at most. Each has an `id` made on the phone, so sending one again does nothing, and `at`, when it happened. Each is answered for: `applied`, `replayed`, or `refused` with why.

| `kind`     | What goes with it                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------- |
| `open`     | `item`: opened, so it is under Carry on                                                                                   |
| `place`    | `item`, `place` from 0 to 1: how far it is read                                                                           |
| `done`     | `item`: finished                                                                                                          |
| `keep`     | `item`, `kept`: saved, or taken out of Saved                                                                              |
| `remove`   | `item`: off the table, and only search finds it                                                                           |
| `undo`     | `item`, and `state` and `kept` as they were                                                                               |
| `listen`   | `number`, `second`, `duration`, `device` (the phone's name), `base`: every five seconds while it plays, and when it stops |
| `heard`    | `number`, `heard`                                                                                                         |
| `list`     | `number`, `on`, `order`: on My list, or off it                                                                            |
| `settings` | `changes` with only what is new                                                                                           |

`base` of a `listen` note is the `at` in the row of `listens` that the phone went on from. With it a deliberate step back counts; without it the furthest of two places is kept.

Of the same thing done on two devices the later `at` counts, and of two places in an episode the furthest. `packages/local/src/rules.ts` has every rule, in a few lines each, for the phone to do the same before the server has answered.

A request that is refused as a whole with `400` or `403` is final. Anything else, or no answer, is worth another try: at once when there is signal again or the app is opened, else after 1 second, then 2, 4 and so on up to 30. A single note that is `refused` is kept and shown, with its `message`.

## 5. Ask for more

| For                          | Route                                                                                             |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| More stories in Browse       | `POST /table/deal` with `count`, and `below: true` under what is there. They come by `/sync`      |
| The library of what there is | `GET /catalogue`, `/catalogue/titles`, `/catalogue/counts`; `POST /catalogue/fetch` for one story |
| The next part of a tale      | `GET /items/{id}/next`                                                                            |
| Episodes by year or words    | `GET /episodes?year=2009`, `?q=`; `GET /episodes/{number}` with its acts                          |
| Many numbers on My list      | `POST /episodes/list`                                                                             |

## 6. Sound

Playing with no signal needs the whole file on the phone.

1. `POST /episodes/{number}/fetch` has the server get it. Ask `GET` at the same address every second or two until `state` is `ready`; `size` says how large it is.
2. `GET /episodes/{number}/audio` with `Range: bytes=0-4194303`, and on from there. An answer holds 4 MB at most, and says in `Content-Range` how much there is. A download that was cut off goes on from its last byte.
3. Play the file. For playing while there is signal, give the player the same address and header: `AVURLAsset` takes it as `AVURLAssetHTTPHeaderFieldsKey`.

The server lets go of its copy after two weeks. A download in the background asks for each piece as a task of its own.

## 7. When something goes wrong

Every failure is `{"error": {"code": "…", "message": "…"}}`: a word to act on, and a sentence that can be shown as it is. `429` and `503` come with `Retry-After`, in seconds: ask again no sooner.

| Code                            | Status | What to do                                                          |
| ------------------------------- | ------ | ------------------------------------------------------------------- |
| `bad_request`                   | 400    | What was sent is not as described: a mistake in the app             |
| `unauthorized`                  | 401    | The token is not known or was stopped: ask for another              |
| `forbidden`                     | 403    | That is a browser's alone                                           |
| `needs_proof`, `wrong_passcode` | 403    | Part 8                                                              |
| `wait`                          | 429    | Part 8                                                              |
| `not_found`                     | 404    | It is not there (any longer), or there is no such address           |
| `conflict`                      | 409    | It cannot be done as things are; the message says why               |
| `rate_limited`                  | 429    | Wait as long as `Retry-After` says                                  |
| `internal_error`                | 500    | Try again later                                                     |
| `upstream_error`                | 503    | Supabase, or a source, did not answer: as with no answer            |
| `not_configured`                | 503    | Cascade has not been set up yet: `GET /instance` says how far it is |

## 8. What needs the passcode

Who may come in is not for a token alone: a program that found one must get no further with it. An app does these too, with the web app's passcode in the body of the very request:

```json
{ "name": "Watch", "proof": { "passcode": "123456" } }
```

| Request                                                  |                                                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `POST /tokens`, `DELETE /tokens/{id}`                    | Makes a token, stops one. `GET /tokens` needs no passcode, and marks the app's own with `current: true` |
| `DELETE /devices/{id}`                                   | Signs a device out                                                                                      |
| `POST /auth/passkeys/read`, `DELETE /auth/passkeys/{id}` | The passkeys. A new one is made in the web app, because it belongs to its address                       |
| `POST /auth/passcode/change`                             | `passcode` and `confirm`. Nobody is signed out by it, and every token goes on working                   |
| `POST /auth/logout`                                      | Signs the app out: its token is stopped                                                                 |
| `POST /auth/logout-everywhere`                           | Ends every session. Tokens go on working                                                                |
| `POST /setup/migrate`, `POST /setup/sql/read`            | For _Connection_: updates the tables; the SQL to paste where the server can't                           |

- **Ask for it each time, and keep it nowhere.** `passcode.length` of `/instance` says how many digits to draw; the last one sends it.
- `403 needs_proof`: none was sent. `403 wrong_passcode`: _Not that one._ `429 wait`: too many wrong ones, everybody's together; `Retry-After` counts down, and `error.wrong` says whether this one was looked at. **None of them is a `401`**: that still means that the token was stopped.
- Send it once. After no answer look what is there before you ask again, or there are two tokens.
- After signing out, keep the token until there is a `200`, or a `401` to the next request. A failure or no answer says nothing: a token that was not stopped goes on working.
- A server from before this has no `proof` in `/instance` and refuses all of it.

## 9. The rest

| For                          | Routes                                                                                                     |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Sources                      | `GET` and `POST /sources`, `PATCH` and `DELETE /sources/{id}`, `POST /sources/{id}/check`, `/sources/opml` |
| Settings                     | `GET` and `PATCH /settings`                                                                                |
| How the connection is        | `GET /connection`, `POST /connection/test`, `GET /setup/connection`                                        |
| What the server keeps        | `GET` and `DELETE /storage`                                                                                |
| Who is signed in, and tokens | `GET /devices`, `GET /tokens`                                                                              |
| All of it as one file        | `GET /export`, `POST /import`                                                                              |

What a token can't do, with the passcode neither: make a passkey, have a browser's session, and set up another Supabase connection. Those answer `403 forbidden`.
