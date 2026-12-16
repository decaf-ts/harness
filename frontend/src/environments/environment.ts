/**
 * GENERATED FILE — do not edit by hand.
 * Produced by `frontend/bin/patch-env.mjs` from `frontend/envs/env.template`
 * plus `envs/.env` and the `envs/.env.<context>` file selected by ENV_CONTEXT
 * (`npm run patch-env:<context>`; `prestart`, `prebuild` and `prebuild:prod`
 * already run it). Edit the env files instead.
 */
import { LogLevel, LoggedEnvironment } from "@decaf-ts/logging";
import type { HarnessUiEnv } from "./types";

export const Environment = LoggedEnvironment.accumulate({
  app: 'Decaf Harness',
  env: 'local',
  api: {
    host: '127.0.0.1:3080',
    protocol: 'http',
    baseUrl: '',
  },
  level: LogLevel.debug,
} as HarnessUiEnv);
