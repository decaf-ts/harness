/** Shortest value removed when a key shows up under another name; a shorter one may be a switch. */
const KEY_VALUE_MIN = 8;

/** The part of the model selector that knows which variables hold the keys of the providers. */
export interface CredentialNames {
  credentialEnvNames?(env: Record<string, string | undefined>): string[];
}

/** Whether a variable configures the harness: `X__Y`, `HARNESS_*` and the encryption key. */
function isHarnessVariable(name: string): boolean {
  return /^[A-Za-z0-9]+__/.test(name) || /^HARNESS_/i.test(name) || name === "ENCRYPTION_KEY";
}

/**
 * @description The environment a CLI may inherit from the server
 * @summary Without the variables of the harness and the keys of the model providers, also when the
 * same key is under another name. The other tokens of the user stay: `git` and `npm` inside the CLI
 * use them. When nobody knows the names of the keys, every `*_API_KEY` goes. It has the same two rules as
 * the terminal of the user (`plugins/terminal/src/backend/pty/environment.ts`), which a plugin
 * cannot import from another.
 * @param {NodeJS.ProcessEnv} source - environment of the server.
 * @param {CredentialNames} [llm] - the model selector.
 * @return {Record<string, string>} the variables to pass on.
 * @function inheritedEnvironment
 * @category Providers
 */
export function inheritedEnvironment(
  source: NodeJS.ProcessEnv,
  llm?: CredentialNames
): Record<string, string> {
  const named = llm?.credentialEnvNames ? new Set(llm.credentialEnvNames(source)) : undefined;
  const isKey = (name: string) => (named ? named.has(name) : /_API_KEY$/i.test(name));
  const kept: Array<[string, string]> = [];
  const keys = new Set<string>();
  for (const [name, value] of Object.entries(source)) {
    if (value === undefined) continue;
    if (isKey(name) || (isHarnessVariable(name) && /KEY|TOKEN|SECRET|PASSWORD/i.test(name))) {
      if (value.length >= KEY_VALUE_MIN) keys.add(value);
    } else if (!isHarnessVariable(name)) kept.push([name, value]);
  }
  return Object.fromEntries(kept.filter(([, value]) => !keys.has(value)));
}
