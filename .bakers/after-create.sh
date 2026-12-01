#!/bin/sh
set -e
# dropsh is a Node CLI, not a Drupal app: a fresh worktree shares .git but not node_modules,
# so one-time setup only installs deps. The integration target is the shared `dropsh-test`
# DDEV multisite, provisioned once on the host (`pnpm run drupal:up`), never per worktree.
pnpm install --frozen-lockfile
