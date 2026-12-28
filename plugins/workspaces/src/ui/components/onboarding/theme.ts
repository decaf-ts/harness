/**
 * @module harness-workspaces/ui/components/onboarding/theme
 * @description Tailwind class slots of the first-workspace onboarding step.
 * @summary Controls (inputs, buttons) are styled by the `@decaf-ts/for-angular` kit through their
 * own props, so this map carries only the layout utilities of the step content. The settings step
 * reuses the slots it shares.
 */

/**
 * @description Tailwind class slots rendered by the onboarding workspace step.
 * @property {string} content - Column of the step content.
 * @property {string} field - Field column: label, control, helper and error.
 * @property {string} folderRow - Folder input row with its Choose button.
 * @property {string} folderInput - Growing folder input cell.
 * @property {string} helper - Muted helper line under a field.
 * @property {string} button - `normal-case!` for the Choose button, which the kit capitalises on every word.
 * @interface IOnboardingTheme
 * @memberOf module:harness-workspaces/ui/components/onboarding/theme
 */
export interface IOnboardingTheme {
  readonly content: string;
  readonly field: string;
  readonly folderRow: string;
  readonly folderInput: string;
  readonly helper: string;
  readonly button: string;
}

/**
 * @description Tailwind classes consumed by the onboarding workspace step template.
 * @const onboardingTheme
 * @type {IOnboardingTheme}
 * @memberOf module:harness-workspaces/ui/components/onboarding/theme
 */
export const onboardingTheme = {
  content: 'flex flex-col gap-4',
  field: 'flex flex-col',
  folderRow: 'flex items-start gap-2',
  folderInput: 'min-w-0 flex-1',
  helper: 'm-0 mt-1 text-xs text-gray-500 dark:text-gray-400',
  button: 'normal-case!',
} as const satisfies IOnboardingTheme;
