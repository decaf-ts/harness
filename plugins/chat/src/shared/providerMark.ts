/**
 * @module harness-chat/shared/providerMark
 * @description Pure provider-mark resolver: provider id plus base URL host to a brand mark.
 */

/** Resolved mark of an LLM provider: a brand image pair, a sprite icon, or none. */
export type ProviderMark =
  | { kind: 'image'; label: string; src: string; darkSrc?: string }
  | { kind: 'icon'; label: string; name: string }
  | { kind: 'none'; label: 'none' };

const ICON_ROOT = 'assets/harness/icons/';

const IMAGE_MARKS: Readonly<Record<string, { label: string; light: string; dark?: string }>> = {
  deepseek: {
    label: 'deepseek',
    light: 'deepseek-harness-light.svg',
    dark: 'deepseek-harness-dark.svg',
  },
  openai: { label: 'openai', light: 'codex.svg' },
  claude: { label: 'claude', light: 'claude.svg' },
  copilot: { label: 'copilot', light: 'copilot-light.svg', dark: 'copilot-dark.svg' },
  grok: { label: 'grok', light: 'grok-light.svg', dark: 'grok-dark.svg' },
  gemini: { label: 'gemini', light: 'gemini.svg' },
  mock: { label: 'mock', light: 'decaf.svg' },
};

/** Host-name rules: a URL host matches a rule when it equals it or is a subdomain of it. */
const HOST_RULES: readonly { host: string; mark: keyof typeof IMAGE_MARKS }[] = [
  { host: 'api.openai.com', mark: 'openai' },
  { host: 'chatgpt.com', mark: 'openai' },
  { host: 'api.anthropic.com', mark: 'claude' },
  { host: 'claude.ai', mark: 'claude' },
  { host: 'api.githubcopilot.com', mark: 'copilot' },
  { host: 'api.x.ai', mark: 'grok' },
  { host: 'generativelanguage.googleapis.com', mark: 'gemini' },
  { host: 'api.deepseek.com', mark: 'deepseek' },
];

/** Builds an image mark from the static table. */
function imageMark(key: keyof typeof IMAGE_MARKS): ProviderMark {
  const entry = IMAGE_MARKS[key];
  return {
    kind: 'image',
    label: entry.label,
    src: `${ICON_ROOT}${entry.light}`,
    ...(entry.dark ? { darkSrc: `${ICON_ROOT}${entry.dark}` } : {}),
  };
}

/** Host of a base URL, lowercased, or `null` when the URL is missing or invalid. */
function baseHost(baseUrl: string | undefined): string | null {
  if (!baseUrl) return null;
  try {
    return new URL(baseUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** Whether `host` equals `rule` or is a subdomain of it. */
function hostMatches(host: string, rule: string): boolean {
  return host === rule || host.endsWith(`.${rule}`);
}

/**
 * Resolves the provider mark from the provider id and its base URL host.
 * `mock` uses the decaf brand mark; `deepseek` uses the DeepSeek mark; other providers match the host table
 * and fall back to the Tabler `cloud-code` sprite icon.
 * @param providerId - stable provider id, when known.
 * @param baseUrl - provider base URL, when known.
 * @return {ProviderMark} the resolved mark.
 */
export function resolveProviderMark(
  providerId: string | undefined,
  baseUrl?: string
): ProviderMark {
  const id = (providerId ?? '').trim().toLowerCase();
  if (id === 'mock') return imageMark('mock');
  if (id === 'deepseek') return imageMark('deepseek');
  const host = baseHost(baseUrl);
  if (host) {
    const rule = HOST_RULES.find((entry) => hostMatches(host, entry.host));
    if (rule) return imageMark(rule.mark);
  }
  return { kind: 'icon', label: 'cloud-code', name: 'cloud-code' };
}
