/**
 * GENERATED FILE — do not edit by hand.
 * Produced by `bin/patch-env.mjs` from the root `.env.template` and
 * env file (`npm run patch-env`; `prebuild` and `prebuild:prod` already
 * run it, and `npm start` runs it through `bin/ng-serve.mjs`). Edit the env
 * files instead.
 */
import { LoggedEnvironment } from "@decaf-ts/logging";
import type { HarnessUiEnv } from "./types";

export const Environment = LoggedEnvironment.accumulate({
  app: 'Decaf Harness',
  env: 'harness',
  api: {
    host: '127.0.0.1:3080',
    protocol: 'http',
    baseUrl: '',
  },
  client: {
    apiToken: 'Almeirim_13!',
    pluginUiBase: '',
    pluginAssetBase: '',
    pluginStylesheetOrigins: '',
    pluginUiDynamic: true,
    i18nEnabled: true,
  },
} as HarnessUiEnv);
