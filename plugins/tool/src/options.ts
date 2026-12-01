import { ConfigError } from "dropsh/plugin";

export interface ToolOptions {
  endpoint: string;
  /** Per-call limit for `tools/call` in milliseconds; the MCP SDK default (60 s) when unset. */
  timeout?: number;
}

export function parseToolOptions(raw: unknown): ToolOptions {
  const input = (raw ?? {}) as Record<string, unknown>;
  const endpoint = input.endpoint ?? "/mcp";
  if (typeof endpoint !== "string" || !endpoint.startsWith("/")) {
    throw new ConfigError(`toolPlugin: endpoint must be a path starting with '/'`);
  }
  const timeout = input.timeout;
  if (timeout === undefined) return { endpoint };
  if (typeof timeout !== "number" || !Number.isInteger(timeout) || timeout <= 0) {
    throw new ConfigError("toolPlugin: timeout must be a positive integer (milliseconds)");
  }
  return { endpoint, timeout };
}
