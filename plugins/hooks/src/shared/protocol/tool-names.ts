/**
 * @module harness-hooks/shared/protocol/tool-names
 * @description Door 11: the harness-to-Claude tool-name table and the derived
 * `tool_input` fields.
 * @summary A matcher is tested against the harness tool name and its Claude
 * name. `tool_name` is the Claude name when one exists. `tool_input` keeps the
 * call arguments and gains `command` (for shell-family tools) or `file_path`
 * (for file tools). `apply_patch` runs the matching hooks once per touched
 * file.
 */
import type { HookDialect } from "../contracts.js";
import { evaluateMatcherForNames, type MatcherEvaluation } from "./matcher.js";

/** Harness tool name to Claude Code tool name (door 11). */
export const HARNESS_TO_CLAUDE_TOOL_NAMES: Readonly<Record<string, string>> = {
  shell: "Bash",
  bash_persistent: "Bash",
  job_create: "Bash",
  fs_write: "Write",
  fs_edit: "Edit",
  str_replace: "Edit",
  apply_patch: "Edit",
  fs_read: "Read",
  glob: "Glob",
  grep: "Grep",
  web_fetch: "WebFetch",
  web_search: "WebSearch",
};

const SAFE_SHELL_WORD = /^[A-Za-z0-9_@%+=:,./-]+$/;

function quoteArg(value: string): string {
  if (value.length > 0 && SAFE_SHELL_WORD.test(value)) return value;
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * @description Join an argv array into one Claude-style command string
 * @summary An argument containing any character outside
 * `A-Za-z0-9_@%+=:,./-` is single-quoted (with embedded quotes escaped).
 * @param {ReadonlyArray<string>} argv - process arguments.
 * @return {string} the space-joined command string.
 * @function shellJoinArgv
 * @category Hooks
 */
export function shellJoinArgv(argv: ReadonlyArray<string>): string {
  return argv.map((arg) => quoteArg(String(arg))).join(" ");
}

function normalizeRelative(input: string): string {
  const segments: string[] = [];
  for (const segment of input.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment === "..") {
      segments.pop();
      continue;
    }
    segments.push(segment);
  }
  return segments.join("/");
}

function absolutePath(workspaceRoot: string, raw: string): string {
  if (raw.startsWith("/") || /^[A-Za-z]:[\\/]/.test(raw)) return raw;
  const root = String(workspaceRoot ?? "").replace(/\/+$/u, "");
  return `${root}/${normalizeRelative(raw)}`;
}

function normalizePatchPath(raw: string): string {
  let value = raw;
  const tab = value.indexOf("\t");
  if (tab >= 0) value = value.slice(0, tab);
  value = value.trim();
  if (value === "/dev/null") return value;
  if (value.startsWith("a/") || value.startsWith("b/")) {
    value = value.slice(2);
  }
  return value;
}

/**
 * @description Extract the file paths an `apply_patch` text touches
 * @summary Lightweight line scan for the Codex-style structured headers and
 * unified `---`/`+++` pairs (same rules as `describePatchTargets`).
 * @param {string} input - the patch text.
 * @return {string[]} unique touched paths, excluding `/dev/null`.
 * @function patchTargetPaths
 * @category Hooks
 */
export function patchTargetPaths(input: string): string[] {
  const paths: string[] = [];
  const seen = new Set<string>();
  const push = (path: string): void => {
    const value = normalizePatchPath(path);
    if (!value || value === "/dev/null" || seen.has(value)) return;
    seen.add(value);
    paths.push(value);
  };
  const lines = String(input ?? "")
    .replace(/\r\n/gu, "\n")
    .replace(/\r/gu, "\n")
    .split("\n");
  const ADD = "*** Add File: ";
  const DELETE = "*** Delete File: ";
  const UPDATE = "*** Update File: ";
  const MOVE = "*** Move to: ";
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] as string;
    const trimmed = line.replace(/\s+$/u, "");
    if (trimmed.startsWith(ADD)) push(trimmed.slice(ADD.length));
    else if (trimmed.startsWith(DELETE)) push(trimmed.slice(DELETE.length));
    else if (trimmed.startsWith(UPDATE)) push(trimmed.slice(UPDATE.length));
    else if (trimmed.startsWith(MOVE)) push(trimmed.slice(MOVE.length));
    else if (
      line.startsWith("--- ") &&
      (lines[index + 1] ?? "").startsWith("+++ ")
    ) {
      const oldPath = normalizePatchPath(line.slice(4));
      const newPath = normalizePatchPath(
        (lines[index + 1] as string).slice(4)
      );
      if (oldPath !== "/dev/null") push(oldPath);
      if (newPath !== "/dev/null") push(newPath);
      index += 1;
    }
  }
  return paths;
}

/**
 * @description One hook target derived from a harness tool call
 * @interface HookToolTarget
 * @category Hooks
 */
export interface HookToolTarget {
  /** The harness tool name. */
  readonly harnessName: string;
  /** The Claude tool name reported as `tool_name`. */
  readonly claudeName: string;
  /** Hidden aliases that also identify the tool in hook matchers. */
  readonly aliases?: readonly string[];
  /** Arguments with `command` or `file_path` derived. */
  readonly toolInput: Record<string, unknown>;
}

