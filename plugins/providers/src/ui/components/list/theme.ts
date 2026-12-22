import { providersTheme } from "../../helpers/theme";

/** Class slots of the provider list. */
export interface IHarnessProvidersListTheme {
  readonly root: string;
  readonly heading: string;
  readonly list: string;
  readonly row: string;
  readonly rowMain: string;
  readonly rowTitle: string;
  readonly title: string;
  readonly badge: string;
  readonly code: string;
  readonly muted: string;
  readonly actions: string;
  readonly button: string;
  readonly buttonDanger: string;
  readonly defaultGroup: string;
  readonly input: string;
  readonly success: string;
  readonly error: string;
  readonly text: string;
  readonly pinned: string;
  readonly footer: string;
}

/** Tailwind classes of the provider list. */
export const harnessProvidersListTheme = {
  root: "dcf-harness-providers-list flex min-w-0 flex-col gap-3 text-gray-900 dark:text-white",
  heading: providersTheme.heading,
  list: "m-0 flex list-none flex-col divide-y divide-gray-200 rounded-lg border border-gray-200 p-0 dark:divide-gray-700 dark:border-gray-700",
  row: "flex min-w-0 flex-col gap-3 p-4",
  rowMain: "flex min-w-0 flex-col gap-1",
  rowTitle: "flex flex-wrap items-center gap-2",
  title: providersTheme.title,
  badge: providersTheme.badge,
  code: providersTheme.code,
  muted: providersTheme.muted,
  actions: providersTheme.actions,
  button: providersTheme.button,
  buttonDanger: providersTheme.buttonDanger,
  defaultGroup: "flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto",
  input: `${providersTheme.input} sm:w-56`,
  success: providersTheme.success,
  error: providersTheme.error,
  text: providersTheme.text,
  pinned:
    "mt-3 mb-0 flex max-h-48 list-disc flex-col gap-1 overflow-y-auto pl-5 text-sm",
  footer: providersTheme.footer,
} as const satisfies IHarnessProvidersListTheme;
