/**
 * GENERATED FILE — do not edit by hand.
 * Produced by `bin/patch-env.mjs` from the root `.env.template`, `.env` and
 * the `.env.<context>` file selected by ENV_CONTEXT (`npm run
 * patch-env:<context>`; `prestart`, `prebuild` and `prebuild:prod` already
 * run it). Edit the env files instead.
 */
import { LoggedEnvironment } from "@decaf-ts/logging";
import type { HarnessUiEnv } from "./types";

export const Environment = LoggedEnvironment.accumulate({
  app: 'Decaf Harness',
  env: 'local',
  api: {
    host: '127.0.0.1:3080',
    protocol: 'http',
    baseUrl: '',
  },
  client: {
    apiToken: '',
    pluginUiBase: '',
    pluginAssetBase: '',
    pluginStylesheetOrigins: '',
    pluginUiDynamic: true,
    i18nEnabled: true,
  },
} as HarnessUiEnv);
