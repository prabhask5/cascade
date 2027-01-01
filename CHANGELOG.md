# Changelog

What changed for whoever uses Cascade or builds on it. The newest is on top. Cascade is deployed from `main`; Settings, About and `GET /api/v1/instance` say which version runs.

## 1.2.6, 1 January 2027

- No finger zooms Cascade any more, and a phone shows it upright only: on its side it asks to be turned, and takes nothing meanwhile, not from a keyboard either.
- Started from the Home Screen, it begins without a flash of another colour.

## 1.2.5, 1 January 2027

- While Supabase starts, or something in front of it answers in its place, nothing is taken for done that is not. A setting changed through the API and not saved is no longer answered with "saved", an export never leaves your settings out by mistake, and a story, an episode or a feed that could not be read for a moment is no longer said not to exist.
- Signing out, here or everywhere, signing a device out, and choosing a new passcode after `RESET_PASSCODE` say that they are done only when Supabase has said so. Where a part of it failed, trying again does the rest.
- Such an answer counts as a failure in Settings, Connection, whichever part of the server asked.

## 1.2.4, 31 December 2026

- The boat on an episode that is coming goes up and down evenly again. Since 1.2.0 it rose slowly and dropped back in one frame. How much of the episode is here grows without a stutter, in the strip and in the ring.
- In the drawings of a storm and of the way a request takes, the boat no longer halts four times on each wave, and the rain falls on without a jump.
- With night chosen in the app on a device that is light, a slow start no longer begins with one light frame.
- A site that stops in the middle of its answer is said to have done so, in words.
- Setup calls the two keys of Supabase what Supabase calls them now, _publishable_ and _secret_, with the older names (anon, service role) beside them. Keys of either kind are taken, as before.
- For whoever finds this repository: where the Supabase keys are, how to contribute, a form for bugs, and `pnpm dev:seed`, which fills the local stack with invented stories.

## 1.2.3, 31 December 2026

- The opening is smooth on a large screen. It is the same film to the eye and to a measure of each point, drawn by the graphics chip: it had worked out four blurred shadows as large as the whole window for each frame, of which a thin strip was ever seen.

## 1.2.2, 30 December 2026

- _Choose_ under Bring in and take out opens the file picker again. Since 1.2.0 a press on it did nothing.
- The menu under Passcode, _Ask for it_, opens wherever it is pressed. Before, a press could mark it and not open it.

## 1.2.1, 30 December 2026

- A wait is calmer: what was pressed keeps its words and its width, and only the wave goes along its foot. What is there at once shows nothing. A device, a token, a passkey or a source that is being taken away is struck through until the server has done it.
- _Try now_ stays, with its message, for as long as the server does not answer. Before, the message went and nothing was said.
- With the phone on its side the passcode has all its keys. The last row, with 0, was below the edge.
- On an iPhone the strip behind the clock is as dark as the page under a question.
- A search for _There’s_ also finds _There's_: an iPhone types curly quotation marks.

## 1.2.0, 30 December 2026

- Nothing waits in silence. Whatever asks the server for something says what it is doing, and a wave goes along its key until the server has answered: stopping a token, signing a device out, checking a source, adding one, _Fetch more now_, play on an episode that is not here yet, and the rest. The dots bob while a passcode is checked, the search field waves while the server is asked, and a picture that is still coming breathes.
- In the demo the list of journeys floats over the page it was opened on, like everything else that is the demo's own. A press beside it is the way back.
- Devices, API tokens, passkeys and what the server holds come by themselves once there is a signal again. Before, the page had to be opened again.
- Two quick presses are one: the second no longer hits what has just come to the place of the first.
- Two tabs of one browser with no signal each keep what was done in them. Before, one could overwrite the other's.
- Closed in the middle of the very first fetching, Cascade goes on with it, and no longer says that nothing is switched on.
- An episode that was only opened no longer says that it could not be played.
- A story of another year says which year it was read in.
- The first window that ever opened Cascade on a device also hears of a new version that another window took.
- Where Supabase refuses live updates, it is asked again less and less often, and not every second.

## 1.1.0, 30 December 2026

- A new icon: the paper boat alone. To have it on an iPhone, remove Cascade from the Home Screen and add it again.
- The demo is the live app to the last pixel. What it has of its own is one sign, which folds into a small dot at the edge with your first tap. A journey's bar folds into the same dot. Day and night stay as you have them.
- Cascade opens with its film also when you are signed out, and in the demo. It fills the whole window.
- From the Home Screen nothing is behind the strip at the top that iOS 27 blurs.
- Nothing is cut off on a narrow iPhone. A word without an end breaks, and what is written from the right begins there.
- A token, the SQL and the report can be copied without https too. Where a browser does not let it, it says so and has the text selected.

