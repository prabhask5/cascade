# Working on Cascade

Node 24 or later, pnpm, and Docker for the local Supabase.

```bash
pnpm install
pnpm stack:up     # a small Supabase on http://127.0.0.1:24521 (see dev/README.md)
pnpm dev          # http://localhost:3000, paste the keys of dev/supabase/dev.env in setup
```

`http://localhost:3000/demo` needs neither Docker nor a setup. A new screen, state or movement gets a scene in `apps/web/components/demo-scenes.ts`, and a step that shows it in one of the journeys (`demo-journeys.ts`), where it comes up in the story by itself. A test fails while a scene is in none.

## Tests

|                                  |                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm test`                      | The rules, the paper, the sources' readers, the API's description, the server's parts |
| `pnpm test:db`                   | The migrations and every rule in a real Postgres, against the device's own rules      |
| `pnpm build && pnpm test:e2e`    | The production build with the local stack: setup, the app, no signal, the API         |
| `pnpm build && pnpm test:visual` | Every screen beside its page of the board, in `tests/visual/board`                    |
| `pnpm build && pnpm test:perf`   | Frames, long tasks, tap to text                                                       |
| `pnpm budgets`                   | The size of what is loaded first (after a build)                                      |
| `pnpm test:live`                 | The real sites, to notice when one changes its pages. Needs the internet              |
| `pnpm test:server`               | A Cascade that is in use, at `CASCADE_URL`, with an API token in `CASCADE_TOKEN`      |

`pnpm test:server` changes nothing for good: it switches a few things over and back, and says so if anything is not as it was. What it can't see, how it looks and moves, is in the demo: its journeys go through every screen, state and movement.

No other test touches the internet: `tests/support/internet.ts` pretends to be it.

Each end-to-end test stands on its own: it makes what it needs and leans on no test before it. CI runs one that failed once more, by itself, and one that needs another can only fail again. To see it: `pnpm test:e2e tests/e2e/lock.spec.ts:174 --project=chromium-desktop`.

Before a pull request: `pnpm format && pnpm lint && pnpm typecheck && pnpm knip && pnpm test`.

## What is generated

Edit the source, run the command, commit both. CI runs them again and compares.

| File                                  | From                                   | Command            |
| ------------------------------------- | -------------------------------------- | ------------------ |
| `docs/configuration.md`               | `packages/shared/src/configuration.ts` | `pnpm docs:config` |
| `packages/ui-tokens/css`              | `packages/ui-tokens/tokens.json`       | `pnpm tokens`      |
| `packages/db/src/bundle.generated.ts` | `packages/db/migrations`               | `pnpm db:bundle`   |

## A change to the look

The board is the source of truth. Change its page in `tests/visual/board` in the same pull request, and say why.

## A change to the database

Add a migration; never change one that was released. If a note's rule changes, change `cr_apply_note` and `packages/local/src/rules.ts` together.
