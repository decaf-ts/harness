import type { LoggingConfig, LogLevel } from "@decaf-ts/logging";

/**
 * Environment shape accumulated by the generated `environment.ts`.
 * @summary Mirrors the `@decaf-ts/for-angular` `DecafEnvConfig` shape
 * (`Partial<LoggingConfig>` plus `app`, `env`, `api`, `level`) so the
 * accumulated object keeps the fields `provideDecafEnvironment` expects. The
 * type is redeclared here because the published `@decaf-ts/for-angular` entry
 * does not export `DecafEnvConfig`. The `api` section is mandatory: the
 * harness client derives its REST/SSE base URL from it.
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
  /** Logging level forwarded to the decaf logger. */
  level?: LogLevel;
};
