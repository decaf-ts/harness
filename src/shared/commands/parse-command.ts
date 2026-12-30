import {
  BUILTIN_COMMAND_ALIASES,
  BUILTIN_COMMAND_DEFINITION_IDS,
} from "./builtin";
import type { CommandDescriptor } from "./types";

/**
 * @description Valid command name pattern
 * @summary Lowercase letter, then up to 63 lowercase letters, digits,
 * underscores or hyphens.
 * @const COMMAND_NAME_PATTERN
 * @category Commands
 */
export const COMMAND_NAME_PATTERN = /^[a-z][a-z0-9_-]{0,63}$/;

/**
 * @description Candidate slash-command line pattern
 * @summary Matches a leading `/`, an ASCII-letter token, and either the end of
 * the line or a tab/newline/space separator. Letters are accepted in any case
 * and lowercased after matching, so `/GOAL x` resolves to `goal`.
 * @const COMMAND_LINE_PATTERN
 * @category Commands
 */
const COMMAND_LINE_PATTERN =
  /^\/([A-Za-z][A-Za-z0-9_-]{0,63})(?=$|[\t\n\r ])/;

/**
 * @description Syntactically valid slash command before catalogue resolution
 * @summary `rawInput` begins immediately after the parsed name and keeps the
 * separator whitespace verbatim.
 * @interface ParsedCommand
 * @category Commands
 */
export interface ParsedCommand {
  /** Lowercase command name without the leading slash. */
  readonly name: string;
  /** Exact text following the command name, including separator whitespace. */
  readonly rawInput: string;
}

/**
 * @description Parse an exact slash command without normalizing its trailing input
 * @summary The line must start with `/` followed by a valid command name
 * ({@link COMMAND_NAME_PATTERN}, case-insensitively) and then the end of the line or
 * whitespace. The name is lowercased; `rawInput` is the untouched suffix,
 * separator included.
 * @param {string} line - complete candidate command line.
 * @return {ParsedCommand | undefined} the parsed command, or undefined when the
 * line is not a slash command.
 * @function parseCommand
 * @category Commands
 */
export function parseCommand(line: string): ParsedCommand | undefined {
  if (typeof line !== "string") return undefined;
  const match = COMMAND_LINE_PATTERN.exec(line);
  if (!match) return undefined;
  const name = match[1].toLowerCase();
  if (!COMMAND_NAME_PATTERN.test(name)) return undefined;
  return Object.freeze({
    name,
    rawInput: line.slice(match[0].length),
  });
}

/**
 * @description Resolve a typed token against a catalogue
 * @summary An exact registered `name` always wins. Otherwise an `en` or `pt`
 * alias resolves to the first-party definition that carries the matching
 * `definitionId`; a plugin command registered under the alias spelling itself
 * wins because it matches by exact name first.
 * @param {string} token - typed command name without the leading slash.
 * @param {readonly CommandDescriptor[]} descriptors - effective catalogue rows.
 * @return {CommandDescriptor | undefined} the matching row, when present.
 * @function resolveCommand
 * @category Commands
 */
export function resolveCommand(
  token: string,
  descriptors: readonly CommandDescriptor[]
): CommandDescriptor | undefined {
  if (typeof token !== "string" || token.length === 0) return undefined;
  const exact = descriptors.find((descriptor) => descriptor.name === token);
  if (exact) return exact;
  const capability = BUILTIN_COMMAND_ALIASES.get(token);
  if (!capability) return undefined;
  const definitionId = BUILTIN_COMMAND_DEFINITION_IDS[capability];
  return descriptors.find(
    (descriptor) => descriptor.definitionId === definitionId
  );
}
