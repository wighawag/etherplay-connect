# etherplay-connect

pnpm monorepo of the @etherplay packages (connect, connect-core, delegation, wallet-connector, wallet-connector-ethereum, openfort, dev-wallet-host). Design decisions live in `docs/adr/`; captured notes (observations, ideas) in `work/notes/`.

## Before committing

- Tests of the package you changed, e.g. `cd packages/etherplay-connect && pnpm test` (vitest plus the type tests).
- `pnpm format:check` from the root (prettier).
- A changeset for any change to a published package: `.changeset/<slug>.md` naming the package and `patch`, `minor` or `major`.

## Shipping

Releases go through changesets and the `release` GitHub workflow (`.github/workflows/release.yml`); nothing is published from a laptop.

1. Push a branch (`feat/...`, `fix/...`) with the change and its changeset, open a PR against `main`, and merge it once the `test` workflow is green.
2. The push to `main` makes the `release` workflow open (or update) a PR titled "Version Packages" from `changeset-release/main`, which bumps versions and changelogs from the pending changesets.
3. Merge that PR. The `release` workflow then runs `changeset publish`, publishing every bumped package to npm through trusted publishing (OIDC, no token). Check the published version with `npm view @etherplay/<package> version`.

A merge made through the API with the default token does not trigger `on: push`; if no "Version Packages" PR (or publish) follows a merge, run the `release` workflow by hand (`gh workflow run release.yml`).

Consumers: jolly-roger and the template-commit-reveal family depend on @etherplay/connect. Bump them only when they need the change.
