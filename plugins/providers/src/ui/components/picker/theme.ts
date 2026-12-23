/** Class slots of the dialog that picks the models of a listing. */
export interface IHarnessProvidersPickerTheme {
  readonly root: string;
  /** Scrolling area of the listed models. */
  readonly list: string;
  readonly muted: string;
  readonly footer: string;
}

/** Tailwind classes of the dialog. */
export const harnessProvidersPickerTheme = {
  root: "flex flex-col gap-3 text-[var(--dcf-harness-fg)]",
  list: "max-h-[50vh] overflow-y-auto",
  muted: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  footer: "flex w-full flex-wrap items-center justify-end gap-2",
} as const satisfies IHarnessProvidersPickerTheme;
