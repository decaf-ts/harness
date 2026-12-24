import { HarnessError } from "../../../../src/shared/errors";
import { parseMcpServerConfigs } from "../../../../src/backend/core/tools/McpToolBridge";
import { describe, expect, it } from "vitest";

function failure(action: () => unknown): unknown {
  try {
    action();
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to throw");
}

describe("parseMcpServerConfigs", () => {
  it("returns no servers when the variable is absent or blank", () => {
    expect(parseMcpServerConfigs({})).toEqual([]);
    expect(parseMcpServerConfigs({ HARNESS__MCP__SERVERS: "   " })).toEqual(
      []
    );
  });

  it("parses a JSON array of server configs", () => {
    const configs = parseMcpServerConfigs({
      HARNESS__MCP__SERVERS: JSON.stringify([
        { transport: "stdio", serverName: "echo", command: "node" },
        { transport: "streamable-http", serverName: "web", url: "http://x" },
      ]),
    });

    expect(configs).toEqual([
      { transport: "stdio", serverName: "echo", command: "node" },
      { transport: "streamable-http", serverName: "web", url: "http://x" },
    ]);
  });

  it("parses a JSON object keyed by server name and injects serverName", () => {
    const configs = parseMcpServerConfigs({
      HARNESS__MCP__SERVERS: JSON.stringify({
        web: { transport: "streamable-http", url: "http://x" },
      }),
    });

    expect(configs).toEqual([
      { serverName: "web", transport: "streamable-http", url: "http://x" },
    ]);
  });

  it("fails loud on malformed JSON", () => {
    const error = failure(() =>
      parseMcpServerConfigs({ HARNESS__MCP__SERVERS: "not-json" })
    );
    expect(error).toBeInstanceOf(HarnessError);
    expect((error as HarnessError).code).toBe(400);
    expect((error as HarnessError).message).toContain("must be valid JSON");
  });

  it("rejects entries with a missing server name or unknown transport", () => {
    const missingName = failure(() =>
      parseMcpServerConfigs({
        HARNESS__MCP__SERVERS: JSON.stringify([
          { transport: "stdio", command: "node" },
        ]),
      })
    );
    expect(missingName).toBeInstanceOf(HarnessError);
    expect((missingName as HarnessError).message).toContain(
      "serverName must be a non-empty string"
    );

    const badTransport = failure(() =>
      parseMcpServerConfigs({
        HARNESS__MCP__SERVERS: JSON.stringify([
          { transport: "carrier-pigeon", serverName: "x" },
        ]),
      })
    );
    expect(badTransport).toBeInstanceOf(HarnessError);
    expect((badTransport as HarnessError).message).toContain(
      'transport must be "stdio" or "streamable-http"'
    );
  });
});
