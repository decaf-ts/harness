/**
 * @module harness-core/ui/shell
 * @description What the application and the plugins need from the core plugin at start
 * (`@decaf-ts/harness-core/ui/shell`).
 * @summary The full entry (`/ui`) carries the settings components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { HarnessPlugin } from "./plugin/plugin";
export { HARNESS_EDITOR_LANGUAGES, PLAIN_LANGUAGES } from "./components/text-editor/languages";
export type { HarnessEditorLanguages } from "./components/text-editor/languages";
export type {
  HarnessPluginApi,
  HarnessPluginConnection,
  HarnessPluginOptions,
  HarnessPluginSettings,
  SettingsGroup,
  SettingsSection,
  WarmRead,
} from "./plugin/plugin";
export type {
  HarnessShortcutBinding,
  HarnessShortcutDefaults,
  HarnessShortcutDefinition,
  HarnessShortcutEditResult,
  HarnessShortcutModifier,
  HarnessShortcutPlatform,
  HarnessShortcutRow,
  HarnessShortcuts,
} from "./shortcuts";
export { HARNESS_SHORTCUTS, shortcutDefaults } from "./shortcuts";
export { registerPanelSlots, registerPluginPanels } from "./plugin/panels";
export type { PanelSlots, PluginPanel, PluginPanelClass } from "./plugin/panels";
export { provideHarnessPlugins } from "./plugin/provide";
export { HARNESS_PAGE_TRANSITION_MS, harnessPageTransition, provideHarnessPageTransition } from "./provide";
export type { HarnessPageTransitionOptions } from "./provide";
export { activePluginWarmers, clearPluginWarmer, setPluginWarmer } from "./plugin/warm";
export { activePluginsKnown } from "./plugin/plugin-activity";
export { DcfHarnessConnectionService, HARNESS_READS, HARNESS_UPDATES } from "./connection/connection.service";
export type { HarnessUpdates } from "./connection/connection.service";
export { ReadCache } from "./connection/ReadCache";
export type { ReadCacheOptions } from "./connection/ReadCache";
export {
  DcfHarnessNoticesService,
  applyPluginStatuses,
  NOTICE_DEBOUNCE_MS,
  NOTICE_DEBOUNCE_MAX_MS,
} from "./services/notices.service";
export type {
  HarnessPluginOnboardingText,
  HarnessPluginOnboardingView,
  HarnessPluginStatusView,
  HarnessSettingsSectionView,
} from "./services/notices.service";
export { CorePlugin } from "./plugin";
export {
  ONBOARDING_STEP_SLOT,
  onboardingStepOf,
  onboardingStepPanels,
  onboardingSteps,
  onboardingStepsOf,
  registerOnboardingStep,
} from "./onboarding";
export { DcfHarnessOnboardingService } from "./onboarding/onboarding.service";
export { OnboardingStepScope } from "./onboarding/step-scope";
export type { OnboardingScopedService } from "./onboarding/step-scope";
export { OnboardingStepState, onboardingFailedError } from "./onboarding/step-state";
export type { OnboardingFieldError } from "./onboarding/step-state";
export type {
  OnboardingStep,
  OnboardingStepAction,
  OnboardingStepHooks,
  OnboardingStepProps,
  OnboardingStepStatus,
} from "./onboarding";
export { generalSettingsValues } from "../shared/settings";
export type { GeneralSettingsField, GeneralSettingsValues } from "../shared/settings";
export { AccountSignInForm } from "../shared/models/AccountSignInForm";
export { AccountTokenForm } from "../shared/models/AccountTokenForm";
export { AUTH_SESSION_TIMEOUT_MS, DcfHarnessAuthService, HARNESS_AUTH_APP, HARNESS_AUTH_RECHECK } from "./services/auth.service";
export type { HarnessAuthApp, HarnessAuthState, HarnessAuthTokenStore } from "./services/auth.service";
export {
  ACCOUNT_SIGN_IN_ERROR_EVENT,
  ACCOUNT_SIGN_IN_HANDLERS,
  ACCOUNT_TOKEN_ERROR_EVENT,
  ACCOUNT_TOKEN_HANDLERS,
  SignInHandler,
  SignInTokenHandler,
  changeAccountPassword,
  createAccount,
  signOutAccount,
} from "./handlers/account.handler";
export type { SignInErrorKind } from "./handlers/account.handler";
export type {
  HarnessAccountTokenView,
  HarnessAuthAccountView,
  HarnessAuthLogoutView,
  HarnessAuthSessionView,
  HarnessAuthUsernameView,
  HarnessTokenLoginView,
} from "./api/harness-api.service";
