import type { CliConfig } from "../CliDriver";

/** Inherited variables that would move the program to another account, billing or address. */
export const ACCOUNT_VARIABLES = [
  "CLAUDE_CODE_OAUTH_TOKEN",
  "CLAUDE_CODE_OAUTH_REFRESH_TOKEN",
  "CLAUDE_CODE_OAUTH_SCOPES",
  "CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR",
  "CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "ANTHROPIC_BASE_URL",
  "ANTHROPIC_CUSTOM_HEADERS",
  "CLAUDE_CODE_USE_BEDROCK",
  "CLAUDE_CODE_USE_VERTEX",
  "CLAUDE_CODE_USE_FOUNDRY",
] as const;

/** Inherited variables that would answer with another model than the chosen one. */
export const MODEL_VARIABLES = [
  "ANTHROPIC_MODEL",
  "ANTHROPIC_DEFAULT_HAIKU_MODEL",
  "ANTHROPIC_DEFAULT_SONNET_MODEL",
  "ANTHROPIC_DEFAULT_OPUS_MODEL",
  "ANTHROPIC_DEFAULT_FABLE_MODEL",
  "ANTHROPIC_SMALL_FAST_MODEL",
  "ANTHROPIC_CUSTOM_MODEL_OPTION",
  "CLAUDE_CODE_SUBAGENT_MODEL",
] as const;

// CLAUDECODE says the program runs inside another Claude Code, which it then refuses.
// CLAUDE_AGENT_SDK_MCP_NO_PREFIX comes from another program and takes the prefix out of the tool
// names, so the host tools of a team would not be found.
const DROPPED = new Set<string>([
  ...ACCOUNT_VARIABLES,
  ...MODEL_VARIABLES,
  "CLAUDECODE",
  "CLAUDE_AGENT_SDK_MCP_NO_PREFIX",
]);

/**
 * @description The whole environment of a `claude` process
 * @summary The inherited variables without the ones that choose an account, an address or a model;
 * then the ones of the user, which may be any of those; then the login of the profile. The
 * `terminal` profile adds none, so the program finds the login of this computer by itself.
 * @param {CliConfig} config - how to run the program.
 * @return {Record<string, string>} the variables.
 * @function claudeEnvironment
 * @category Providers
 */
export function claudeEnvironment(
  config: Pick<CliConfig, "inherited" | "variables" | "folder" | "token">
): Record<string, string> {
  const { inherited, variables, folder, token } = config;
  return {
    ...Object.fromEntries(
      Object.entries(inherited).filter(([name]) => !DROPPED.has(name.toUpperCase()))
    ),
    ...variables,
    ...(folder ? { CLAUDE_CONFIG_DIR: folder } : {}),
    ...(token ? { CLAUDE_CODE_OAUTH_TOKEN: token } : {}),
  };
}
