# Cascade

This app follows [Apps for one person](https://github.com/prabhask5/standards/blob/main/docs/one-person-apps.md).

What it does otherwise, and why:

- The page hears of changes from Supabase Realtime, which tells it at once; `/api/v1/live` tells the same to the iPhone app.
- There is no _Changed on two devices_: the owner writes nothing here, and for ticks, switches and places a rule decides.
- The bar and the sign of the demo fold into one dot in the page's margin, and not into a circle at the top (the owner's rules of 29 December 2026).
- In the demo a way to a late part of a long journey takes up to 3 seconds: the steps before it are really done.

Read [ARCHITECTURE.md](ARCHITECTURE.md) first, then [docs/development.md](docs/development.md) for commands.

- Screens read the store (`packages/local`) and never wait for the network. What the owner does is a note, applied on the device first.
- A note's rule lives in `cr_apply_note` (SQL) and `rules.ts`. Change both; a test compares them.
- A route is described in `packages/shared/src/api.ts` or a test fails. Answer errors with `ApiError` and a message a person can read.
- Fetch from the world only through `lib/server/net.ts`, and clean every text with `clean.ts`.
- Only transform and opacity move while something scrolls. Give every movement its fade for Reduce Motion.
- Keep zod and Realtime out of the first scripts; `pnpm budgets` will tell.
- Colours, letters and movements come from `packages/ui-tokens`. The look follows `tests/visual/board`.
- Do not name a particular deployment tool in this repository: it runs anywhere containers do.
- **The demo is the live app** ([the rules](ARCHITECTURE.md#what-the-demo-may-not-do), tested in `tests/e2e/demo-rules.spec.ts`): the same to the last pixel, with only the data invented. No `if` and no style for the demo in the app; what it has of its own floats and folds into one dot, where nothing is under it; and it stays in the light the viewer has. If a rule cannot be kept somewhere, show the owner a picture and ask.
- Words on the screen are plain and short. Say what happened and what to do.
