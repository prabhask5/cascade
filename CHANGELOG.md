# Changelog

What changed for whoever uses Cascade or builds on it. The newest is on top.

## Unreleased

### For an iPhone app

- An API token and the server's address are enough for a whole app. How to build one is in [docs/iphone-app.md](docs/iphone-app.md).
- `GET /api/v1/live` tells at once that something changed, over one connection to this server.
- An API token no longer changes the PIN, signs devices out, reads or changes the Supabase connection, or revokes tokens. Do that in the web app.

### Reading, listening, saving

- On a computer the picture of a story lies on top of the page and scrolls away with it.
- The player unfolds out of the bar at the bottom, and shows what the episode is about, its download and My list.
- One bookmark saves a story: out of Browse, and in Saved until you take it out. What was "for later" or "kept" is all in Saved.
- A download can be removed where it is.
- The demo can play everything by itself, one scene after the other.
- Sources, Connection shows what goes over the connection as it happens, on both sides of the server.

### Fixed

- A new version of the app is taken by itself as the app is opened, or with a touch on _Reload_ while it is used. Before, it waited until every window of the app was closed. To get this one, close them all once more.
- The archive of This American Life was missing its first two hundred episodes and the newest ones.
- Titles from the SCP Wiki no longer end in the name of the site.
- A touch on the menu while something was closing left the app.
- What was done just before the app was closed could be lost on a slow device.
- The button on an empty list was cut off where its title took two lines.
- On a short phone, the sheets of paper during setup covered the words above them.
