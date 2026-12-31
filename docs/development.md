# Working on Cascade

Node 24 or later, [pnpm](https://pnpm.io/installation) 12 (`npm install -g pnpm@12`), and Docker for the local Supabase.

```bash
pnpm install
pnpm stack:up     # a small Supabase on http://127.0.0.1:24521 (see dev/README.md)
pnpm dev          # http://localhost:3000, paste the keys of dev/supabase/dev.env in setup
```

`pnpm dev:seed` puts invented stories and episodes into the local stack while Cascade runs, the same each time, and sets it up first if nobody has (the passcode is then 246810). `--stories 500` makes more.

`http://localhost:3000/demo` needs neither Docker nor a setup.

## Tests

|                                  |                                                                                       |
| -------------------------------- | ------------------------------------------------------------------------------------- |
| `pnpm test`                      | The rules, the paper, the sources' readers, the API's description, the server's parts |
| `pnpm test:db`                   | The migrations and every rule in a real Postgres, against the device's own rules      |
| `pnpm build && pnpm test:e2e`    | The production build with the local stack: setup, the app, the demo, the API          |
| `pnpm build && pnpm test:visual` | Every screen beside its page of the board, in `tests/visual/board`                    |
| `pnpm build && pnpm test:perf`   | Frames, long tasks, tap to text                                                       |
| `pnpm budgets`                   | The size of what is loaded first (after a build)                                      |
| `pnpm test:live`                 | The real sites, to notice when one changes its pages. Needs the internet              |
| `pnpm test:server`               | A Cascade that is in use, at `CASCADE_URL`, with an API token in `CASCADE_TOKEN`      |

`pnpm test:server` changes nothing for good: it switches a few things over and back, and says so if anything is not as it was.

The journeys of the demo show all that the app can show, and `tests/e2e/shown.spec.ts` fails for a text or a movement that is in none of them. So a new screen, message or movement gets its moment in `apps/web/components/demo/journeys.ts`. Then measure that journey again, on a machine with nothing else to do: `pnpm build`, start it, and `pnpm demo:lengths http://localhost:3000 6 7` for the sixth and seventh.

The tests in a browser need its browsers once: `pnpm exec playwright install --with-deps`.

No other test touches the internet: `tests/support/stand-in/internet.ts` pretends to be it. Any of its sites can go wrong in six ways, from `503` to an answer that stops in the middle: `/control?host=slow.example&how=half`, and `how=well` for as before.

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
