/**
 * @module harness-ui/projects/harness-project-settings/theme
 * @description Tailwind class slots of the harness project settings section.
 * @summary Holds the class strings rendered by {@link HarnessProjectSettings}.
 * Every slot is a plain Tailwind class string; a class that changes between
 * palettes carries its `dark:` counterpart in the same string, and every colour
 * comes from the library palette. There is no off-palette hex, no `color-mix`
 * literal and no project-authored colour fallback.
 */
import { harnessSettingsCardsClass } from "@decaf-ts/harness-core/ui";

/**
 * @description Tailwind class slots rendered by the project settings section.
 * @summary The cards come from the settings kit; only the root stack and the
 * text slots belong to this component.
 * @property {string} root - Root column of the settings cards.
 * @property {string} error - Inline error text beside a field.
 * @property {string} saved - Saved status in the success tone.
 * @property {string} body - Padding of an alert or panel body inside a card.
 * @interface IHarnessProjectSettingsTheme
 * @memberOf module:harness-ui/projects/harness-project-settings/theme
 */
export interface IHarnessProjectSettingsTheme {
  readonly root: string;
  readonly error: string;
  readonly saved: string;
  readonly body: string;
}

/** @description Tailwind classes consumed by the project settings template. @const harnessProjectSettingsTheme @type {IHarnessProjectSettingsTheme} */
export const harnessProjectSettingsTheme = {
  root: harnessSettingsCardsClass,
  error: "m-0 text-[length:calc(var(--dcf-font-size)*13.12/14)] text-error-600 dark:text-error-400",
  saved: "text-[length:calc(var(--dcf-font-size)*12.8/14)] text-success-600 dark:text-success-400",
  body: "px-6 py-4",
} as const satisfies IHarnessProjectSettingsTheme;
