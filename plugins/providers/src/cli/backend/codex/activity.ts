import { basename, isAbsolute, relative, sep } from "node:path";

/** Longest line of an activity summary; the same limit as the tool lines of a CLI. */
const MAX_LINE = 160;
/** Most lines one answer shows; the same limit as the tool lines of a CLI. */
const MAX_LINES = 20;
/** Most characters one answer shows; the same limit as the tool lines of a CLI. */
const MAX_CHARS = 3200;
/** The line that marks the rest of the activity as omitted. */
const OMITTED = "[tool] … (more tool calls omitted)\n";

/** The per-answer caps of the activity lines. */
export interface CodexActivityState {
  lines: number;
  chars: number;
  suppressed: boolean;
}

/**
 * @description A fresh activity accumulator for one answer
 * @return {CodexActivityState} no line shown yet.
 * @function createCodexActivityState
 * @category Providers
 */
export function createCodexActivityState(): CodexActivityState {
  return { lines: 0, chars: 0, suppressed: false };
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

/** Without control characters, so that one fragment is one line. */
function clean(value: string): string {
  // eslint-disable-next-line no-control-regex -- control characters are what it removes
  return value.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/ {2,}/g, " ").trim();
}

/** A path as the line shows it: relative inside the workspace, its name otherwise. */
function shownPath(path: string, cwd: string): string {
  const target = path.trim();
  if (isAbsolute(target)) {
    const inside = relative(cwd, target);
    if (inside && inside !== ".." && !inside.startsWith(`..${sep}`) && !isAbsolute(inside)) {
      return clean(inside);
    }
  }
  return clean(basename(target));
}

/** One bounded line, under the caps of one answer. */
function boundedLine(raw: string, state: CodexActivityState): string | undefined {
  if (state.suppressed) return undefined;
  let line = raw;
  if (line.length > MAX_LINE) line = `${line.slice(0, MAX_LINE - 1)}…`;
  if (state.lines >= MAX_LINES || state.chars + line.length > MAX_CHARS) {
    state.suppressed = true;
    return OMITTED;
  }
  state.lines += 1;
  state.chars += line.length;
  return `${line}\n`;
}

/**
 * @description The activity lines of one `item/started` item
 * @summary One reasoning line per action that starts: `[tool] shell` for a command (never its
 * text), `[tool] edit <path>` per file of a change (moves show their target path), `[tool]
 * <server>.<tool>` for an MCP call, `[tool] web search`, and `[task] <tool>` for a collab agent
 * call. Unknown items give no line. Every line is bounded to 160 characters and the answer shows
 * at most 20 lines and 3200 characters, with one omission line after the caps.
 * @param {Record<string, unknown>} item - the item of the notification.
 * @param {string} cwd - folder of the workspace, to shorten a path inside it.
 * @param {CodexActivityState} state - the caps of the answer.
 * @return {string[]} the reasoning lines, each ending in a newline.
 * @function itemActivityLines
 * @category Providers
 */
export function itemActivityLines(
  item: Record<string, unknown>,
  cwd: string,
  state: CodexActivityState
): string[] {
  const lines: string[] = [];
  const emit = (raw: string): void => {
    const line = boundedLine(raw, state);
    if (line) lines.push(line);
  };
  switch (item["type"]) {
    case "commandExecution":
      emit("[tool] shell");
      break;
    case "fileChange": {
      const changes = Array.isArray(item["changes"]) ? item["changes"] : [];
      for (const raw of changes) {
        const change = record(raw);
        const path = text(change["path"]);
        if (path) emit(`[tool] edit ${shownPath(path, cwd)}`);
        const kind = record(change["kind"]);
        const move = kind["type"] === "update" ? text(kind["move_path"]) : undefined;
        if (move) emit(`[tool] edit ${shownPath(move, cwd)}`);
      }
      break;
    }
    case "mcpToolCall": {
      const server = clean(text(item["server"]) ?? "");
      const tool = clean(text(item["tool"]) ?? "");
      if (server && tool) emit(`[tool] ${server}.${tool}`);
      break;
    }
    case "webSearch":
      emit("[tool] web search");
      break;
    case "collabAgentToolCall": {
      const tool = clean(text(item["tool"]) ?? "");
      if (tool) emit(`[task] ${tool}`);
      break;
    }
    default:
      break;
  }
  return lines;
}

/**
 * @description The activity lines of one `turn/plan/updated` notification
 * @summary One `[plan] <status>: <step>` line per step, under the same caps as the tool lines.
 * @param {Record<string, unknown>} params - the params of the notification.
 * @param {CodexActivityState} state - the caps of the answer.
 * @return {string[]} the reasoning lines, each ending in a newline.
 * @function planActivityLines
 * @category Providers
 */
export function planActivityLines(
  params: Record<string, unknown>,
  state: CodexActivityState
): string[] {
  const lines: string[] = [];
  const plan = Array.isArray(params["plan"]) ? params["plan"] : [];
  for (const raw of plan) {
    const step = record(raw);
    const status = text(step["status"]);
    const label = clean(text(step["step"]) ?? "");
    if (!status || !label) continue;
    const line = boundedLine(`[plan] ${status}: ${label}`, state);
    if (line) lines.push(line);
  }
  return lines;
}
