/**
 * @module harness/tests/unit/structure/persistent-connections
 * @summary Every client file that opens a live stream carries the
 * `PERSISTENT-CONNECTION` tag, so the connections that stay open can all be
 * found at once and none opens without saying why.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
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
