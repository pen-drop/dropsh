import { ConfigError } from "dropsh/plugin";
import { describe, expect, it } from "vitest";
import { parseToolOptions } from "../../src/options.js";

describe("parseToolOptions", () => {
  it("defaults the endpoint to /mcp", () => {
    expect(parseToolOptions(undefined)).toEqual({ endpoint: "/mcp" });
    expect(parseToolOptions({})).toEqual({ endpoint: "/mcp" });
  });

  it("keeps a configured endpoint", () => {
    expect(parseToolOptions({ endpoint: "/api/mcp" })).toEqual({ endpoint: "/api/mcp" });
  });

  it("rejects a non-string or relative endpoint", () => {
    expect(() => parseToolOptions({ endpoint: 5 })).toThrow(ConfigError);
    expect(() => parseToolOptions({ endpoint: "mcp" })).toThrow(ConfigError);
  });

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
});
