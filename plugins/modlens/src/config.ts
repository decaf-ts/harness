import { Environment } from "@decaf-ts/logging";
import {
  DEFAULT_PROVIDER_COMMAND,
  DEFAULT_PROVIDER_ORDER,
  DEFAULT_TIMEOUT_MS,
  DEFAULT_TOOL_NAME,
  MAX_IMAGE_BYTES,
} from "./defaults.js";

/**
 * @description Environment settings for one inline API provider
 * @summary Shared shape for the `geminiApi`, `openai` and `anthropic` groups.
 * API keys may hold a comma-separated list; the service tries each key in
 * order when a key-level failure (quota, auth, rate limit) occurs.
 * @interface ModlensProviderEnvironment
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensProviderEnvironment {
  enabled: boolean;
  apiKey: string;
  baseUrl: string;
  model: string;
  structuredOutput: boolean;
  extraBody: Record<string, unknown>;
}

/**
 * @description Environment settings for one agent CLI provider
 * @summary Shared shape for the `antigravity` and `claudeCli` groups. The
 * command must be installed and signed in for the provider to be considered
 * available; no API key is read.
 * @interface ModlensAgentEnvironment
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensAgentEnvironment {
  enabled: boolean;
  command: string;
  model: string;
}

/**
 * @description Environment shape consumed by the modlens plugin
 * @summary Grouped under `modlens` so nested `MODLENS__...` variables override
 * the defaults through `Environment.accumulate` (for example
 * `MODLENS__PROVIDERS__GEMINI_API__API_KEY`). The plugin, remote-image
 * fetching, each provider, the tool, the prompt section and the skill provider
 * are separately gated.
 * @interface ModlensEnvironmentShape
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export interface ModlensEnvironmentShape {
  modlens: {
    /** Master switch for the plugin. */
    enabled: boolean;
    /** Permit guarded downloads from `http(s)` URLs. */
    allowRemoteImages: boolean;
    /** Defaults applied when a request omits a value. */
    defaults: {
      /** Preferred provider; empty means use `providers.order`. */
      provider: string;
      /** Preferred model; empty means each provider's default. */
      model: string;
      /** Per-analysis timeout in milliseconds. */
      timeoutMs: number;
      /** Maximum accepted image size in bytes. */
      maxImageBytes: number;
    };
    /** Provider chain configuration. */
    providers: {
      /** Preferred provider order for failover. */
      order: string[];
      /** Gemini API settings. */
      geminiApi: ModlensProviderEnvironment;
      /** OpenAI-compatible endpoint settings. */
      openai: ModlensProviderEnvironment;
      /** Anthropic API settings. */
      anthropic: ModlensProviderEnvironment;
      /** Antigravity CLI settings. */
      antigravity: ModlensAgentEnvironment;
      /** Claude Code CLI settings. */
      claudeCli: ModlensAgentEnvironment;
    };
    /** Tool registration settings. */
    tool: {
      /** Registered tool name. */
      name: string;
      /** Require approval before the tool runs. */
      requiresApproval: boolean;
    };
    /** System-prompt section registration. */
    prompts: {
      /** Register the vision-bridge guidance section. */
      enabled: boolean;
    };
    /** Skill provider registration. */
    skills: {
      /** Register the bundled `modlens` skill. */
      enabled: boolean;
    };
  };
}

/**
 * @description Accumulated environment configuration for the modlens plugin
 * @summary Read through `ModlensEnvironment.modlens`. Defaults enable the
 * plugin, the prompt section, the skill provider and remote images, and order
 * the provider chain gemini-api, anthropic, openai, antigravity-cli,
 * claude-cli. Provider keys, base URLs, models and the CLI commands are
 * overridden per environment variable.
 * @const {Environment}
 * @category Plugins
 * @memberOf module:harness-modlens
 * @example
 * ```typescript
 * // MODLENS__DEFAULTS__PROVIDER=gemini-api
 * // MODLENS__PROVIDERS__GEMINI_API__API_KEY=<key>
 * import { ModlensEnvironment } from "@decaf-ts/harness-modlens";
 *
 * const { provider, timeoutMs } = ModlensEnvironment.modlens.defaults;
 * ```
 */
export const ModlensEnvironment =
  Environment.accumulate<ModlensEnvironmentShape>({
    modlens: {
      enabled: true,
      allowRemoteImages: true,
      defaults: {
        provider: "",
        model: "",
        timeoutMs: DEFAULT_TIMEOUT_MS,
        maxImageBytes: MAX_IMAGE_BYTES,
      },
      providers: {
        order: [...DEFAULT_PROVIDER_ORDER],
        geminiApi: {
          enabled: true,
          apiKey: "",
          baseUrl: "https://generativelanguage.googleapis.com",
          model: "gemini-3.6-flash",
          structuredOutput: true,
          extraBody: {},
        },
        openai: {
          enabled: true,
          apiKey: "",
          baseUrl: "",
          model: "",
          structuredOutput: true,
          extraBody: {},
        },
        anthropic: {
          enabled: true,
          apiKey: "",
          baseUrl: "https://api.anthropic.com",
          model: "claude-haiku-4-5-20251001",
          structuredOutput: true,
          extraBody: {},
        },
        antigravity: {
          enabled: true,
          command: DEFAULT_PROVIDER_COMMAND.antigravity,
          model: "gemini-3.6-flash-low",
        },
        claudeCli: {
          enabled: true,
          command: DEFAULT_PROVIDER_COMMAND.claudeCli,
          model: "haiku",
        },
      },
      tool: {
        name: DEFAULT_TOOL_NAME,
        requiresApproval: false,
      },
      prompts: {
        enabled: true,
      },
      skills: {
        enabled: true,
      },
    },
  });

/**
 * @description Normalize an `extraBody` value into an object
 * @summary Accepts an already-parsed object or a JSON string (as produced by
 * environment parsing), ignoring malformed JSON, arrays, primitives and empty
 * objects. Returns `undefined` when there is nothing to merge.
 * @param {Record<string, unknown> | string | undefined} value - raw extra body.
 * @returns {Record<string, unknown> | undefined} a non-empty object, or
 * `undefined`.
 * @function extraBodyOf
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function extraBodyOf(
  value: Record<string, unknown> | string | undefined
): Record<string, unknown> | undefined {
  if (!value) return undefined;
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      return extraBodyOf(parsed as Record<string, unknown>);
    } catch {
      return undefined;
    }
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    return undefined;
  }
  return Object.keys(value).length > 0 ? value : undefined;
}
