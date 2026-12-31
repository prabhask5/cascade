# Contributing to Cascade

Thank you for looking. Cascade is maintained by one person in spare time, so small, focused changes are the easiest to take.

- **A bug**: [open an issue](https://github.com/prabhask5/cascade/issues/new/choose) with what you did, what happened, and the version (Settings → About). Leave out your keys and your address.
- **A vulnerability**: never in an issue. See [SECURITY.md](SECURITY.md).
- **A feature, or a change to the look**: open an issue before you write it, so that nobody works for nothing.

[docs/development.md](docs/development.md) has the setup and every command. [ARCHITECTURE.md](ARCHITECTURE.md) explains how it works: read the part you touch. [CLAUDE.md](CLAUDE.md) has the rules the code keeps, for people and for coding agents alike. "The owner", there and in the code, is whoever runs an instance.

## How a change goes

1. Write the test first, in `tests/`. Then make it pass.
2. A new screen, message or movement gets its moment in the demo's journeys (`apps/web/components/demo/journeys.ts`); a test fails for what no journey shows.
3. Update what the change makes untrue: the README, the guides in `docs/`, ARCHITECTURE.md, and CHANGELOG.md for whatever a user can notice.
4. Run `pnpm format && pnpm lint && pnpm typecheck && pnpm knip && pnpm test`, and the suites your change can matter to.
5. Open one focused pull request. It is merged, squashed, when its checks are green.
