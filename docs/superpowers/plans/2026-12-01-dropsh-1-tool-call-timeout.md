# Tool call timeout Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Optional per-call `timeout` (ms) for `@dropsh/plugin-tool` so `tools/call` can outlast the MCP SDK's 60 s default.

**Architecture:** `parseToolOptions` validates `timeout`; `registerToolCommand` forwards it to `createToolClient`; `call()` hands it to `client.callTool(params, undefined, { timeout })`.

**Tech Stack:** TypeScript, `@modelcontextprotocol/sdk` 1.32.1, vitest.

**Spec:** `docs/superpowers/specs/2026-12-01-dropsh-1-tool-call-timeout-design.md`

## Global Constraints

- `timeout` is a positive integer in milliseconds; anything else → `ConfigError`.
- Without `timeout`, behavior is unchanged (SDK default 60 000 ms, -32001 on expiry).
- `parseToolOptions({})` still equals `{ endpoint: "/mcp" }` (no `timeout` key).
- Only `tools/call` gets the timeout; `tools/list`/`initialize` stay on the SDK default.

## Review Focus

- `timeout: undefined` given explicitly → treated as absent, no `ConfigError` (Task 1 test).
- `timeout: "120000"` (string), `NaN`, `Infinity`, `1.5` → `ConfigError` (Task 1 test).
- Expired timeout surfaces as `HttpError` with `body.code === -32001`, exit 5, via the existing `mapError` (Task 2 + 3 tests).
- A short `timeout` does not break `list()`/`get()` (they keep the default) — covered by Task 3 running `tool <name>`, which lists first.

---

### Task 1: Validate `timeout` in plugin options

**Files:**
- Modify: `plugins/tool/src/options.ts`
- Test: `plugins/tool/tests/unit/options.test.ts`

**Interfaces:**
- Produces: `interface ToolOptions { endpoint: string; timeout?: number }`; `parseToolOptions(raw: unknown): ToolOptions`.

- [ ] **Step 1: Write failing tests**

```ts
it("keeps a positive integer timeout", () => {
  expect(parseToolOptions({ timeout: 120000 })).toEqual({ endpoint: "/mcp", timeout: 120000 });
});
it("treats an undefined timeout as absent", () => {
  expect(parseToolOptions({ timeout: undefined })).toEqual({ endpoint: "/mcp" });
});
it("rejects a zero, negative, non-integer or non-number timeout", () => {
  for (const timeout of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, "120000"]) {
    expect(() => parseToolOptions({ timeout })).toThrow(ConfigError);
  }
});
```

- [ ] **Step 2:** `pnpm --filter @dropsh/plugin-tool test -- options` → FAIL (timeout dropped / no throw).
- [ ] **Step 3:** Implement: `Number.isInteger(t) && t > 0` else `ConfigError("toolPlugin: timeout must be a positive integer (milliseconds)")`; add `timeout` to the result only when defined.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Commit `feat(tool): validate timeout plugin option`.

### Task 2: Pass `timeout` to `callTool`

**Files:**
- Modify: `plugins/tool/src/client.ts` (`ToolClientOptions`, `call()`)
- Modify: `plugins/tool/tests/unit/helpers/server.ts` (`TestTool.handler` may return `Promise<CallToolResult>`)
- Test: `plugins/tool/tests/unit/client-call.test.ts`

**Interfaces:**
- Consumes: nothing from Task 1.
- Produces: `ToolClientOptions.timeout?: number`; `call()` sends `client.callTool({ name, arguments: args }, undefined, opts.timeout === undefined ? undefined : { timeout: opts.timeout })` (`exactOptionalPropertyTypes` forbids `{ timeout: undefined }`).

- [ ] **Step 1: Write failing tests** — add a `slow` tool whose handler resolves after 300 ms with text `"late"`.

```ts
it("fails with -32001 when the call outlasts the configured timeout", async () => {
  server = await startTestMcpServer(TOOLS);
  const client = createToolClient({ auth, baseUrl: server.baseUrl, timeout: 50 });
  const err = await client.call("slow", {}).catch((e: unknown) => e);
  expect(err).toBeInstanceOf(HttpError);
  expect((err as HttpError).body).toMatchObject({ code: -32001 });
});
it("waits for a slow call within the configured timeout", async () => {
  server = await startTestMcpServer(TOOLS);
  const client = createToolClient({ auth, baseUrl: server.baseUrl, timeout: 2000 });
  expect((await client.call("slow", {})).content).toEqual([{ type: "text", text: "late" }]);
});
it("leaves the SDK default when no timeout is set", async () => {
  // spy on Client.prototype.callTool; third argument is undefined
});
```

- [ ] **Step 2:** `pnpm --filter @dropsh/plugin-tool test -- client-call` → first test FAILS (call succeeds after 300 ms).
- [ ] **Step 3:** Implement the option and the `callTool` third argument.
- [ ] **Step 4:** Same command → PASS; whole `client-call` file green.
- [ ] **Step 5:** Commit `feat(tool): pass timeout to MCP callTool`.

### Task 3: Forward `timeout` from the `tool` command; document it

**Files:**
- Modify: `plugins/tool/src/command.ts` (spread `timeout` only when defined, as `exactOptionalPropertyTypes` requires)
- Modify: `plugins/tool/README.md` (configuration section: `timeout`, ms, default = SDK 60 s, only `tools/call`)
- Test: `plugins/tool/tests/unit/command.test.ts`

**Interfaces:**
- Consumes: `ToolOptions.timeout` (Task 1), `ToolClientOptions.timeout` (Task 2).

- [ ] **Step 1: Write failing test** — register via `toolPlugin({ timeout: 50 })`, run `tool slow` against a 300 ms tool: `process.exitCode === 5`, stderr JSON `error.code === "E_HTTP"`, `error.details.body.code === -32001`. A second test with `toolPlugin({ timeout: 2000 })` prints `"late"` and leaves exit code unset. (Extend the `run` helper to accept plugin options.)
- [ ] **Step 2:** `pnpm --filter @dropsh/plugin-tool test -- command` → first test FAILS (exit unset).
- [ ] **Step 3:** Implement the one-line forward; update README.
- [ ] **Step 4:** Same command → PASS.
- [ ] **Step 5:** Run `pnpm run lint && pnpm run typecheck && pnpm test` → all green. Commit `feat(tool): forward timeout option to the tool command`.

### Task 4: Functional validation at real scale (AC-1, AC-2)

Not committed; a transient probe under `assets-ai/DROPSH-1/` using `tests/unit/helpers/server.ts` with a tool that answers after 61 s:

- `createToolClient({ …, timeout: 120000 }).call("slow61")` resolves (AC-1).
- Same without `timeout` rejects with `HttpError` `body.code === -32001` after ~60 s (AC-2).

Record command, observation and commit SHA; then `pnpm run test:integration` (AC-5, needs the shared `dropsh-test` DDEV; report if unreachable).
