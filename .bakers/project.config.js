// @bakers-schema-version 1
// The project's bakers.build configuration — committed and identical for
// everyone. A conductor is this machine (machine.config.js) + this project +
// the variant (project.<name>.config.js). Connections are private files.
//
// Each addon in `addons` fills its slots through its preset: herdr supplies
// the executor and the worktree. The server comes from the connection,
// by default @bakers-build/addon-remote-drupal.

/** @type {import('@bakers-build/core').ProjectConfig} */
export default {
  schema_version: 1,
  project: { name: "dropsh" },
  // The run budget (max_parallel) is set on the machine in the backend.
  // Transcripts upload only where the server's run-log storage allows it.
  // Set to false to keep this conductor's transcripts local even then.
  // Metrics are unaffected either way.
  capture_logs: true,
  // Lifecycle hooks are conductor-owned: they live at the config top
  // level — NOT on a plugin descriptor's `with.hooks`.
  hooks: { after_create: "sh .bakers/after-create.sh" },
  addons: [
    { use: "@bakers-build/addon-herdr-core" },
    // Forge tools (forge_fetch, forge_push, forge_pr_upsert, forge_checks, forge_merge) for runs;
    // the conductor authenticates with its own `gh` login.
    {
      use: "@bakers-build/addon-forge",
      with: {
        // Keyed by base branch, matching the release workflow: next -> 1.x is a merge commit
        // (the Release job needs HEAD^2) and keeps `next`; ticket branches squash into next,
        // where the PR title becomes the Conventional Commit the version derives from.
        merge: {
          "1.x": { method: "merge", delete_source: false },
          "*": { method: "squash", delete_source: false },
        },
        backend: { use: "@bakers-build/addon-forge-github", with: { repository: "pen-drop/dropsh", auth: "gh" } },
      },
    },
  ],
};
