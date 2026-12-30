#!/usr/bin/env node
"use strict";

/**
 * Minimal `Content-Length`-framed LSP stdio fixture for the harness tool
 * pipeline test. The spawned process runs with cwd set to the workspace root, so
 * definition/reference URIs point at `<workspace>/subject.ts`.
 */
const { appendFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { pathToFileURL } = require("node:url");

const pidFile = process.env.LSP_FIXTURE_PID_FILE;
const exitFile = process.env.LSP_FIXTURE_EXIT_FILE;
const envFile = process.env.LSP_FIXTURE_ENV_FILE;

if (pidFile) {
  require("node:fs").writeFileSync(pidFile, String(process.pid));
}
if (envFile) {
  require("node:fs").writeFileSync(envFile, JSON.stringify(process.env));
}

function record(file, value) {
  if (file) appendFileSync(file, value);
}

function location(line, character, endCharacter) {
  return {
    uri: pathToFileURL(resolve("subject.ts")).href,
    range: {
      start: { line, character },
      end: { line, character: endCharacter },
    },
  };
}

function frame(message) {
  const body = Buffer.from(
    JSON.stringify({ jsonrpc: "2.0", ...message }),
    "utf8"
  );
  return Buffer.concat([
    Buffer.from(`Content-Length: ${body.length}\r\n\r\n`, "ascii"),
    body,
  ]);
}

function send(message) {
  process.stdout.write(frame(message));
}

process.on("SIGTERM", () => {
  record(exitFile, "SIGTERM\n");
  process.exit(0);
});

function handle(message) {
  const { id, method } = message || {};
  switch (method) {
    case "initialize":
      send({
        id,
        result: {
          capabilities: {
            positionEncoding: "utf-16",
            textDocumentSync: 1,
            definitionProvider: true,
            referencesProvider: true,
            hoverProvider: true,
          },
        },
      });
      return;
    case "initialized":
    case "textDocument/didOpen":
    case "textDocument/didClose":
      return;
    case "textDocument/definition":
      send({ id, result: [location(2, 4, 11)] });
      return;
    case "textDocument/references":
      send({ id, result: [location(2, 4, 11), location(5, 8, 15)] });
      return;
    case "textDocument/hover":
      send({
        id,
        result: {
          contents: { kind: "markdown", value: "```ts\nconst subject = 42\n```" },
        },
      });
      return;
    case "shutdown":
      send({ id, result: null });
      return;
    case "exit":
      record(exitFile, "EXIT\n");
      process.exit(0);
      return;
    default:
      if (id !== undefined && id !== null) send({ id, result: null });
  }
}

let buffer = Buffer.alloc(0);
process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);
  for (;;) {
    const separator = buffer.indexOf("\r\n\r\n");
    if (separator < 0) break;
    const header = buffer.toString("ascii", 0, separator);
    const match = /content-length:\s*(\d+)/i.exec(header);
    if (!match) {
      buffer = buffer.subarray(separator + 4);
      continue;
    }
    const length = Number(match[1]);
    const bodyStart = separator + 4;
    if (buffer.length < bodyStart + length) break;
    const body = buffer.toString("utf8", bodyStart, bodyStart + length);
    buffer = buffer.subarray(bodyStart + length);
    try {
      handle(JSON.parse(body));
    } catch (error) {
      process.stderr.write(`fixture parse error: ${String(error)}\n`);
    }
  }
});
process.stdin.on("end", () => process.exit(0));
process.stdin.on("error", () => process.exit(0));
