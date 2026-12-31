import type { CliConfig } from "../CliDriver";

/**
 * Inherited variables that would choose another account, address or thread for the program:
 * an inherited key silently flips a ChatGPT login to pay-as-you-go.
 */
export const ACCOUNT_VARIABLES = [
  "OPENAI_API_KEY",
  "CODEX_API_KEY",
  "CODEX_ACCESS_TOKEN",
  "OPENAI_BASE_URL",
  "OPENAI_ORGANIZATION",
  "OPENAI_FEDERATION_RULE_ID",
  "OPENAI_IDENTITY_TOKEN_FILE",
  "CODEX_THREAD_ID",
] as const;

const DROPPED = new Set<string>(ACCOUNT_VARIABLES);

/**
 * @description The whole environment of a `codex` process
 * @summary The inherited variables without the ones that choose an account, an address or a
 * thread; then the ones of the user, which may set any of those; then the login of the profile as
 * `CODEX_HOME` and `CODEX_ACCESS_TOKEN`. The `terminal` profile adds neither, so the program finds
 * the login and the home of this computer by itself.
 * @param {CliConfig} config - how to run the program.
 * @return {Record<string, string>} the variables.
 * @function codexEnvironment
 * @category Providers
 */
export function codexEnvironment(
  config: Pick<CliConfig, "inherited" | "variables" | "folder" | "token">
): Record<string, string> {
  const { inherited, variables, folder, token } = config;
  return {
    ...Object.fromEntries(
      Object.entries(inherited).filter(([name]) => !DROPPED.has(name.toUpperCase()))
    ),
    ...variables,
    ...(folder ? { CODEX_HOME: folder } : {}),
    ...(token ? { CODEX_ACCESS_TOKEN: token } : {}),
  };
}
