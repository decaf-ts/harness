/**
 * @module harness/tests/unit/structure/persistent-connections
 * @summary Every client file that opens a live stream carries the
 * `PERSISTENT-CONNECTION` tag, so the connections that stay open can all be
 * found at once and none opens without saying why. One file opens the WebSocket of the updates
 * entry, one server folder takes or forwards an upgrade, and a plugin gives its connection to the
 * constructor of its base only.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Client folders that may open a stream. */
function clientRoots(): string[] {
  const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(ROOT, "plugins", entry.name, "src", "ui"));
  return [join(ROOT, "src", "frontend", "src"), join(ROOT, "src", "ui", "agent"), ...plugins];
}

function sourceFiles(dir: string): string[] {
  let files: string[] = [];
  let entries: ReturnType<typeof readdirSync>;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (["node_modules", "dist", "stories", "testing"].includes(entry.name)) continue;
      files = files.concat(sourceFiles(full));
      continue;
    }
    if (!entry.name.endsWith(".ts")) continue;
    if (/\.(spec|test|stories)\.ts$/.test(entry.name)) continue;
    files.push(full);
  }
  return files;
}

/** Lines that open or subscribe to a long-lived client stream. */
const STREAM_OPENER =
  /\b(readSseStream|readEventStream)\s*\(|\.(startEventStream|openSessionStream|startApprovalStream|startRecoveryStream|startCatalogStream)\s*\(|fetch\([^\n]*NOTICE_STREAM_PATH|["'`][^"'`]*\/notices\/stream/;

/** Browser-native long-lived stream constructors. */
const DIRECT_STREAM_OPENER = /\bnew\s+(?:EventSource|WebSocket)\s*\(/;

/** Whether a line is real code that opens a stream (not a comment, an import or a helper definition). */
function isOpenerLine(line: string): boolean {
  const trimmed = line.trim();
  if (
    trimmed.startsWith("*") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("import ")
  ) {
    return false;
  }
  if (/\bfunction\s+\w+/.test(line)) return false;
  return STREAM_OPENER.test(line) || DIRECT_STREAM_OPENER.test(line);
}

/** Whether a raw `fetch` call reads an event stream (SSE headers or a body reader nearby). */
function isFetchStreamOpener(lines: string[], index: number): boolean {
  const line = lines[index];
  const trimmed = line.trim();
  if (
    trimmed.startsWith("*") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/*") ||
    trimmed.startsWith("import ") ||
    /\bfunction\s+\w+/.test(line)
  ) {
    return false;
  }
  if (!/\bfetch\s*\(/.test(line)) return false;
  const around = lines
    .slice(Math.max(0, index - 6), index + 16)
    .join("\n");
  return (
    /text\/event-stream/i.test(around) ||
    (/\bgetReader\s*\(/.test(around) && /\.body\b/.test(around))
  );
}

function isStreamOpenerAt(lines: string[], index: number): boolean {
  return isOpenerLine(lines[index]) || isFetchStreamOpener(lines, index);
}

function opensStream(file: string): boolean {
  const lines = readFileSync(file, "utf8").split("\n");
  return lines.some((_, index) => isStreamOpenerAt(lines, index));
}

/** The client file that opens a WebSocket: the updates entry. */
const UPDATES_SOCKET = "plugins/core/src/ui/connection/WebSocketDispatcher.ts";
const SOCKET_OPENERS = [UPDATES_SOCKET];

/** The server folder that imports `ws` and takes an upgrade. */
const SOCKET_IMPORT_FOLDERS = ["src/backend/server/updates/"];

/** The server folders that take or forward an upgrade. */
const SOCKET_FOLDERS = [
  "src/backend/server/updates/",
  // The remote entry forwards /api/updates upgrades from its own listener into the application's
  // existing door; it opens no WebSocket of its own, and it does not import ws.
  "src/backend/server/remote/",
  // The local page of the desktop app forwards /api/updates upgrades from its own loopback
  // listener into the same door; it opens no WebSocket of its own, and it does not import ws.
  "src/backend/server/local/",
];

/** What to do instead of opening a connection; every failure of a client list says it. */
const INSTEAD =
  "Open no connection: the screen calls `HARNESS_UPDATES.observe` and the server registers a source in " +
  "`harness-update-sources` (skill harness-plugin, references/updates.md).";

/**
 * Client files that still open an event stream. The list only gets shorter: what is new calls
 * `HARNESS_UPDATES.observe` in the screen, with a source in `harness-update-sources` of the server
 * (skill harness-plugin, references/updates.md).
 */
const OLD_CLIENT_STREAMS: string[] = [];

/**
 * Server files that still write an event stream. The list only gets shorter: what is new registers a
 * source in `harness-update-sources`, which the screen observes with `HARNESS_UPDATES.observe`
 * (skill harness-plugin, references/updates.md).
 */
const OLD_SERVER_STREAMS = [
  "src/backend/plugins/PluginHttpRegistry.ts",
  "src/backend/server/controllers/agentic.controller.ts",
  "src/backend/server/controllers/events.controller.ts",
  "src/backend/server/controllers/sessions.controller.ts",
  "src/backend/server/controllers/workflows.controller.ts",
  "src/backend/server/controllers/workspace.controller.ts",
];

/** Server files that name the media type and write no stream of ours. */
const NOT_OUR_STREAMS = [
  // Reads the stream of an AI provider.
  "src/backend/core/llm/ChatCompletionsClient.ts",
  // Keeps a passing event stream alive at the remote entry; it writes no stream of its own.
  "src/backend/server/remote/RemoteEntry.ts",
  // Names the media type to leave event streams uncompressed; it writes no stream of ours.
  "src/backend/server/remote/compression.ts",
  // Recognizes and watches an open event stream so the account sweep can close it; it writes no stream of ours.
  "src/backend/server/auth/account-gate.ts",
];

/** Server folders that may write an event stream. */
function serverRoots(): string[] {
  const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(ROOT, "plugins", entry.name, "src", "backend"));
  return [join(ROOT, "src", "backend"), join(ROOT, "src", "shared"), join(ROOT, "harness-plugin-sdk", "src"), ...plugins];
}

/** The text of a file without its comments. */
function codeOf(file: string): string {
  return readFileSync(file, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "");
}

/** Whether a source gives a class a `connection` of its own: a member, or an assignment to `this`. */
function writesConnection(source: string): boolean {
  const file = ts.createSourceFile("plugin.ts", source, ts.ScriptTarget.Latest, true);
  const named = (name: ts.Node) => (ts.isIdentifier(name) || ts.isStringLiteral(name)) && name.text === "connection";
  let found = false;
  const visit = (node: ts.Node): void => {
    if (
      (ts.isPropertyDeclaration(node) || ts.isGetAccessorDeclaration(node) || ts.isSetAccessorDeclaration(node)) &&
      named(node.name)
    ) {
      found = true;
    }
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(node.left) &&
      node.left.expression.kind === ts.SyntaxKind.ThisKeyword &&
      named(node.left.name)
    ) {
      found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Files of a list whose code matches, relative to the repository. */
function matching(files: string[], pattern: RegExp): string[] {
  return files.filter((file) => pattern.test(codeOf(file))).map((file) => relative(ROOT, file)).sort();
}

/** `require` or import of the `ws` package, the default import included. */
const WS_IMPORT = /\bfrom\s+["']ws["']|\brequire\s*\(\s*["']ws["']\s*\)/;

/** Any spelling of a browser WebSocket or EventSource, aliased through a variable or a bracket too. */
const BROWSER_SOCKET_NAMES = /\bWebSocket\b|\bEventSource\b|["'`](?:WebSocket|EventSource)["'`]/;

/** The adapter of one connection: whoever names it can open one. */
const ADAPTER_NAME = /\bConnectionAdapter\b/;

describe("one live channel", () => {
  const client = clientRoots().flatMap(sourceFiles);
  const server = serverRoots().flatMap(sourceFiles);

  it("only one file opens a WebSocket, and nobody an EventSource", () => {
    expect(matching(client, /\bnew\s+(?:globalThis\.|window\.)?WebSocket\s*\(/), INSTEAD).toEqual(SOCKET_OPENERS);
    expect(matching(client, /\bnew\s+(?:globalThis\.|window\.)?EventSource\s*\(/), INSTEAD).toEqual([]);
  });

  it("only the updates dispatcher names WebSocket or EventSource, also through an alias", () => {
    expect(matching(client, BROWSER_SOCKET_NAMES), INSTEAD).toEqual(SOCKET_OPENERS);
  });

  it("only the core connection names its adapter, so no plugin opens one", () => {
    const core = "plugins/core/src/ui/connection/";
    expect(matching(client, ADAPTER_NAME), INSTEAD).toEqual(
      ["ConnectionAdapter.ts", "WebSocketDispatcher.ts", "connection.service.ts"].map((file) => core + file)
    );
    for (const sample of ['new ConnectionAdapter("sse", {})', 'import { ConnectionAdapter as Own } from "x";']) {
      expect([sample, ADAPTER_NAME.test(sample)]).toEqual([sample, true]);
    }
  });

  it("only the updates folder of the server imports ws, a default import included", () => {
    const found = matching(server, WS_IMPORT);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((file) => !SOCKET_IMPORT_FOLDERS.some((folder) => file.startsWith(folder)))).toEqual([]);
    for (const sample of [
      'import WS from "ws";',
      "import { WebSocketServer } from 'ws';",
      'const WS = require("ws");',
    ]) {
      expect([sample, WS_IMPORT.test(sample)]).toEqual([sample, true]);
    }
  });

  it("no other client file opens an event stream, and a listed one still does", () => {
    const openers = client.filter(opensStream).map((file) => relative(ROOT, file));
    expect(openers.filter((file) => !SOCKET_OPENERS.includes(file)).sort(), INSTEAD).toEqual([...OLD_CLIENT_STREAMS].sort());
  });

  it("no client file names the old session readers", () => {
    const old = /\b(startEventStream|openSessionStream|startApprovalStream|ReconnectingSseStream)\b/;
    expect(matching(client, old), INSTEAD).toEqual([]);
  });

  it("only the updates folder takes an upgrade, and only the remote entry forwards one", () => {
    const sockets = matching(server, /\bWebSocketServer\b|\bWebSocketGateway\b/);
    expect(sockets.length).toBeGreaterThan(0);
    expect(sockets.filter((file) => !file.startsWith("src/backend/server/updates/"))).toEqual([]);
    const upgrades = matching(server, /["'`]upgrade["'`]/);
    expect(upgrades.filter((file) => !SOCKET_FOLDERS.some((folder) => file.startsWith(folder)))).toEqual([]);
  });

  it("no other server file writes an event stream, and a listed one still does", () => {
    expect(matching(server, /@Sse\(|text\/event-stream/)).toEqual([...OLD_SERVER_STREAMS, ...NOT_OUR_STREAMS].sort());
  });

  it("writes its connection only in the constructor", () => {
    const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(ROOT, "plugins", entry.name, "src", "ui", "plugin.ts"))
      .filter((file) => existsSync(file));
    expect(plugins.length).toBeGreaterThan(10);
    const offenders = plugins
      .filter((file) => writesConnection(readFileSync(file, "utf8")))
      .map((file) => relative(ROOT, file));
    expect(
      offenders,
      "Give the connection to the constructor, `super({ connection: { type, own } })`, or write nothing to share " +
        "(skill harness-plugin, references/updates.md)."
    ).toEqual([]);
    for (const sample of [
      'class P { readonly connection = "websocket"; }',
      'class P { get connection() { return "sse"; } }',
      "class P { constructor() { super(); this.connection = { own: true }; } }",
    ]) {
      expect([sample, writesConnection(sample)]).toEqual([sample, true]);
    }
    expect(writesConnection("class P { constructor() { super({ connection: { own: true } }); } }")).toBe(false);
  });

});

describe("persistent client connections", () => {
  const files = clientRoots().flatMap(sourceFiles);
  const openers = files.filter((file) => opensStream(file));

  it("finds the client streams", () => {
    expect(openers.length).toBeGreaterThan(0);
  });

  it("tags every client file that opens a stream with PERSISTENT-CONNECTION", () => {
    const missing = openers
      .filter((file) => !readFileSync(file, "utf8").includes("PERSISTENT-CONNECTION"))
      .map((file) => relative(ROOT, file))
      .sort();
    expect(missing).toEqual([]);
  });

  it("tags each opener with its reason", () => {
    const untagged = openers.flatMap((file) => {
      const lines = readFileSync(file, "utf8").split("\n");
      return lines
        .map((line, index) => ({ line, index }))
        .filter(({ index }) => isStreamOpenerAt(lines, index))
        .filter(({ index }) => {
          // A tag within the 14 lines above the opener (a method may have doc lines in between).
          const window = lines.slice(Math.max(0, index - 14), index + 1).join("\n");
          return !window.includes("PERSISTENT-CONNECTION");
        })
        .map(({ index }) => `${relative(ROOT, file)}:${index + 1}`);
    });
    expect(untagged).toEqual([]);
  });

  it("finds raw fetch streams, EventSource and WebSocket openers", () => {
    const lines = [
      'const response = await fetch(url, { headers: { Accept: "text/event-stream" }, signal });',
      'const note = "EventSource and WebSocket are not opened here";',
      'const es = new EventSource(url);',
      'const ws = new WebSocket(url);',
    ];
    expect(isStreamOpenerAt(lines, 0)).toBe(true);
    expect(isStreamOpenerAt(lines, 1)).toBe(false);
    expect(isStreamOpenerAt(lines, 2)).toBe(true);
    expect(isStreamOpenerAt(lines, 3)).toBe(true);
  });

  it("never opens the removed catalog stream", () => {
    const offenders = files.filter((file) => {
      const text = readFileSync(file, "utf8");
      return /startCatalogStream\s*\(|\/catalog\/stream/.test(text);
    }).map((file) => relative(ROOT, file));
    expect(offenders).toEqual([]);
  });
});
