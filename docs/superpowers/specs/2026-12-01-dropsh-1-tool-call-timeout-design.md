# DROPSH-1 — per-call timeout for `@dropsh/plugin-tool`

## Intent

`createToolClient().call()` sends `client.callTool({ name, arguments })` without `RequestOptions`,
so the MCP SDK applies its `DEFAULT_REQUEST_TIMEOUT_MSEC` of 60 000 ms. A tool that runs longer
fails on the client with MCP error -32001 `Request timed out` (exit 5, `E_HTTP`) while the server
keeps working. bakers.build hits this with multi-minute `provision_exec` calls and currently
carries a pnpm patch for it.

## Goals

- `toolPlugin({ endpoint, timeout })` accepts an optional `timeout` in milliseconds.
- `registerToolCommand` passes it to `createToolClient({ …, timeout })`.
- `createToolClient` passes it as `client.callTool(params, undefined, { timeout })`.
- Exported types: `ToolOptions.timeout?: number`, `ToolClientOptions.timeout?: number`.

## Non-goals

- A per-invocation CLI flag (`--timeout`).
- Applying the limit to `tools/list` or `initialize`; only `tools/call` runs long.
- Progress-notification based timeout resets (`resetTimeoutOnProgress`, `maxTotalTimeout`).
- The bakers.build follow-up (dependency bump, removing the patch).

## Anti-goals

- Changing behavior when `timeout` is absent: the SDK default (60 s) must still apply.

## Constraints

- `timeout` must be a positive integer; `0`, negatives, non-integers, non-numbers throw
  `ConfigError` from `parseToolOptions` (configuration time, not call time).
- `parseToolOptions` keeps returning `{ endpoint }` exactly when `timeout` is absent (existing
  tests compare with `toEqual`).
- `createToolClient` trusts its caller (library path, typed option); validation lives only at the
  plugin config boundary, like `endpoint`.

## Approaches

1. **Option on plugin + client, passed to `callTool` (chosen).** The intake names this design; it
   matches the reference patch in bakers.build and touches three source files.
2. Global `--timeout` flag on the `tool` command. Rejected: out of scope; the caller that needs it
   configures the plugin, not each invocation.
3. Raise the timeout unconditionally (e.g. 10 min). Rejected: changes existing behavior (anti-goal)
   and hides hung servers.

## Left to the builder

- How `call()` omits the options when unset (`exactOptionalPropertyTypes` forbids
  `{ timeout: undefined }`); the SDK then applies `DEFAULT_REQUEST_TIMEOUT_MSEC`.
- README wording for the new option.
