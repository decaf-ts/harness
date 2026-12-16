import type { LoggingConfig, LogLevel } from "@decaf-ts/logging";

/**
 * Environment shape accumulated by the generated `environment.ts`.
 * @summary Mirrors the `@decaf-ts/for-angular` `DecafEnvConfig` shape
 * (`Partial<LoggingConfig>` plus `app`, `env`, `api`, `client`, `level`) so the
 * accumulated object keeps the fields `provideDecafEnvironment` expects. The
 * type is redeclared here because the published `@decaf-ts/for-angular` entry
 * does not export `DecafEnvConfig`. The `api` section is mandatory: the
 * harness client derives its REST/SSE base URL from it. The `client` section
 * carries the values `applyEnvironmentToGlobals` publishes as browser globals.
 */
export type HarnessUiEnv = Partial<LoggingConfig> & {
  /** Human-readable application name. */
  app: string;
  /** Environment name reported by the client (`local`, `dev`, `prod`). */
  env: string;
  /** Harness API coordinates filled by the env template. */
  api: {
    /** API host, `host` or `host:port` (no scheme). */
    host: string;
    /** API protocol (`http` or `https`). */
    protocol: string;
    /** Full base URL override; empty derives the base from `host` and `protocol`. */
    baseUrl?: string;
  };
  /** Browser-facing values published by `applyEnvironmentToGlobals`. */
  client?: {
    /** Bearer token sent to the harness API; empty when the server trusts loopback. */
    apiToken?: string;
    /** Base URL for plugin UI modules; empty uses the API base. */
    pluginUiBase?: string;
    /** Base URL for plugin assets; empty falls back to the plugin UI base. */
    pluginAssetBase?: string;
    /** Comma-separated origins allowed to load plugin stylesheets. */
    pluginStylesheetOrigins?: string;
    /** Whether plugin UI modules may be loaded dynamically. */
    pluginUiDynamic?: boolean;
    /** Whether the decaf i18n pipeline is enabled. */
    i18nEnabled?: boolean;
  };
  /** Logging level forwarded to the decaf logger. */
  level?: LogLevel;
};
