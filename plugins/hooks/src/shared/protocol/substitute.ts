/**
 * @module harness-hooks/shared/protocol/substitute
 * @description Shell-safe command substitution for hook command strings.
 * @summary Replaces `${CLAUDE_PROJECT_DIR}` and `${CLAUDE_PLUGIN_ROOT}` with
 * single-quoted values so a directory containing spaces or quotes stays one
 * argument. Event data never enters the command string.
 */

/** Values substituted into a configured command. */
export interface SubstitutionVars {
  /** Replaces `${CLAUDE_PROJECT_DIR}`. */
  projectDir?: string;
  /** Replaces `${CLAUDE_PLUGIN_ROOT}`. */
  pluginRoot?: string;
}

/**
 * @description Quote a value as one POSIX shell literal
 * @summary Wraps the value in single quotes and escapes embedded single quotes
 * as `'\''`.
 * @param {string} value - raw value.
 * @return {string} the single-quoted shell word.
 * @function quoteShellLiteral
 * @category Hooks
 */
export function quoteShellLiteral(value: string): string {
  return `'${String(value).replace(/'/g, `'\\''`)}'`;
}

/**
 * @description Substitute the Claude Code path tokens in a command
 * @summary Each set token is replaced with its single-quoted value; a token
 * whose variable is unset stays verbatim.
 * @param {string} command - configured command string.
 * @param {SubstitutionVars} vars - substitution values.
 * @return {string} the substituted command.
 * @function substituteCommand
 * @category Hooks
 */
export function substituteCommand(
  command: string,
  vars: SubstitutionVars
): string {
  let out = command;
  if (vars.pluginRoot !== undefined) {
    out = out
      .split("${CLAUDE_PLUGIN_ROOT}")
      .join(quoteShellLiteral(vars.pluginRoot));
  }
  if (vars.projectDir !== undefined) {
    out = out
      .split("${CLAUDE_PROJECT_DIR}")
      .join(quoteShellLiteral(vars.projectDir));
  }
  return out;
}
