/**
 * @module harness-providers/cli/ui/helpers/cli-help
 * @description Help texts of a CLI row that name the program of the CLI.
 */

/** Fields of a CLI row whose help names the program. */
export type CliHelpField = "isolated" | "mcpServers" | "token";

/**
 * @description Translation key of the help of a field of a CLI
 * @summary Each CLI has its own texts under `harness.ai.cli.help.<id>.<field>`; the keys without
 * an id are the shared ones every CLI uses elsewhere.
 * @param {string} id - id of the CLI.
 * @param {CliHelpField} field - the field.
 * @return {string} the translation key.
 * @function cliHelpKey
 * @category Providers
 */
export function cliHelpKey(id: string, field: CliHelpField): string {
  return `harness.ai.cli.help.${id}.${field}`;
}
