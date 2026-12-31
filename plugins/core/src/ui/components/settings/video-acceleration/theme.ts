/**
 * @module harness-core/ui/components/settings/video-acceleration/theme
 * @description Tailwind class map of the desktop video acceleration row and its confirmation.
 */

/**
 * @description Tailwind class slots rendered by {@link DcfHarnessSettingsVideoAccelerationComponent}
 * @property {string} root - Row container: the switch stays on the right of the settings item.
 * @property {string} error - Save or restart failure under the switch.
 * @property {string} modalText - Confirmation message inside the harness modal.
 * @interface IHarnessSettingsVideoAccelerationTheme
 * @memberOf module:harness-core/ui/components/settings/video-acceleration/theme
 */
export interface IHarnessSettingsVideoAccelerationTheme {
  readonly root: string;
  readonly error: string;
  readonly modalText: string;
}

/**
 * @description Theme of the desktop video acceleration row
 * @const harnessSettingsVideoAccelerationTheme
 * @type {IHarnessSettingsVideoAccelerationTheme}
 * @memberOf module:harness-core/ui/components/settings/video-acceleration/theme
 */
export const harnessSettingsVideoAccelerationTheme = {
  root: "flex min-w-0 flex-col items-end gap-2",
  error:
    "m-0 text-sm leading-[calc(var(--dcf-font-size)*20/14)] text-error-600 dark:text-error-400",
  modalText: "m-0",
} as const satisfies IHarnessSettingsVideoAccelerationTheme;
