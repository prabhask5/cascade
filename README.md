# Cascade Reader

Good things to read and hear where there is no signal. Cascade puts stories on your phone before you go underground: your own feeds, unusual and featured Wikipedia, the SCP library with its tales, and any episode of This American Life. You see many at once and pick; what you have finished never comes back.

![Browse, a story, the player, and Browse at night](docs/images/screens.webp)

- **Made for the subway.** Everything you see is already on the device. Reading, finishing, saving, searching and listening work the same with no connection, and your devices agree again when it returns.
- **Never the same thing twice.** A story leaves Browse only when you finish it or take it away yourself. After that, only search finds it.
- **Episodes to keep.** Download any episode, play it from the lock screen, go on from where you were on another device.
- **Yours.** One container on top of your own Supabase, locked with a PIN. No accounts, no tracking, no environment variables to fill in.
- **An API** for everything the app does, with an OpenAPI document and tokens you can take back.

## Run it

You need Docker and a Supabase (self-hosted or not).

```bash
git clone https://github.com/prabhask5/cascade.git
cd cascade
docker compose up -d --build
```

Open `http://localhost:3000`. The setup asks for your Supabase's address and keys, makes its own tables (all named `cr_…`), lets you choose a PIN, and asks what you like. Then put it behind HTTPS: browsers keep apps for offline use only from a secure address.

On an iPhone, open it in Safari, then **Share → Add to Home Screen**, and use it from there. [docs/deploy.md](docs/deploy.md) has the rest: a reverse proxy, updates, backups, a forgotten PIN.

To look around first, open `/demo` and switch it on: the whole app with made-up contents, kept in the browser's memory. Its journeys go through everything, setup included, by themselves; the list at its edge has them, and every single screen.

## Documents

|                                                |                                                              |
| ---------------------------------------------- | ------------------------------------------------------------ |
| [docs/deploy.md](docs/deploy.md)               | Running it, updating it, backing it up                       |
| [docs/configuration.md](docs/configuration.md) | Every optional variable                                      |
| [docs/api.md](docs/api.md)                     | Building a client: signing in, syncing, sending notes, audio |
| [docs/iphone-app.md](docs/iphone-app.md)       | An iPhone app: an address, a token, and the live stream      |
| [ARCHITECTURE.md](ARCHITECTURE.md)             | How it works and why                                         |
| [docs/development.md](docs/development.md)     | Working on it, and its tests                                 |
| [SECURITY.md](SECURITY.md)                     | Reporting a vulnerability                                    |

## Whose words these are

Cascade fetches from the sources for you, for your own reading, and shows where each piece came from. Wikipedia's text is under CC BY-SA 4.0 and the SCP Wiki's under CC BY-SA 3.0; the credit and a link are at the end of every story. SCP pages come from [scp-data](https://github.com/scp-data/scp-data). Episodes of This American Life belong to This American Life: Cascade downloads them from its own site for one listener, and is not connected with the show. If you like it, [support it](https://www.thisamericanlife.org).

The code is under the [MIT licence](LICENSE).
