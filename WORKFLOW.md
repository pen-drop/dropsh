# dropsh — WORKFLOW

Invoke `bakers:bb-workflow` and follow it for the ticket's current state.

Repository conventions live in `CLAUDE.md`: all committed artifacts are English; `pnpm run lint`,
`pnpm run typecheck` and `pnpm test` pass before every commit; integration tests need a live DDEV
instance. dropsh is a Node.js + TypeScript CLI (entity-agnostic Drupal 11 JSON:API helper), not a
Drupal application.

## bb-phase-provision

No per-worktree environment: `after_create` installs dependencies, nothing else. The integration
target is the shared `dropsh-test` DDEV multisite, provisioned once on the host by a human with
`pnpm run drupal:up` (torn down with `pnpm run drupal:down`); tests reach it over HTTP at the
static `*.dropsh-test.ddev.site` URLs in `tests/integrations/helpers/config.ts`. If
`pnpm run test:integration` cannot reach it, report that instead of provisioning from the run.

## bb-phase-work

| When | Skill |
|---|---|
| Ticket of type feature, bug or chore | `bakers:bb-recipe-superpowers` |

## bb-phase-validate

Run commands from the repository root; deduplicate. Ticket-specific functional checks apply separately.

| When | Command |
|---|---|
| Any code change | `pnpm run lint` |
| Any code change | `pnpm run typecheck` |
| Any code change | `pnpm test` |
| HTTP, auth or schema paths | `pnpm run test:integration` |

## bb-phase-deliver

Work lands through a pull request targeting the ticket's `base_branch`, by default `next`. The PR
title must be a Conventional Commit (`pr-title.yml` enforces it): it becomes the squash commit, and
the release version and notes derive from it. Pull requests into `next` squash; `next` -> `1.x`
is a merge commit that publishes the release (see `.github/workflows/release.yml`). The `validate`
workflow (lint, typecheck, test) must pass before merging.
