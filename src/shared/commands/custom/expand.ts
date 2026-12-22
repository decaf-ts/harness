/**
 * @description Prompt expansion of `/name args`
 * @summary Pure string rules; nothing in a command body is ever executed. Shell
 * blocks become a note asking the model to run the command itself, before
 * argument substitution.
 */

/** What one expansion needs. */
export interface ExpandInput {
  readonly name: string;
  readonly scope: string;
  readonly origin: string;
  readonly body: string;
  /** The `skills` frontmatter value. */
  readonly skills?: string;
  /** Raw argument tail. */
  readonly args: string;
}

const INLINE_SHELL = /(^|[ \t])!`([^`\n]*)`/g;
const FENCED_SHELL = /^[ \t]*```![ \t]*\r?\n([\s\S]*?)\r?\n```/gm;
const USES_PLACEHOLDER = /\$(?:ARGUMENTS|\d+)/;

function shellNote(command: string): string {
  return [
    "",
    "The command body includes a shell command. Run the following exact command with your shell tool, then continue with the instruction.",
    "",
    "```bash",
    command,
    "```",
    "",
  ].join("\n");
}

/**
 * @description Rewrite every shell block into a hand-off note
 * @param {string} body - command body.
 * @return {string} the body without shell blocks.
 * @function rewriteShellBlocks
 * @category Commands
 */
export function rewriteShellBlocks(body: string): string {
  return body
    .replace(FENCED_SHELL, (_all, commands: string) =>
      shellNote(commands.trim())
    )
    .replace(INLINE_SHELL, (_all, _prefix: string, command: string) =>
      shellNote(command)
    );
}

/**
 * @description Quote-aware positional split
 * @summary Whitespace separates, quotes group and `\` escapes; no other shell
 * meaning applies.
 * @param {string} input - argument tail.
 * @return {string[]} the positional arguments.
 * @function splitCommandArguments
 * @category Commands
 */
export function splitCommandArguments(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let started = false;
  let quote = "";
  let escaped = false;
  for (const char of input) {
    if (escaped) {
      current += char;
      escaped = false;
      started = true;
    } else if (char === "\\" && quote !== "'") {
      escaped = true;
    } else if (quote) {
      if (char === quote) quote = "";
      else current += char;
    } else if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (/\s/.test(char)) {
      if (started) parts.push(current);
      current = "";
      started = false;
    } else {
      current += char;
      started = true;
    }
  }
  if (escaped) {
    current += "\\";
    started = true;
  }
  if (started) parts.push(current);
  return parts;
}

/**
 * @description Substitute `$ARGUMENTS`, `$1`, `$2`, ... in one pass
 * @param {string} body - command body.
 * @param {string} args - argument tail.
 * @return {string} the substituted body.
 * @function substituteArguments
 * @category Commands
 */
export function substituteArguments(body: string, args: string): string {
  const tail = args.trim();
  const positionals = splitCommandArguments(tail);
  return body.replace(/\$(ARGUMENTS|\d+)/g, (match, token: string) => {
    if (token === "ARGUMENTS") return tail;
    const index = Number(token);
    return index === 0 ? match : (positionals[index - 1] ?? "");
  });
}

/**
 * @description Build the model-visible prompt of one invocation
 * @param {ExpandInput} input - command identity, body and arguments.
 * @return {string} header lines followed by the body.
 * @function expandCustomCommandPrompt
 * @category Commands
 */
export function expandCustomCommandPrompt(input: ExpandInput): string {
  const rewritten = rewriteShellBlocks(input.body);
  const tail = input.args.trim();
  let body = tail ? substituteArguments(rewritten, tail) : rewritten;
  if (tail && !USES_PLACEHOLDER.test(rewritten)) {
    body = `${body}\n\nUser arguments:\n${tail}`;
  }
  const skills = input.skills?.trim();
  return [
    `Run custom command /${input.name}.`,
    `Command source: ${input.scope}/${input.origin}.`,
    ...(skills
      ? [
          `Required skills: ${skills}.`,
          "Load these skills before following the command body.",
        ]
      : []),
    body,
  ].join("\n");
}