/**
 * @description Resolve the Claude tool name of a harness tool call
 * @summary `pty` only maps to `Bash` for a `write` action; every other tool
 * maps through {@link HARNESS_TO_CLAUDE_TOOL_NAMES}, falling back to its own
 * name.
 * @param {string} harnessName - harness tool name.
 * @param {Record<string, unknown>} [args] - call arguments.
 * @return {string} the Claude tool name.
 * @function claudeToolName
 * @category Hooks
 */
export function claudeToolName(
  harnessName: string,
  args: Record<string, unknown> = {}
): string {
  if (harnessName === "pty") {
    return args["action"] === "write" ? "Bash" : "pty";
  }
  return HARNESS_TO_CLAUDE_TOOL_NAMES[harnessName] ?? harnessName;
}

function argvCommand(args: Record<string, unknown>): string | undefined {
  const argv = args["argv"];
  if (!Array.isArray(argv)) return undefined;
  return shellJoinArgv(argv.filter((item): item is string => typeof item === "string"));
}

function stringArg(args: Record<string, unknown>, key: string): string | undefined {
  const value = args[key];
  return typeof value === "string" ? value : undefined;
}

/**
 * @description Resolve the hook targets of one harness tool call
 * @summary Builds the `tool_name`/`tool_input` pairs hooks receive. Shell-family
 * tools gain `command`; file tools gain an absolute `file_path`; `apply_patch`
 * yields one target per touched file. Arguments are never written into a shell
 * command string - they only travel as stdin JSON.
 * @param {string} harnessName - harness tool name.
 * @param {Record<string, unknown>} [args] - call arguments.
 * @param {string} workspaceRoot - absolute workspace root for relative paths.
 * @param {readonly string[]} [aliases] - hidden names that also match the tool.
 * @return {HookToolTarget[]} one target per hook run.
 * @function resolveHookToolTargets
 * @category Hooks
 */
export function resolveHookToolTargets(
  harnessName: string,
  args: Record<string, unknown> = {},
  workspaceRoot = "",
  aliases: readonly string[] = []
): HookToolTarget[] {
  const claudeName = claudeToolName(harnessName, args);
  const uniqueAliases = [
    ...new Set(
      aliases.filter(
        (alias): alias is string =>
          typeof alias === "string" &&
          alias.length > 0 &&
          alias !== harnessName
      )
    ),
  ];
  const withAliases = (target: HookToolTarget): HookToolTarget =>
    uniqueAliases.length > 0 ? { ...target, aliases: uniqueAliases } : target;
  if (harnessName === "apply_patch") {
    const input = stringArg(args, "input") ?? "";
    const paths = patchTargetPaths(input);
    if (paths.length === 0) {
      return [
        withAliases({
          harnessName,
          claudeName,
          toolInput: { ...args },
        }),
      ];
    }
    return paths.map((path) => {
      const filePath = absolutePath(workspaceRoot, path);
      return withAliases({
        harnessName,
        claudeName,
        toolInput: { ...args, file_path: filePath },
      });
    });
  }
  const toolInput: Record<string, unknown> = { ...args };
  if (
    harnessName === "shell" ||
    harnessName === "job_create"
  ) {
    const command = argvCommand(args);
    if (command !== undefined) toolInput["command"] = command;
  } else if (harnessName === "bash_persistent") {
    const command = stringArg(args, "command");
    if (command !== undefined) toolInput["command"] = command;
  } else if (harnessName === "pty" && args["action"] === "write") {
    toolInput["command"] = stringArg(args, "data") ?? "";
  }
  if (
    harnessName === "fs_write" ||
    harnessName === "fs_edit" ||
    harnessName === "fs_read" ||
    harnessName === "str_replace" ||
    harnessName === "glob" ||
    harnessName === "grep"
  ) {
    const path = stringArg(args, "path");
    if (path !== undefined && path.length > 0) {
      toolInput["file_path"] = absolutePath(workspaceRoot, path);
    }
  }
  return [withAliases({ harnessName, claudeName, toolInput })];
}

/**
 * @description Evaluate a matcher against one hook target
 * @summary Tests the matcher against both the harness tool name and the Claude
 * tool name (door 11).
 * @param {string | undefined} matcher - configured matcher pattern.
 * @param {HookToolTarget} target - resolved tool target.
 * @param {HookDialect} dialect - matcher dialect.
 * @return {MatcherEvaluation} the match result and optional warning.
 * @function evaluateTargetMatcher
 * @category Hooks
 */
/**
 * @description Names a hook matcher may test for one target
 * @summary The harness name, the Claude name when different, and every
 * hidden alias of the tool, each once.
 * @param {HookToolTarget} target - resolved hook target.
 * @return {string[]} candidate names for matcher evaluation.
 * @function hookTargetNames
 * @category Hooks
 */
export function hookTargetNames(target: HookToolTarget): string[] {
  const names = [target.harnessName];
  if (target.claudeName !== target.harnessName) names.push(target.claudeName);
  for (const alias of target.aliases ?? []) {
    if (!names.includes(alias)) names.push(alias);
  }
  return names;
}

export function evaluateTargetMatcher(
  matcher: string | undefined,
  target: HookToolTarget,
  dialect: HookDialect
): MatcherEvaluation {
  return evaluateMatcherForNames(matcher, hookTargetNames(target), dialect);
}
