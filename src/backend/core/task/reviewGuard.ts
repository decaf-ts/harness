import { SPILL_TOOL_NAME } from "../tools/builtin/spill.tool";

/**
 * @description The refusal a review gets for anything it may not run
 * @const REVIEW_DENIED_TEXT
 * @category Tasks
 */
export const REVIEW_DENIED_TEXT =
  "A review only reads. Allowed: the reading tools and git diff, show, log, status and blame. The change is already in the request.";

const READ_TOOLS: ReadonlySet<string> = new Set([
  "fs_read",
  "fs_list",
  "fs_meta",
  "glob",
  "grep",
  "lsp",
  "skill",
  "todo_read",
  SPILL_TOOL_NAME,
]);

const GIT_READ: ReadonlySet<string> = new Set([
  "diff",
  "show",
  "log",
  "status",
  "blame",
]);

const READ_PROGRAMS: ReadonlySet<string> = new Set(["ls", "cat", "rg"]);

const FORBIDDEN_CHARS = /[;&|<>`]|\$\(|\r|\n/;

const FORBIDDEN_LONG = [
  "--output",
  "--ext-diff",
  "--textconv",
  "--no-index",
  "--exec-path",
  "--pre",
  "--hostname-bin",
  "--search-zip",
];

const FORBIDDEN_SHORT = new Set(["-o", "-c", "-C", "-z"]);

function optionForbidden(token: string): boolean {
  if (token === "--" || !token.startsWith("-")) return false;
  const option = token.includes("=") ? token.slice(0, token.indexOf("=")) : token;
  if (option.startsWith("--")) {
    return FORBIDDEN_LONG.some((forbidden) => forbidden.startsWith(option));
  }
  return FORBIDDEN_SHORT.has(option.slice(0, 2));
}

function shellVerdict(args: Record<string, unknown>): "allow" | { deny: string } {
  const deny = { deny: REVIEW_DENIED_TEXT };
  if (args.sandbox_permissions !== undefined) return deny;
  const argv = args.argv;
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    !argv.every((item) => typeof item === "string")
  ) {
    return deny;
  }
  const words = argv as string[];
  const joined = words.join(" ");
  if (FORBIDDEN_CHARS.test(joined)) return deny;
  if (words.some((word) => optionForbidden(word))) return deny;
  const program = words[0];
  if (program.includes("/") || program.includes("\\")) return deny;
  if (program === "git") {
    return words.length > 1 && GIT_READ.has(words[1]) ? "allow" : deny;
  }
  if (READ_PROGRAMS.has(program)) return "allow";
  return deny;
}

/**
 * @description What a review may do with one tool call
 * @summary A review allows the tools that read (`fs_read`, `fs_list`,
 * `fs_meta`, `glob`, `grep`, `lsp`, `skill`, `todo_read` and the spill tool) and
 * `shell` only when it asks for no wider mode, has no shell metacharacter, no
 * line break, begins with the bare name of a reading program (`git diff`,
 * `git show`, `git log`, `git status`, `git blame`, `ls`, `cat` or `rg`) and
 * carries none of the arguments that write, run a program or search by a
 * pattern of a file. Everything else is denied with
 * {@link REVIEW_DENIED_TEXT}.
 * @param {string} toolName - the canonical tool name.
 * @param {unknown} args - the arguments of the call.
 * @returns {"allow" | { deny: string }} the verdict.
 * @function reviewVerdict
 * @category Tasks
 */
export function reviewVerdict(
  toolName: string,
  args: unknown
): "allow" | { deny: string } {
  if (READ_TOOLS.has(toolName)) return "allow";
  const record =
    args && typeof args === "object" && !Array.isArray(args)
      ? (args as Record<string, unknown>)
      : {};
  if (toolName === "shell") return shellVerdict(record);
  return { deny: REVIEW_DENIED_TEXT };
}
