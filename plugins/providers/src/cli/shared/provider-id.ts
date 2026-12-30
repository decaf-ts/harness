/**
 * @module harness-providers/cli/shared/provider-id
 * @description Id of the provider that offers the models of a CLI.
 */

/**
 * @description Id of the provider that offers the models of a CLI
 * @summary Sessions and the history store it: it never changes. The server and the screen build it here.
 * @param {string} cli - id of the CLI.
 * @return {string} the id.
 * @function cliProviderId
 * @category Providers
 */
export function cliProviderId(cli: string): string {
  return `${cli}-cli`;
}
