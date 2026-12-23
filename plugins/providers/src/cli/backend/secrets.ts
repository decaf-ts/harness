/** Uppercase hexadecimal of a text: no two names meet, also where files have no case. */
function hex(value: string): string {
  return Buffer.from(value, "utf8").toString("hex").toUpperCase();
}

/**
 * @description Name of a secret of a CLI in the encrypted store
 * @summary One for each CLI, row and variable. The prefix is the one the providers plugin reserves,
 * so a provider cannot name such a secret as its key and send it to an address.
 * @param {string} cli - id of the CLI.
 * @param {string} row - `settings`, or the id of a profile.
 * @param {string} variable - name of the variable, or `token`.
 * @return {string} the name.
 * @function cliSecretName
 * @category Providers
 */
export function cliSecretName(cli: string, row: string, variable: string): string {
  return `HARNESS_PROVIDER_CLI_${hex(cli)}_${hex(row)}_${hex(variable)}`;
}
