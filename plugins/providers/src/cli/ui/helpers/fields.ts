/**
 * @module harness-providers/cli/ui/helpers/fields
 * @description The lists of the settings of a CLI as text, one entry for each line, and back.
 * @summary The library has no control that edits a list of objects, so each one is a text area. An
 * MCP server is `name command arguments` or `name address`, with `#` before one that is off; a
 * variable is `NAME=value`, with `!` before a secret one, whose value is never written back.
 */
import type { CliMcpServerRecord } from "../../shared/models/CliMcpServer";
import type { CliVariableRecord } from "../../shared/models/CliVariable";

/** The entries of a text, or the number of the first line that is not one. */
export type CliLines<T> = { entries: T[] } | { line: number };

/** A word with a space or a quote is written between quotes. */
const quote = (word: string): string => (word === "" || /[\s"]/.test(word) ? `"${word.replace(/["\\]/g, "\\$&")}"` : word);

/** The words of a line; a quoted one keeps its spaces. */
function words(line: string): string[] {
  return [...line.matchAll(/"((?:\\.|[^"\\])*)"|(\S+)/g)].map(([, quoted, bare]) => bare ?? quoted.replace(/\\(["\\])/g, "$1"));
}

function parse<T>(text: string, entry: (line: string) => T | undefined): CliLines<T> {
  const entries: T[] = [];
  for (const [index, line] of text.split("\n").entries()) {
    if (!line.trim()) continue;
    const found = entry(line);
    if (!found) return { line: index + 1 };
    entries.push(found);
  }
  return { entries };
}

/**
 * @description The MCP servers as text
 * @param {CliMcpServerRecord[]} servers - the servers.
 * @return {string} one line for each.
 * @function serversText
 */
export function serversText(servers: readonly CliMcpServerRecord[]): string {
  return servers
    .map(({ name, command, url, enabled }) => `${enabled ? "" : "# "}${[name, ...(url ? [url] : (command ?? []))].map(quote).join(" ")}`)
    .join("\n");
}

/**
 * @description The MCP servers of a text
 * @summary One word after the name that is an `http` or `https` address is an address; anything
 * else is a command. The server checks the names and the addresses.
 * @param {string} text - one server for each line.
 * @return {CliLines<CliMcpServerRecord>} the servers, or the first line with no command and no address.
 * @function serversOf
 */
export function serversOf(text: string): CliLines<CliMcpServerRecord> {
  return parse(text, (line) => {
    const off = line.trimStart().startsWith("#");
    const [name, ...rest] = words(off ? line.trimStart().slice(1) : line);
    if (!rest.length) return undefined;
    const enabled = !off;
    return rest.length === 1 && /^https?:\/\//i.test(rest[0]) ? { name, url: rest[0], enabled } : { name, command: rest, enabled };
  });
}

/**
 * @description The variables as text
 * @param {CliVariableRecord[]} variables - the variables.
 * @return {string} one line for each; a secret one has no value.
 * @function variablesText
 */
export function variablesText(variables: readonly CliVariableRecord[]): string {
  return variables.map(({ name, value, secret }) => (secret ? `!${name}=` : `${name}=${value ?? ""}`)).join("\n");
}

/**
 * @description The variables of a text
 * @summary A secret one with no value keeps the stored one.
 * @param {string} text - one variable for each line.
 * @return {CliLines<CliVariableRecord>} the variables, or the first line with no `=`.
 * @function variablesOf
 */
export function variablesOf(text: string): CliLines<CliVariableRecord> {
  return parse(text, (line) => {
    const found = /^\s*(!?)\s*([^=\s]+)\s*=(.*)$/.exec(line);
    if (!found) return undefined;
    const [, mark, name, value] = found;
    if (!mark) return { name, value, secret: false };
    return { name, secret: true, ...(value ? { value } : {}) };
  });
}
