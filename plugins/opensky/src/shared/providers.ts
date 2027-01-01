import type { DesktopProviderDescriptor } from "./contracts.js";

/**
 * @description Model offered by an OpenSky provider service.
 * @interface OpenSkyProviderModel
 * @property {string} id - model identifier.
 * @property {string} name - display name.
 * @property {string} connection - connection kind the model uses.
 * @property {boolean} [live] - true for live/realtime models.
 * @property {string} [detail] - optional user-facing note.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyProviderModel {
  id: string;
  name: string;
  connection: string;
  live?: boolean;
  detail?: string;
}

/**
 * @description Provider service descriptor with its key metadata and models.
 * @interface OpenSkyProviderService
 * @property {string} id - service identifier.
 * @property {string} name - display name.
 * @property {string} [keyPage] - settings page key reference.
 * @property {RegExp} [keyPattern] - pattern used to recognize the service's
 * API keys.
 * @property {OpenSkyProviderModel[]} models - models offered by the service.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface OpenSkyProviderService {
  id: string;
  name: string;
  keyPage?: string;
  keyPattern?: RegExp;
  models: OpenSkyProviderModel[];
}

/**
 * @description Built-in OpenSky provider service catalog.
 * @summary Source list of providers, key patterns and their available models,
 * ported from OpenSky's `app/providers.js`.
 * @constant
 * @type {readonly OpenSkyProviderService[]}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_PROVIDERS: readonly OpenSkyProviderService[] = [
  {
    id: "openai",
    name: "OpenAI",
    keyPage: "api",
    keyPattern: /^sk-(?:proj|svcacct|admin)-/,
    models: [
      {
        connection: "openai",
        id: "gpt-6.1-terra",
        name: "GPT-6.1 Terra",
        detail: "Sees your screen well. Billed separately from ChatGPT.",
      },
      {
        connection: "openai",
        id: "gpt-6.2-sol",
        name: "GPT-6.2 Sol",
        detail: "Better at long tasks. Costs more.",
      },
      {
        connection: "api",
        id: "gpt-realtime-2.1",
        name: "GPT Realtime 2.1",
        detail: "Hears you directly, so your voice goes to OpenAI.",
        live: true,
      },
    ],
  },
  {
    id: "google",
    name: "Google",
    keyPage: "gemini",
    keyPattern: /^(?:AIza|AQ\.)/,
    models: [
      {
        connection: "gemini",
        id: "gemini-4-live",
        name: "Gemini 4 Live",
        detail: "Follows along live. Your voice and screen go to Google.",
        live: true,
      },
      {
        connection: "gemini",
        id: "gemini-3.8-live",
        name: "Gemini 3.8 Live",
        detail: "The earlier version. Also hears you directly.",
        live: true,
      },
      {
        connection: "google",
        id: "gemini-4-neon",
        name: "Gemini 4 Neon",
        detail: "Your voice stays on this computer.",
      },
    ],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    keyPage: "openrouter",
    keyPattern: /^sk-or-/,
    models: [
      {
        connection: "openrouter",
        id: "openai/gpt-6.1-terra",
        name: "GPT-6.1 Terra",
      },
      {
        connection: "openrouter",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
      },
      {
        connection: "openrouter",
        id: "google/gemini-4-neon",
        name: "Google Gemini 4 Neon",
      },
      {
        connection: "routerlive",
        id: "google/gemini-3.8-live",
        name: "Gemini 3.8 Live",
        live: true,
      },
    ],
  },
  {
    id: "vercel",
    name: "Vercel",
    keyPage: "vercel",
    keyPattern: /^vck[_-]/,
    models: [
      {
        connection: "vercel",
        id: "openai/gpt-6.1-terra",
        name: "GPT-6.1 Terra",
      },
      {
        connection: "vercel",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
      },
      {
        connection: "vercel",
        id: "google/gemini-4-neon",
        name: "Google Gemini 4 Neon",
      },
    ],
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    keyPage: "deepseek",
    models: [
      {
        connection: "deepseek",
        id: "deepseek-flash",
        name: "DeepSeek Flash",
      },
    ],
  },
  {
    id: "trustedrouter",
    name: "TrustedRouter",
    keyPage: "trustedrouter",
    keyPattern: /^sk-tr-v1-/,
    models: [
      {
        connection: "trustedrouter",
        id: "anthropic/claude-haiku-5.5",
        name: "Claude Haiku 5.5",
      },
    ],
  },
];

/**
 * @description Environment variable names holding provider API keys.
 * @summary Maps connection kinds to the environment variable read for them.
 * @constant
 * @type {Readonly<Record<string, string>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_PROVIDER_ENV: Readonly<Record<string, string>> = {
  openai: "OPENAI_API_KEY",
  google: "GEMINI_API_KEY",
  api: "OPENAI_API_KEY",
  vercel: "AI_GATEWAY_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  custom: "OPENSKY_CUSTOM_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  trustedrouter: "TRUSTEDROUTER_API_KEY",
  routerlive: "OPENROUTER_API_KEY",
  gemini: "GEMINI_API_KEY",
};

/**
 * @description Default model id per provider or connection kind.
 * @constant
 * @type {Readonly<Record<string, string>>}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const OPEN_SKY_DEFAULT_MODELS: Readonly<Record<string, string>> = {
  openai: "gpt-6.1-terra",
  google: "gemini-4-neon",
  api: "gpt-realtime-2.1",
  vercel: "openai/gpt-6.1-terra",
  deepseek: "deepseek-flash",
  custom: "",
  openrouter: "openai/gpt-6.1-terra",
  trustedrouter: "anthropic/claude-haiku-5.5",
  gemini: "gemini-4-live",
  routerlive: "google/gemini-3.8-live",
  here: "qwen3-vl-2b",
  ollama: "qwen3-vl:2b-instruct",
  studio: "",
  minicpm: "MiniCPM-o 4.5",
  chatgpt: "",
};

/**
 * @description Identifies which provider a pasted API key likely belongs to.
 * @summary Returns the matching service name when a key pattern matches, asks
 * to choose between OpenAI and DeepSeek for generic `sk-` keys, or marks
 * longer unrecognized keys as unknown.
 * @param {string} value - candidate API key.
 * @returns {object} recognition result with `service`, `ask` or `unknown`.
 * @function recognizeProviderKey
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function recognizeProviderKey(
  value: string
): { service?: string; ask?: string[]; unknown?: boolean } {
  const key = value.trim();
  const found = OPEN_SKY_PROVIDERS.find((service) =>
    service.keyPattern?.test(key)
  );
  if (found) return { service: found.name };
  if (key.startsWith("sk-") && key.length > 8) {
    return { ask: ["OpenAI", "DeepSeek"] };
  }
  return { unknown: key.length > 8 };
}

/**
 * @description Resolves the provider display name for a connection kind.
 * @param {string} connection - connection kind.
 * @returns {string} provider display name, or the connection string when
 * unmatched.
 * @function providerName
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function providerName(connection: string): string {
  return (
    OPEN_SKY_PROVIDERS.find((service) =>
      service.models.some((model) => model.connection === connection)
    )?.name ?? connection
  );
}

/**
 * @description Checks whether a connection kind is a live/realtime connection.
 * @param {string} connection - connection kind.
 * @returns {boolean} `true` for `api`, `gemini`, `routerlive` and `minicpm`.
 * @function isLiveConnection
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isLiveConnection(connection: string): boolean {
  return ["api", "gemini", "routerlive", "minicpm"].includes(connection);
}

/**
 * @description Projects the provider catalog into desktop surface descriptors.
 * @returns {DesktopProviderDescriptor[]} provider descriptors with default
 * models and flattened model lists.
 * @function providerDescriptors
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function providerDescriptors(): DesktopProviderDescriptor[] {
  return OPEN_SKY_PROVIDERS.map((service) => ({
    id: service.id,
    name: service.name,
    keyPage: service.keyPage,
    defaultModel: OPEN_SKY_DEFAULT_MODELS[service.id],
    requiresKey: service.id !== "google" ? true : false,
    models: service.models.map((model) => ({
      id: model.id,
      name: model.name,
      live: model.live === true,
      connection: model.connection,
    })),
  }));
}

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * @description Checks whether a hostname is a loopback address.
 * @param {string} host - hostname from a URL.
 * @returns {boolean} `true` for `localhost`, `127.0.0.1` and `[::1]`.
 * @function isLoopback
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isLoopback(host: string): boolean {
  return LOOPBACK.has(host);
}

/**
 * @description Checks whether a hostname is a private-network address.
 * @summary Recognizes RFC1918 IPv4 ranges, IPv6 unique-local/link-local
 * prefixes and `.local` mDNS names.
 * @param {string} host - hostname from a URL.
 * @returns {boolean} `true` for private or local hosts.
 * @function isPrivateHost
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function isPrivateHost(host: string): boolean {
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(host);
  if (ip) {
    const a = Number(ip[1]);
    const b = Number(ip[2]);
    return (
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  return (
    /^\[(?:f[cd][0-9a-f]{2}|fe[89ab][0-9a-f]):/.test(host) ||
    /^[a-z0-9-]+\.local$/.test(host)
  );
}

/**
 * @description Validates and normalizes a provider gateway base URL.
 * @summary Requires HTTP(S) without credentials, whitespace, query or
 * fragment; allows plain HTTP only for loopback/private hosts; strips trailing
 * slashes and a trailing `/chat/completions` segment.
 * @param {unknown} value - candidate base URL.
 * @returns {string} normalized origin plus path.
 * @throws {Error} when the URL is invalid or violates the gateway policy.
 * @function normalizeBaseUrl
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function normalizeBaseUrl(value: unknown): string {
  const input = typeof value === "string" ? value.trim() : "";
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new Error(
      "Enter a base URL like https://gateway.example.com/v1 without credentials, a query or a fragment."
    );
  }
  if (
    !/^https?:\/\/[^/]/i.test(input) ||
    /[\s\\?#]/.test(input) ||
    url.username ||
    url.password
  ) {
    throw new Error(
      "Enter a base URL like https://gateway.example.com/v1 without credentials, a query or a fragment."
    );
  }
  if (
    url.protocol === "http:" &&
    !isLoopback(url.hostname) &&
    !isPrivateHost(url.hostname)
  ) {
    throw new Error(
      "Use an address that starts with https://. Without it, only servers on your own network are allowed."
    );
  }
  const path = url.pathname
    .replace(/\/+$/, "")
    .replace(/\/+chat\/completions$/, "");
  if (path.endsWith("/chat/completions")) {
    throw new Error("Enter the base URL without repeated /chat/completions paths.");
  }
  return url.origin + path;
}

/**
 * @description Extracts and strips provider environment variables from an env map.
 * @summary Moves known provider key variables, `OPENSKY_CUSTOM_BASE_URL` and
 * `OPENSKY_MODEL` into the returned settings object; deletes all remaining
 * provider key and `*_API_KEY` variables from the input map.
 * @param {Record<string, string|undefined>} env - environment map mutated in
 * place.
 * @returns {Record<string, string|undefined>} extracted provider settings.
 * @function takeProviderEnvironment
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function takeProviderEnvironment(
  env: Record<string, string | undefined>
): Record<string, string | undefined> {
  const settings: Record<string, string | undefined> = {};
  const names = new Set(Object.values(OPEN_SKY_PROVIDER_ENV));
  for (const name of [
    ...names,
    "OPENSKY_CUSTOM_BASE_URL",
    "OPENSKY_MODEL",
  ]) {
    if (env[name] !== undefined) {
      settings[name] = env[name];
      delete env[name];
    }
  }
  for (const name of Object.keys(env)) {
    if (
      names.has(name.toUpperCase()) ||
      /_API_KEY$/i.test(name) ||
      /_TOKEN$/i.test(name) ||
      /_SECRET$/i.test(name)
    ) {
      delete env[name];
    }
  }
  return settings;
}

/**
 * @description Redacts provider API keys and bearer tokens from text.
 * @param {string} text - text that may contain secrets.
 * @returns {string} text with recognized keys and bearer values replaced by
 * `[redacted]`.
 * @function redactProviderSecrets
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function redactProviderSecrets(text: string): string {
  return text
    .replace(
      /\b(?:sk-[a-z0-9_-]{8,}|vck[_-][a-z0-9_-]{8,}|AIza[0-9A-Za-z_-]{8,}|AQ\.[0-9A-Za-z_-]{8,})/g,
      "[redacted]"
    )
    .replace(/(authorization\s*:\s*bearer\s+)\S+/gi, "$1[redacted]");
}

/**
 * @description Reports persisted and environment credential presence per connection.
 * @param {Record<string, unknown>} config - stored configuration values.
 * @param {Record<string, string|undefined>} [env={}] - environment map.
 * @returns {Record<string, {saved: boolean, env: string|null}>} per
 * connection whether a stored secret exists and which env variable is set.
 * @function credentialState
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function credentialState(
  config: Record<string, unknown>,
  env: Record<string, string | undefined> = {}
): Record<string, { saved: boolean; env: string | null }> {
  const result: Record<string, { saved: boolean; env: string | null }> = {};
  for (const connection of Object.keys(OPEN_SKY_DEFAULT_MODELS)) {
    const variable = OPEN_SKY_PROVIDER_ENV[connection];
    result[connection] = {
      saved: Boolean(config[`${connection}Secret`] ?? config.secret),
      env: variable && env[variable] ? variable : null,
    };
  }
  return result;
}
