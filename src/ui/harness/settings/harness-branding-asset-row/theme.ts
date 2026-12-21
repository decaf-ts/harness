/**
 * @module harness-ui/settings/harness-branding-asset-row/theme
 * @description Tailwind class map of the branding asset upload row.
 */

/**
 * @description Tailwind class slots rendered by {@link HarnessBrandingAssetRowComponent}.
 * @property {string} root - Row container.
 * @property {string} label - Row label.
 * @property {string} helper - Row description text.
 * @property {string} previewRow - Current asset preview row.
 * @property {string} previewImage - Current asset preview image.
 * @property {string} removeButton - Remove asset button.
 * @property {string} error - Upload error message.
 * @interface IHarnessBrandingAssetRowTheme
 * @memberOf module:harness-ui/settings/harness-branding-asset-row/theme
 */
export interface IHarnessBrandingAssetRowTheme {
  readonly root: string;
  readonly label: string;
  readonly helper: string;
  readonly previewRow: string;
  readonly previewImage: string;
  readonly removeButton: string;
  readonly error: string;
}

/**
 * @description Theme of the branding asset upload row.
 * @const harnessBrandingAssetRowTheme
 * @type {IHarnessBrandingAssetRowTheme}
 * @memberOf module:harness-ui/settings/harness-branding-asset-row/theme
 */
export const harnessBrandingAssetRowTheme = {
  root: "flex min-w-0 flex-col gap-2",
  label: "m-0 text-sm font-medium text-gray-900 dark:text-white",
  helper: "m-0 text-xs leading-5 text-gray-500 dark:text-gray-400",
  previewRow:
    "flex items-center gap-3 rounded-lg border border-gray-200 bg-white p-2 dark:border-gray-700 dark:bg-white/[0.03]",
  previewImage: "size-10 shrink-0 rounded",
  removeButton:
    "inline-flex min-h-8 cursor-pointer items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-gray-200 dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400",
  error:
    "m-0 text-sm leading-5 text-error-600 dark:text-error-400",
} as const satisfies IHarnessBrandingAssetRowTheme;
