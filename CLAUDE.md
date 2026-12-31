# Cascade: the rules the code keeps

What is particular to this repository, for whoever changes it. How it works is in [ARCHITECTURE.md](ARCHITECTURE.md), and commands are in [docs/development.md](docs/development.md). "The owner" is whoever runs an instance.

## Rules

- **The screen never waits for the network.** Screens read the store (`packages/local`). What the owner does is a note, applied on the device first. Only setup and signing in may wait, and they show it.
- **No wait is silent.** What was pressed and asks the server goes through `components/waits.tsx`.
- **A note's rule lives twice**, in `cr_apply_note` (SQL) and `packages/local/src/rules.ts`. Change both; a test compares them.
- **A route is described** in `packages/shared/src/api.ts`, or a test fails. Answer errors with `ApiError` and a message a person can read.
- **The world is fetched through `lib/server/net.ts` only**, and every text is cleaned with `clean.ts`.
- **Movements are smooth.** While something scrolls only transform and opacity move. An endless movement ends where it began. Names of keyframes count in the whole app, so each is used once. Every movement has its fade for Reduce Motion.
- **Budgets are law.** `budgets.json` holds the size of what is loaded first (`pnpm budgets`). Make the code fit; do not raise them. Keep zod and Realtime out of the first scripts.
- **The look** follows the drawings in `tests/visual/board`; colours, letters and movements come from `packages/ui-tokens`.
- **The demo is the live app**: the same to the last pixel, with only the data invented. No component asks whether it is in the demo, and no style names it. [The rules](ARCHITECTURE.md#what-the-demo-may-not-do) are tested in `tests/e2e/demo-rules.spec.ts`.
- **A migration that was released is never changed.** Add another.
- **Words on the screen are plain and short.** Say what happened and what to do.
- **It runs anywhere containers do.** The guides name no particular deployment tool.
- Never commit secrets or personal data. Examples use `example.com`, and the demo's contents are made up or free to use.

## Decisions, and why

- **One container, and a Supabase that the owner already has.** Setup is in the browser, the configuration is encrypted in `/data`, and what matters is in Postgres, which self-hosters know how to back up.
- **Changes are heard from Supabase Realtime** on the web, which is quickest; `/api/v1/live` tells a phone app the same, so that it needs only this server's address and a token.
- **There is no "changed on two devices".** The owner writes nothing here, and for ticks, switches and places in an episode a rule decides.
- **Everything of a page is served under `/demo`**, so that a sign-in page in front of an instance has to leave out only `/demo` and `/api`.
- **In the demo, a way to a late part of a long journey takes up to 3 seconds**: the steps before it are really done.

## What is easily overlooked

- A new screen, message or movement needs its moment in the demo's journeys, and a changed look needs its drawing in `tests/visual/board` changed too. Tests fail for both.
- `/` and `/setup` are within 1 KB of their budgets. Styles that only one page needs are in its own file (`settings/pages.css`, `pad.css`).
- Supabase refuses an `update` or `delete` without `where`, also inside a function. The local stack does not.
- Some proxies replace the body of a `502`. What fails here answers `503`.
- iOS paints the strip at the clock in the colour of the body: whatever dims the page has `data-dims`.
