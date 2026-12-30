/**
 * @module harness-core/ui/components/harness-modal-section/theme
 * @description Tailwind class slots of the harness modal section.
 * @summary Holds the constants and interfaces that belong only to
 * {@link DcfHarnessModalSectionComponent}. Layout only: colours come from the dialog around it.
 */

/**
 * @description Tailwind class slots rendered by the modal section.
 * @property {string} section - Content block: wraps long lines and scrolls only vertically.
 * @interface IHarnessModalSectionTheme
 * @memberOf module:harness-core/ui/components/harness-modal-section/theme
 */
export interface IHarnessModalSectionTheme {
  readonly section: string;
}

/**
 * @description Tailwind classes consumed by the modal section template.
 * @const harnessModalSectionTheme
 * @type {IHarnessModalSectionTheme}
 * @memberOf module:harness-core/ui/components/harness-modal-section/theme
 */
export const harnessModalSectionTheme = {
  section: 'min-w-0 overflow-x-hidden overflow-y-auto text-sm wrap-anywhere',
} as const satisfies IHarnessModalSectionTheme;
