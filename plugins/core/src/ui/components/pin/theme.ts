/**
 * @module harness-core/ui/components/pin/theme
 * @description Classes of the PIN component.
 */
export interface IHarnessPinTheme {
  readonly root: string;
  readonly password: string;
  readonly error: string;
}

/** Tailwind classes of the PIN component. */
export const harnessPinTheme = {
  root: "flex w-full flex-col items-center gap-2",
  password: "flex w-full max-w-sm flex-col items-center gap-2",
  error: "m-0 text-sm text-error-600 dark:text-error-400",
} as const satisfies IHarnessPinTheme;
