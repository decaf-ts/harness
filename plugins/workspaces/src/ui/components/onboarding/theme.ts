/**
 * @module harness-workspaces/ui/components/onboarding/theme
 * @description Tailwind class slots of the first-workspace onboarding step.
 * @summary Controls (inputs, select, buttons) are styled by the `@decaf-ts/for-angular` kit
 * through their own props, so this map carries only the layout utilities of the step content.
 */

/**
 * @description Tailwind class slots rendered by the onboarding workspace step.
 * @property {string} content - Column of the step content.
 * @property {string} field - Folder field column: label, folder row and error.
 * @property {string} folderRow - Folder input row with its Choose button.
 * @property {string} folderInput - Growing folder input cell.
 * @property {string} row - Name and approval mode side by side, one column below 640.
 * @property {string} cell - One cell of the row.
 * @property {string} modeDescription - Text of the chosen approval mode under the select.
 * @property {string} helper - Muted helper line under the work folder field.
 * @property {string} button - `normal-case!` for the Choose button, which the kit capitalises on every word.
 * @interface IOnboardingTheme
 * @memberOf module:harness-workspaces/ui/components/onboarding/theme
 */
export interface IOnboardingTheme {
  readonly content: string;
  readonly field: string;
  readonly folderRow: string;
  readonly folderInput: string;
  readonly row: string;
  readonly cell: string;
  readonly modeDescription: string;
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
  row: 'grid grid-cols-1 gap-4 sm:grid-cols-2',
  cell: 'min-w-0',
  modeDescription: 'm-0 mt-1 text-xs text-gray-500 dark:text-gray-400',
  helper: 'm-0 mt-1 text-xs text-gray-500 dark:text-gray-400',
  button: 'normal-case!',
} as const satisfies IOnboardingTheme;
