# An iPhone app

What a native app needs to know, on top of [Building a client](api.md). It is set up with two things: the server's address and an API token. No passcode, no Supabase address, no second host: everything goes to `https://<the server>/api/v1`, with

```http
Authorization: Bearer <API token>
```

A sign-in page in front of the server (Cloudflare Access, for one) has to let `/api` through. Nothing here depends on any other path.

## Setting it up

1. The owner makes a token in the web app: **Sources → API tokens**. It is shown once and does not expire.
2. The app asks for the address and the token, and keeps the token in the Keychain.
3. `GET /instance` says whether this is a Cascade and whether it is set up. It needs no token.
4. `GET /sync?after=0` is the first pull. `401` means the token is wrong, or was revoked: ask for a new one, and keep what is on the phone.

## What a token opens

| For                 | Routes                                                                                                     |
| ------------------- | ---------------------------------------------------------------------------------------------------------- |
| Everything there is | `GET /sync`, `GET /live`                                                                                   |
| What the owner does | `POST /notes`                                                                                              |
| Stories             | `POST /items/bodies`, `GET /items/{id}`, `GET /items/{id}/next`, `POST /table/deal`                        |
| Pictures            | `GET /pictures/{hash}`, `GET /art/{kind}/{name}/{file}`                                                    |
| The library         | `GET /catalogue`, `/catalogue/titles`, `/catalogue/counts`, `POST /catalogue/fetch`                        |
| Episodes            | `GET /episodes`, `/episodes/{number}`, `POST` and `GET /episodes/{number}/fetch`, `POST /episodes/list`    |
| Their sound         | `GET /episodes/{number}/audio`, with `Range`                                                               |
| Sources             | `GET` and `POST /sources`, `PATCH` and `DELETE /sources/{id}`, `POST /sources/{id}/check`, `/sources/opml` |
| Settings            | `GET` and `PATCH /settings`                                                                                |
| All of it as a file | `GET /export`, `POST /import`                                                                              |
| How it is           | `GET /connection`, `GET` and `DELETE /storage`, `GET /devices`, `GET /tokens`                              |

Closed to a token, and answered `403`: signing in and out, changing the passcode, everything under `/setup` (the Supabase connection), and making or revoking tokens. Those are done in the web app.

`GET /sync` has all of it: stories, sources, episodes, places heard and settings. The other `GET` routes are for asking about something the phone does not have.

## Hearing of changes

```http
GET /api/v1/live
```

answers with `text/event-stream` and stays open:

```
event: ready
data: {"seq":48213}

event: change
data: {"seq":48220}

: beat
```

- `ready` comes once the server is really listening, which can take a few seconds.
- `change` comes when anything `/sync` gives has changed. `seq` is the newest number there is. It never says what changed.
- `: beat` comes every 20 seconds, so that nothing on the way cuts a quiet connection.
- The stream ends when the token is revoked. Connecting again is answered `401`.
- One server holds 20 streams. One more is answered `429`: pull instead, and try again later.

The rules for the phone:

1. Pull first, then open `/live`. On `ready` and on every `change`, pull from your last `seq`. Skip it when the event's `seq` is not newer than yours.
2. When the connection is lost, connect again after 1 second, then 2, 4 and so on up to 30. Pull after every reconnect.
3. When nothing has come for 45 seconds, not even a beat, the connection is dead: close it and connect again.
4. If `/live` is missing or keeps failing, pull every 2 seconds while the app is open.
5. When the app goes to the background, close the stream. When it comes back, connect and pull.

In Swift, `URLSession.bytes(for:)` and `.lines` read it line by line. Set `timeoutIntervalForRequest` of its session to 45 seconds, which is rule 3.

## What the owner does

Write it down on the phone first, show it at once, and send it right away: a queue of [notes](api.md#4-send-what-was-done), each with an id the phone made. A note that did not go through is sent again, as often as it takes: the server applies it once. Never wait for the server to show something.

Names that help: put the phone's name in `device` of a `listen` note. The web app says "Heard further on Ada's iPhone" with it.

## Sound

Playing with no signal needs the whole file on the phone.

1. `POST /episodes/{number}/fetch` has the server get it. Ask `GET` at the same address every second or two until `state` is `ready`; `size` says how large it is.
2. `GET /episodes/{number}/audio` with `Range: bytes=0-4194303`, and on from there. An answer holds 4 MB at most, and says in `Content-Range` how much there is. A download that was cut off goes on from its last byte.
3. Play the file. For playing while there is signal, give the player the same address and header.

`AVURLAsset` takes the header as `AVURLAssetHTTPHeaderFieldsKey`. A download in the background asks for each piece as a task of its own.

## Pictures

The HTML of a text names its pictures as `/api/v1/pictures/{hash}`. A web view does not send the token with them: fetch them yourself, with the token, and give the web view files, or a `WKURLSchemeHandler` that does it. The art of the cards needs no token.
