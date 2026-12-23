import type { CliConfig } from "../CliDriver";

/** Shortest value hidden from a failure; a shorter one may be a switch. */
const MIN_SECRET = 8;

/**
 * @description The text of a failure without the login token and the values of the variables
 * @param {string} text - what the program said.
 * @param {CliConfig} config - how it was run.
 * @return {string} the text to show or to log.
 * @function hidden
 * @category Providers
 */
export function hidden(text: string, config: Pick<CliConfig, "token" | "variables">): string {
  return [config.token, ...Object.values(config.variables)].reduce<string>(
    (clean, value) =>
      value && value.length >= MIN_SECRET ? clean.split(value).join("[hidden]") : clean,
    text
  );
}
