/**
 * @module harness-hooks/ui
 * @description Client entry of the hooks plugin (`@decaf-ts/harness-hooks/ui`).
 * @summary Exports the Hooks settings component, the default HTTP client, the
 * injection token and helper that replace it, and the shared contracts.
 */
export { DcfHarnessHooksSettingsComponent } from "./components/harness-hooks-settings/harness-hooks-settings.component";
export {
  HarnessHooksClientError,
  HarnessHooksHttpError,
  HooksSettingsClient,
  HOOKS_PLUGIN_ID,
  HOOKS_PLUGIN_PACKAGE,
} from "./transport/hooks-settings.client";
export type { HooksSettingsClientOptions } from "./transport/hooks-settings.client";
export {
  HOOKS_SETTINGS_TRANSPORT,
  provideHooksSettingsTransport,
} from "./transport/hooks-settings.transport";
export type {
  HookDecision,
  HookDialect,
  HookOutput,
  HookPluginStatus,
  HookSourceConfig,
  HookSourceScope,
  HookSourceStatus,
  HookSourceView,
  HookSourcesResponse,
  HookTrustRequest,
  HookTrustResponse,
  HookUntrustRequest,
  HooksSettings,
  HooksSettingsTransport,
} from "../shared/contracts";
