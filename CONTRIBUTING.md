# Contributing to Cascade

Thank you for looking. Cascade is maintained by one person in spare time, so small, focused changes are the easiest to take.

- **A bug**: [open an issue](https://github.com/prabhask5/cascade/issues/new/choose) with what you did, what happened, and the version (Settings → About). Leave out your keys and your address.
- **A vulnerability**: never in an issue. See [SECURITY.md](SECURITY.md).
- **A feature, or a change to the look**: open an issue before you write it, so that nobody works for nothing.

[docs/development.md](docs/development.md) has the setup and every command. [ARCHITECTURE.md](ARCHITECTURE.md) explains how it works: read the part you touch. "The owner", there and in the code, is whoever runs an instance.

## How a change goes

1. Write the test first, in `tests/`. Then make it pass.
2. A new screen, message or movement gets its moment in the demo's journeys (`apps/web/components/demo/journeys.ts`); a test fails for what no journey shows.
3. Update what the change makes untrue: the README, the guides in `docs/`, ARCHITECTURE.md, and CHANGELOG.md for whatever a user can notice.
4. Run `pnpm format && pnpm lint && pnpm typecheck && pnpm knip && pnpm test`, and the suites your change can matter to.
5. Open one focused pull request. It is merged, squashed, when its checks are green.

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
