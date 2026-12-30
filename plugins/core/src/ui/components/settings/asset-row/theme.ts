/**
 * @module harness-core/ui/components/settings/asset-row/theme
 * @description Tailwind class map of the branding asset upload row.
 */

/**
 * @description Tailwind class slots rendered by {@link HarnessBrandingAssetRowComponent}.
 * @property {string} root - Row container.
 * @property {string} label - Row label.
 * @property {string} helper - Row description text.
 * @property {string} error - Upload error message.
 * @interface IHarnessBrandingAssetRowTheme
 * @memberOf module:harness-core/ui/components/settings/asset-row/theme
 */
export interface IHarnessBrandingAssetRowTheme {
  readonly root: string;
  readonly error: string;
}

/**
 * @description Theme of the branding asset upload row.
 * @const harnessBrandingAssetRowTheme
 * @type {IHarnessBrandingAssetRowTheme}
 * @memberOf module:harness-core/ui/components/settings/asset-row/theme
 */
export const harnessBrandingAssetRowTheme = {
  root: "flex min-w-0 flex-col gap-2",
  error:
    "m-0 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-error-600 dark:text-error-400",
} as const satisfies IHarnessBrandingAssetRowTheme;
