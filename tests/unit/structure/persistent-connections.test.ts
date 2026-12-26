/**
 * @module harness/tests/unit/structure/persistent-connections
 * @summary Every client file that opens a live stream carries the
 * `PERSISTENT-CONNECTION` tag, so the connections that stay open can all be
 * found at once and none opens without saying why.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Client folders that may open a stream. */
function clientRoots(): string[] {
  const plugins = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => join(ROOT, "plugins", entry.name, "src", "ui"));
  return [join(ROOT, "src", "frontend", "src"), join(ROOT, "src", "ui"), ...plugins];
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
  /\b(readSseStream|readEventStream|subscribeSharedEvents)\s*\(|\.(startEventStream|openSessionStream|startApprovalStream|startRecoveryStream|startCatalogStream)\s*\(|fetch\([^\n]*NOTICE_STREAM_PATH|["'`][^"'`]*\/notices\/stream/;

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

/** The client files that open a WebSocket: the updates entry and the live channel, which is switched off. */
const UPDATES_SOCKET = "plugins/core/src/ui/connection/WebSocketDispatcher.ts";
const LIVE_SERVICE = "plugins/core/src/ui/services/live.service.ts";
const SOCKET_OPENERS = [UPDATES_SOCKET, LIVE_SERVICE];

/** The server folders that take an upgrade and import `ws`. */
const SOCKET_FOLDERS = ["src/backend/server/live/", "src/backend/server/updates/"];

/** Client files that still open an event stream. The list only gets shorter: a new live part extends `DcfHarnessLiveStream`. */
const OLD_CLIENT_STREAMS = [
  "plugins/browser/src/ui/helpers/event-stream.ts",
  "plugins/browser/src/ui/transport/feed.ts",
  "plugins/browser/src/ui/transport/install-feed.ts",
  "plugins/core/src/ui/services/notices.service.ts",
  "plugins/files/src/ui/transport/extras.client.ts",
  "plugins/files/src/ui/transport/workspace.client.ts",
  "plugins/git/src/ui/transport/git.client.ts",
  "plugins/git/src/ui/transport/shared-events.ts",
  "plugins/terminal/src/ui/transport/terminal-pty.client.ts",
  "src/frontend/src/app/services/harness-api.client.ts",
  "src/frontend/src/app/services/harness-recovery.service.ts",
  "src/frontend/src/app/transport/harness-agent-chat.transport.ts",
  "src/ui/harness/api/harness-api.service.ts",
  "src/ui/harness/studio/harness-agentic-sse.ts",
  "src/ui/harness/workspaces/workspace.service.ts",
];

/** Server files that still write an event stream. The list only gets shorter: a new live part extends `LiveStream`. */
const OLD_SERVER_STREAMS = [
  "harness-plugin-sdk/src/shared/sse.ts",
  "plugins/browser/src/backend/screencast/sse-sink.ts",
  "plugins/files/src/backend/http/FilesExtrasController.ts",
  "plugins/git/src/backend/http/GitController.ts",
  "plugins/terminal/src/backend/http/TerminalController.ts",
  "plugins/terminal/src/backend/services/TerminalLiveService.ts",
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
  "src/backend/core/llm/LlmService.ts",
];

/** Server folders that may offer a live stream. */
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

/** Whether a TypeScript source declares a class extending `DcfHarnessLiveStream`, by AST. */
function declaresLiveStream(source: string, fileName = "sample.ts"): boolean {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true);
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isClassDeclaration(node) && node.name) {
      const extendsBase = node.heritageClauses?.some(
        (clause) =>
          clause.token === ts.SyntaxKind.ExtendsKeyword &&
          clause.types.some((type) => type.expression.getText(file) === "DcfHarnessLiveStream")
      );
      if (extendsBase) {
        found = true;
        return;
      }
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

/** `name` of every class of a list of files that extends a base class. */
function streamNames(files: string[], base: string): string[] {
  const pattern = new RegExp(
    `\\bclass\\s+\\w+\\s+extends\\s+${base}\\b[\\s\\S]*?\\breadonly\\s+name(?:\\s*:\\s*string)?\\s*=\\s*["']([^"']+)["']`,
    "g"
  );
  return files.flatMap((file) => [...codeOf(file).matchAll(pattern)].map((match) => match[1])).sort();
}

/** Class names of a list of files that extend `LiveStream`. */
function liveStreamClasses(files: string[]): Set<string> {
  const names = new Set<string>();
  for (const file of files) {
    for (const match of codeOf(file).matchAll(/\bclass\s+(\w+)\s+extends\s+LiveStream\b/g)) {
      names.add(match[1]);
    }
  }
  return names;
}

/** First argument of every call to a pattern that ends at the opening parenthesis. */
function callArguments(code: string, pattern: RegExp): string[] {
  const args: string[] = [];
  for (const match of code.matchAll(pattern)) {
    let depth = 0;
    const start = (match.index ?? 0) + match[0].length;
    let end = start;
    for (; end < code.length; end++) {
      const char = code[end];
      if (char === "(") depth += 1;
      else if (char === ")") {
        if (depth === 0) break;
        depth -= 1;
      } else if (char === "," && depth === 0) break;
    }
    args.push(code.slice(start, end).trim());
  }
  return args;
}

/** `require` or import of the `ws` package, the default import included. */
const WS_IMPORT = /\bfrom\s+["']ws["']|\brequire\s*\(\s*["']ws["']\s*\)/;

/** Any spelling of a browser WebSocket or EventSource, aliased through a variable or a bracket too. */
const BROWSER_SOCKET_NAMES = /\bWebSocket\b|\bEventSource\b|["'`](?:WebSocket|EventSource)["'`]/;

describe("one live channel", () => {
  const client = clientRoots().flatMap(sourceFiles);
  const server = serverRoots().flatMap(sourceFiles);

  it("only the two socket files open a WebSocket, and nobody an EventSource", () => {
    expect(matching(client, /\bnew\s+(?:globalThis\.|window\.)?WebSocket\s*\(/)).toEqual(SOCKET_OPENERS);
    expect(matching(client, /\bnew\s+(?:globalThis\.|window\.)?EventSource\s*\(/)).toEqual([]);
  });

  it("only the two socket files name WebSocket or EventSource, also through an alias", () => {
    expect(matching(client, BROWSER_SOCKET_NAMES)).toEqual(SOCKET_OPENERS);
  });

  it("exempts only a class declaration extending DcfHarnessLiveStream, not a comment or a string", () => {
    expect(declaresLiveStream("// class X extends DcfHarnessLiveStream {}\nconst x = 1;")).toBe(false);
    expect(declaresLiveStream('const x = "class X extends DcfHarnessLiveStream {";')).toBe(false);
    expect(declaresLiveStream("export class X extends DcfHarnessLiveStream<P, D> { protected openSse() {} }")).toBe(true);
  });

  it("only the socket folders of the server import ws, a default import included", () => {
    const found = matching(server, WS_IMPORT);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((file) => !SOCKET_FOLDERS.some((folder) => file.startsWith(folder)))).toEqual([]);
    for (const sample of [
      'import WS from "ws";',
      "import { WebSocketServer } from 'ws';",
      'const WS = require("ws");',
    ]) {
      expect([sample, WS_IMPORT.test(sample)]).toEqual([sample, true]);
    }
  });

  it("hands only a class extending LiveStream to registerLive in a plugin", () => {
    const classes = liveStreamClasses(server);
    expect(classes.size).toBeGreaterThan(0);
    const plugins = server.filter((file) => relative(ROOT, file).startsWith("plugins/"));
    const calls = plugins.flatMap((file) =>
      callArguments(codeOf(file), /\.\s*registerLive!?\s*\(|\.\s*live\.register!?\s*\(/g).map((argument) => ({
        file: relative(ROOT, file),
        argument,
      }))
    );
    expect(calls.length).toBeGreaterThan(0);
    for (const { file, argument } of calls) {
      const made = /^new\s+(\w+)\s*\(/.exec(argument);
      expect(made, `${file}: registerLive(${argument.slice(0, 80)})`).not.toBeNull();
      expect(classes.has(made![1]), `${file}: ${made![1]} does not extend LiveStream`).toBe(true);
    }
  });

  it("no other client file opens an event stream, and a listed one still does", () => {
    const openers = client.filter(opensStream).map((file) => relative(ROOT, file));
    // A DcfHarnessLiveStream class opens its own event stream only inside `openSse`, the legacy
    // carrier while LIVE_TRANSPORT is "sse"; phase 5 removes it with the class.
    const legacy = openers.filter((file) => !declaresLiveStream(readFileSync(join(ROOT, file), "utf8"), file));
    expect(legacy.filter((file) => !SOCKET_OPENERS.includes(file)).sort()).toEqual([...OLD_CLIENT_STREAMS].sort());
  });

  it("only the socket folders of the server take an upgrade", () => {
    const found = matching(server, /\bWebSocketServer\b|\bWebSocketGateway\b|["'`]upgrade["'`]/);
    expect(found.length).toBeGreaterThan(0);
    expect(found.filter((file) => !SOCKET_FOLDERS.some((folder) => file.startsWith(folder)))).toEqual([]);
  });

  it("no other server file writes an event stream, and a listed one still does", () => {
    expect(matching(server, /@Sse\(|text\/event-stream/)).toEqual([...OLD_SERVER_STREAMS, ...NOT_OUR_STREAMS].sort());
  });

  it("each stream has its class on both sides", () => {
    const names = streamNames(server, "LiveStream");
    expect(names).toContain("notices");
    expect(new Set(names).size).toBe(names.length);
    expect(streamNames(client, "DcfHarnessLiveStream")).toEqual(names);
  });
});

describe("persistent client connections", () => {
  const files = clientRoots().flatMap(sourceFiles);
  const openers = files.filter((file) => opensStream(file));

  it("finds the client streams", () => {
    expect(openers.length).toBeGreaterThan(5);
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
