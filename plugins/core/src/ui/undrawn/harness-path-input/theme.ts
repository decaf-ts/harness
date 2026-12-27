/**
 * @module harness-core/ui/undrawn/harness-path-input/theme
 * @description Tailwind class slots and public types of the harness path input.
 * @summary Holds the constants and types that belong only to {@link DcfHarnessPathInputComponent}.
 * Inputs and buttons are styled by the `@decaf-ts/for-angular` kit through their own props; the list
 * follows the folder browser of `harnessNewWorkspaceDialogTheme` and the trail reuses
 * {@link harnessBreadcrumbTheme}. Colours come from the harness tokens (`var(--dcf-harness-*)`, which
 * flip under `.dcf-palette-dark`) or carry their `dark:` pair.
 */
import { harnessBreadcrumbTheme } from "../harness-breadcrumb/theme";

/**
 * @description What the path input picks.
 * @typedef {string} PathInputTarget
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export type PathInputTarget = "folder" | "file";

/**
 * @description Form of the written value: the absolute path, or the path relative to `startDir`.
 * @typedef {string} PathInputPickMode
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export type PathInputPickMode = "absolute" | "relative";

/**
 * @description One entry of a listed folder.
 * @property {string} name - Entry name inside the listed folder, rendered as given.
 * @property {string} type - Entry kind; an `other` entry is never shown.
 * @interface IPathInputEntry
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export interface IPathInputEntry {
  readonly name: string;
  readonly type: "file" | "directory" | "other";
}

/**
 * @description Answer of the `listEntries` source.
 * @property {string} path - Absolute path of the listed folder.
 * @property {ReadonlyArray<IPathInputEntry>} entries - Immediate children of `path`.
 * @interface IPathInputListing
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export interface IPathInputListing {
  readonly path: string;
  readonly entries: ReadonlyArray<IPathInputEntry>;
}

/**
 * @description Tailwind class slots rendered by the path input.
 * @property {string} root - Column of the field: label, input row and list.
 * @property {string} inputRow - Input with its browse and host chooser buttons; wraps when narrow.
 * @property {string} inputCell - Growing input cell inside a row.
 * @property {string} list - List frame, focused when a listing removes the focused control.
 * @property {string} header - List header: up, breadcrumb and "use this folder".
 * @property {string} upButton - Square box of the icon-only up button.
 * @property {string} trail - Breadcrumb landmark, growing inside the header.
 * @property {string} trailList - Breadcrumb levels.
 * @property {string} trailItem - One breadcrumb level.
 * @property {string} trailLink - Level that can be listed.
 * @property {string} trailText - Level above `startDir`, plain text.
 * @property {string} trailSeparator - Decorative separator between levels.
 * @property {string} hint - Loading and empty lines.
 * @property {string} error - Listing and create failure lines.
 * @property {string} rows - Entry rows with the scroll bound of the analog.
 * @property {string} rowHost - Host of a row button; lets its inner box shrink to the list width.
 * @property {string} row - Row button: start alignment and the name as given (`normal-case!` beats
 * the kit button's scoped `text-transform: capitalize`).
 * @property {string} rowName - Entry name, truncated when it does not fit.
 * @property {string} createRow - Folder-name input and create button.
 * @interface IHarnessPathInputTheme
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export interface IHarnessPathInputTheme {
  readonly root: string;
  readonly inputRow: string;
  readonly inputCell: string;
  readonly list: string;
  readonly header: string;
  readonly upButton: string;
  readonly trail: string;
  readonly trailList: string;
  readonly trailItem: string;
  readonly trailLink: string;
  readonly trailText: string;
  readonly trailSeparator: string;
  readonly hint: string;
  readonly error: string;
  readonly rows: string;
  readonly rowHost: string;
  readonly row: string;
  readonly rowName: string;
  readonly createRow: string;
}

/**
 * @description Tailwind classes consumed by the path input template.
 * @const harnessPathInputTheme
 * @type {IHarnessPathInputTheme}
 * @memberOf module:harness-core/ui/undrawn/harness-path-input/theme
 */
export const harnessPathInputTheme = {
  root: "flex min-w-0 flex-col gap-1",
  inputRow: "flex flex-wrap items-start gap-2",
  inputCell: "min-w-0 flex-[1_1_14rem]",
  list: "mt-1 flex min-w-0 flex-col gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] p-2 text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400",
  header: "flex flex-wrap items-center gap-2",
  upButton: "aspect-square px-0!",
  trail: "min-w-0 flex-[1_1_10rem]",
  trailList: harnessBreadcrumbTheme.list,
  trailItem: harnessBreadcrumbTheme.item,
  trailLink: `${harnessBreadcrumbTheme.link} min-h-6 min-w-6 justify-center normal-case`,
  trailText: "max-w-[18ch] truncate px-1 text-gray-500 dark:text-gray-400",
  trailSeparator: harnessBreadcrumbTheme.separator,
  hint: "m-0 text-sm text-[var(--dcf-harness-fg-muted)]",
  error: "m-0 text-sm wrap-break-word text-[var(--dcf-harness-color-text-danger)]",
  rows: "m-0 flex max-h-[200px] list-none flex-col gap-0.5 overflow-auto p-0.5",
  rowHost: "[&>div]:w-full [&>div]:min-w-0",
  row: "justify-start text-left normal-case!",
  rowName: "min-w-0 truncate",
  createRow: "flex flex-wrap items-center gap-2",
} as const satisfies IHarnessPathInputTheme;