## 1.0.0, 29 December 2026

### Getting in, settings and setup

- The app is called Cascade, in every place.
- The PIN is a passcode now. The one you have goes on working. Its page has no words, only the sea, the dots and the keys, and the boat goes further with each digit. The last digit sends it. To change it, the one you have is asked for first. The variable for a forgotten one is `RESET_PASSCODE`.
- A passkey can open Cascade as well: Settings, Passcode adds one.
- After five wrong passcodes the server waits, for everybody and also after a restart. A device that is signed in goes on.
- Settings is a list of pages: Passcode, Devices, API tokens, Connection and the rest each have their own.
- What cannot be undone is asked first, in a window. What can be undone is done, and shows _Undo_.
- Setup is three pages. Each field is looked at when you leave it, and says what is wrong in words.
- Messages come one at a time in one box above the bar. With no signal a small sign stays, and counts what waits to be sent.
- A change that the server does not take is kept, and can be looked at. Before, it was dropped.
- What was done on another device comes in its place with a line of light around it. Of two places in an episode the furthest is kept.
- Signing out works with no signal.
- A new version always says so, also in an app that is open the whole time, and never loads by itself.
- The boat goes through the wave as Cascade is started. A touch skips it.
- The demo plays journeys: fifteen walks through all of Cascade that go by themselves. A bar over the page has the keys of a music player and a line to go along, and folds into a small ring. A touch on the page has everything stand still.
- The demo lasts until its tab is closed or _Exit_, and works with no signal and from the Home Screen.
- Play on an episode that is not here yet plays it as soon as some of it is. Before, one had to press again.
- An address of nothing, and a page that breaks, each have a picture and a way out. What breaks takes only its own page with it.

### For an iPhone app

- An API token and the server's address are enough for a whole app. How to build one is in [docs/iphone-app.md](docs/iphone-app.md).
- `GET /api/v1/live` tells at once that something changed, over one connection to this server.
- An API token no longer changes the passcode, signs devices out, changes the Supabase connection, or stops tokens. Do that in the web app.
- The live stream says `ready` at once, and ends at once when its token is stopped. The first page of `/sync` says how many stories and episodes there are in all.

### Reading, listening, saving

- On a computer the picture of a story lies on top of the page and scrolls away with it.
- The player unfolds out of the bar at the bottom, and shows what the episode is about, its download and My list.
- One bookmark saves a story: out of Browse, and in Saved until you take it out. What was "for later" or "kept" is all in Saved.
- A download can be removed where it is.
- The demo opens with a button in Settings, and at `/demo`.
- Settings, Connection shows what goes over the connection as it happens, on both sides of the server.

### Fixed

- In Safari on an iPhone, the strip under the page has the colour of what stands above it: in a story opened after another, while something is asked, and during setup.
- _Use a passkey_ on the page to sign in looks like a button.
- The next part of a tale opened as a small picture of itself.
- What is wrong with an episode is said where nothing has to move for it.
- A new version waited until every window of the app was closed. Now _Reload_ takes it. To get this one, close them all once more.
- The archive of This American Life was missing its first two hundred episodes and the newest ones.
- Titles from the SCP Wiki no longer end in the name of the site.
- A touch on the menu while something was closing left the app.
- What was done just before the app was closed could be lost on a slow device.
- The button on an empty list was cut off where its title took two lines.
- On an iPhone's Home Screen a dark blur lay over the top of the app, and a strip at its bottom stayed empty. iOS reads this only when the icon is made: take it away and add Cascade to the Home Screen once more.
- With an icon that was made before that, the bar at the bottom now reaches the end of the screen too. The blur at the top goes only with a new icon.
- Setup refused an address without `https://` that it had just understood, and went on saying that something was wrong once it was right.
- Notices lay over the small player and its button.
- What scrolls in the player went away along a straight line, and now does behind the cut edge.
- On a short phone, the sheets of paper during setup covered the words above them.
- Search and Settings come up as a sheet of paper with a cut edge. Before, what lay under them looked chopped off on the way.
- A part of the app or a picture that does not arrive is asked for again. Before, one missing part took the whole page with it.
