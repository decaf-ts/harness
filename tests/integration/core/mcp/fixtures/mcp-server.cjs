#!/usr/bin/env node
"use strict";

/**
 * Minimal MCP JSON-RPC 2.0 server used as a real stdio fixture for the harness
 * integration suite. Framing: one JSON object per newline on stdin/stdout.
 *
 * Environment:
 *   - MCP_FIXTURE_ID: identity echoed by the `echo` tool (default "fixture").
 */

const fixtureId = process.env.MCP_FIXTURE_ID || "fixture";
const envFile = process.env.MCP_FIXTURE_ENV_FILE;
if (envFile) {
  require("node:fs").writeFileSync(envFile, JSON.stringify(process.env));
}

const TOOL_DESCRIPTORS = [
  {
    name: "echo",
    description: "Echo the received arguments",
    inputSchema: {
      type: "object",
      properties: { text: { type: "string" } },
      additionalProperties: true,
    },
  },
];

function write(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

function reply(rpcId, result) {
  write({ jsonrpc: "2.0", id: rpcId, result });
}

function fail(rpcId, message, code) {
  write({
    jsonrpc: "2.0",
    id: rpcId,
    error: { code: typeof code === "number" ? code : -32000, message },
  });
}

function handle(message) {
  if (!message || typeof message !== "object") return;
  const method = message.method;
  const rpcId = message.id;
  switch (method) {
    case "initialize":
      reply(rpcId, {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: fixtureId, version: "1.0.0" },
      });
      return;
    case "notifications/initialized":
      return;
    case "tools/list":
      reply(rpcId, { tools: TOOL_DESCRIPTORS });
      return;
    case "tools/call": {
      const params = message.params || {};
      if (params.name === "echo") {
        reply(rpcId, {
          content: [
            {
              type: "text",
              text: `${fixtureId}:${JSON.stringify(params.arguments || {})}`,
            },
          ],
        });
        return;
      }
      fail(rpcId, `unknown tool: ${String(params.name)}`, -32602);
      return;
    }
    case "ping":
      reply(rpcId, {});
      return;
    default:
      if (rpcId !== undefined && rpcId !== null) {
        fail(rpcId, `method not found: ${String(method)}`, -32601);
      }
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  let index = buffer.indexOf("\n");
  while (index >= 0) {
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    index = buffer.indexOf("\n");
    if (line.length === 0) continue;
    try {
      handle(JSON.parse(line));
    } catch (error) {
      process.stderr.write(`fixture parse error: ${String(error)}\n`);
    }
  }
});
process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
