/**
 * @description Id of the provider that offers the models of a CLI
 * @summary Sessions and the history store it: it never changes.
 * @param {string} cli - id of the CLI.
 * @return {string} the id.
 * @function cliProviderId
 * @category Providers
 */
export function cliProviderId(cli: string): string {
  return `${cli}-cli`;
}
