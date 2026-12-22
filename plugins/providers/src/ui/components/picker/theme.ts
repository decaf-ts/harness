import { providersTheme } from "../../helpers/theme";

/** Class slots of the dialog that picks the models of a listing. */
export interface IHarnessProvidersPickerTheme {
  readonly root: string;
  readonly input: string;
  readonly list: string;
  readonly row: string;
  readonly checkbox: string;
  readonly name: string;
  readonly muted: string;
  readonly footer: string;
  readonly button: string;
  readonly buttonPrimary: string;
}

/** Tailwind classes of the dialog. */
export const harnessProvidersPickerTheme = {
  root: "flex flex-col gap-3 text-gray-900 dark:text-white",
  input: providersTheme.input,
  list: "m-0 flex max-h-[50vh] list-none flex-col gap-1 overflow-y-auto p-0",
  row: "flex min-h-8 flex-wrap items-center gap-2",
  checkbox: "inline-flex min-h-6 items-center gap-2 text-sm",
  name: "[overflow-wrap:anywhere]",
  muted: providersTheme.muted,
  footer: providersTheme.footer,
  button: providersTheme.button,
  buttonPrimary: providersTheme.buttonPrimary,
} as const satisfies IHarnessProvidersPickerTheme;
