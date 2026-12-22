/**
 * @module harness-ui/modal/harness-modal/theme
 * @description Tailwind class slots of the shared harness modal.
 * @summary Holds the constants and interfaces that belong only to {@link DcfHarnessModalComponent}.
 * Buttons are styled by the `@decaf-ts/for-angular` kit through their own props; the overlay and
 * surface colours come from the harness tokens (`var(--dcf-harness-*)`), which flip under
 * `.dcf-palette-dark`, exactly as in `harnessNewWorkspaceDialogTheme`.
 */

/**
 * @description Tailwind class slots rendered by the modal.
 * @property {string} overlay - Full-viewport scrim in the top layer that centres the dialog.
 * @property {string} overlayBlur - Blur of the page behind the scrim, on unless `backdropBlur` is `false`.
 * @property {string} dialog - Dialog surface: column layout and elevated colours.
 * @property {string} header - Header row: heading on the start side, controls on the end side.
 * @property {string} heading - Growing cell that holds the title.
 * @property {string} title - Dialog heading typography.
 * @property {string} controls - Header controls row.
 * @property {string} iconButton - Square box of the built-in icon-only buttons.
 * @interface IHarnessModalTheme
 * @memberOf module:harness-ui/modal/harness-modal/theme
 */
export interface IHarnessModalTheme {
  readonly overlay: string;
  readonly overlayBlur: string;
  readonly dialog: string;
  readonly header: string;
  readonly heading: string;
  readonly title: string;
  readonly controls: string;
  readonly iconButton: string;
}

/**
 * @description Tailwind classes consumed by the modal template.
 * @summary The overlay resets the UA `[popover]` box (`m-0 size-full max-h-none max-w-none border-0`)
 * so the top-layer scrim covers the whole viewport.
 * @const harnessModalTheme
 * @type {IHarnessModalTheme}
 * @memberOf module:harness-ui/modal/harness-modal/theme
 */
export const harnessModalTheme = {
  overlay:
    'fixed inset-0 z-[1000] m-0 flex size-full max-h-none max-w-none items-center justify-center border-0 bg-[var(--dcf-harness-alias-surface-scrim)] p-4',
  overlayBlur: 'backdrop-blur-sm',
  dialog:
    'relative flex max-h-full w-full max-w-lg flex-col gap-4 overflow-hidden rounded-xl border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] p-5 text-[var(--dcf-harness-fg)] shadow-2xl outline-none',
  header: 'flex shrink-0 items-start justify-between gap-3',
  heading: 'min-w-0 flex-1',
  title: 'm-0 text-lg font-semibold wrap-break-word',
  controls: 'flex shrink-0 items-center gap-1',
  iconButton: 'aspect-square px-0!',
} as const satisfies IHarnessModalTheme;
