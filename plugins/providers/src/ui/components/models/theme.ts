import { providersTheme } from "../../helpers/theme";

/** Class slots of the Models section of the provider form. */
export interface IHarnessProvidersModelsTheme {
  readonly root: string;
  readonly header: string;
  readonly heading: string;
  readonly button: string;
  readonly list: string;
  readonly row: string;
  readonly field: string;
  readonly label: string;
  readonly input: string;
  readonly remove: string;
  readonly muted: string;
  readonly notice: string;
  readonly error: string;
}

/** Tailwind classes of the Models section. */
export const harnessProvidersModelsTheme = {
  root: "dcf-harness-providers-models flex min-w-0 flex-col gap-3",
  header: "flex flex-wrap items-center justify-between gap-2",
  heading: providersTheme.heading,
  button: providersTheme.button,
  list: "m-0 flex list-none flex-col gap-3 p-0",
  row: "grid grid-cols-1 items-end gap-2 rounded-lg border border-gray-200 p-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] dark:border-gray-700",
  field: "flex min-w-0 flex-col gap-1",
  label: providersTheme.label,
  input: providersTheme.input,
  remove: providersTheme.iconButton,
  muted: providersTheme.muted,
  notice: providersTheme.notice,
  error: providersTheme.error,
} as const satisfies IHarnessProvidersModelsTheme;
