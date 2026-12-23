import { basename, isAbsolute, relative, sep } from "node:path";
import type { CliToolCall } from "../CliDriver";

/**
 * The tools that only read. Every other tool asks, one of an MCP server and one that does not exist
 * yet included. Checked against `BUILTIN_TOOL_NAMES` of the Agent SDK 0.3.
 */
export const READ_TOOLS: ReadonlySet<string> = new Set([
  "Read",
  "Glob",
  "Grep",
  "TodoWrite",
  "WebFetch",
  "WebSearch",
]);

/** The tools that write one file, with the key of their input that names it. */
const WRITE_TOOLS: ReadonlyMap<string, string> = new Map([
  ["Write", "file_path"],
  ["Edit", "file_path"],
  ["MultiEdit", "file_path"],
  ["NotebookEdit", "notebook_path"],
]);

/** The tools that run a command of the shell. */
const COMMAND_TOOLS: ReadonlySet<string> = new Set(["Bash", "PowerShell", "Monitor"]);

/** Names of a workspace that configure what `claude` may run: hooks, rules and servers. */
const CONFIGURATION_NAMES = [".claude", ".mcp.json"] as const;

/**
 * @description A tool of `claude` as the gate judges it
 * @param {string} name - name of the tool.
 * @param {unknown} input - its input.
 * @param {string} id - id of the call.
 * @param {AbortSignal} [signal] - aborts when nobody waits for the decision.
 * @return {CliToolCall} the call, with what the tool does.
 * @function claudeToolCall
 * @category Providers
 */
export function claudeToolCall(
  name: string,
  input: unknown,
  id: string,
  signal?: AbortSignal
): CliToolCall {
  const values = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const call: CliToolCall = { id, name, input: values, ...(signal ? { signal } : {}) };
  const key = WRITE_TOOLS.get(name);
  if (key) {
    const path = values[key];
    return {
      ...call,
      access: "write",
      guarded: CONFIGURATION_NAMES,
      ...(typeof path === "string" ? { path } : {}),
    };
  }
  if (READ_TOOLS.has(name)) return { ...call, access: "read" };
  return COMMAND_TOOLS.has(name) ? { ...call, access: "command" } : call;
}

/** Tools whose line may show a path. */
const PATH_TOOLS: ReadonlySet<string> = new Set([...WRITE_TOOLS.keys(), "Read", "Glob", "Grep"]);
const MAX_NAME = 64;
const MAX_LINE = 160;
const MAX_LINES = 20;
const MAX_CHARS = 3200;

/** Without control characters, so that one fragment is one line. */
function clean(text: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes
  return text.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/ {2,}/g, " ").trim();
}

/** A path or the name of a host, never a command, a content, a pattern or a query. */
function target(name: string, input: Record<string, unknown>, cwd: string): string | undefined {
  if (name === "WebFetch") {
    try {
      return clean(new URL(String(input["url"])).hostname) || undefined;
    } catch {
      return undefined;
    }
  }
  if (!PATH_TOOLS.has(name)) return undefined;
  const raw = [input["file_path"], input["notebook_path"], input["path"]].find(
    (value): value is string => typeof value === "string" && !!value.trim()
  );
  if (!raw) return undefined;
  const path = raw.trim();
  if (isAbsolute(path)) {
    const inside = relative(cwd, path);
    if (inside && inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) {
      return clean(inside);
    }
  }
  return clean(basename(path)) || undefined;
}

/**
 * @description The lines that show in the chat which tools the program ran
 * @summary The tools run inside the program, so the chat never gets a tool call: it would run it
 * again. It gets one line of reasoning for each, with the name and at most a path or a host, up to
 * 20 lines in an answer.
 * @param {string} cwd - folder of the workspace, to shorten a path inside it.
 * @return {Function} gives the line of a tool use block, `undefined` when there is none to show.
 * @function toolSummaries
 * @category Providers
 */
export function toolSummaries(
  cwd: string
): (block: { id?: unknown; name?: unknown; input?: unknown }) => string | undefined {
  const seen = new Set<unknown>();
  let lines = 0;
  let chars = 0;
  let full = false;
  return (block) => {
    if (seen.has(block.id) || full) return undefined;
    seen.add(block.id);
    const name = clean(typeof block.name === "string" ? block.name : "").slice(0, MAX_NAME);
    if (!name) return undefined;
    const input = (block.input && typeof block.input === "object" ? block.input : {}) as Record<
      string,
      unknown
    >;
    const what = target(name, input, cwd);
    let line = `[tool] ${name}${what ? ` ${what}` : ""}`;
    if (line.length > MAX_LINE) line = `${line.slice(0, MAX_LINE - 1)}…`;
    if (lines >= MAX_LINES || chars + line.length > MAX_CHARS) {
      full = true;
      return "[tool] … (more tool calls omitted)\n";
    }
    lines += 1;
    chars += line.length;
    return `${line}\n`;
  };
}
