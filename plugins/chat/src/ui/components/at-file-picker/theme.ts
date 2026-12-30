/**
 * @module harness-chat/ui/components/at-file-picker/theme
 * @description Tailwind class slots of the harness `@` file picker.
 * @summary Holds the class strings rendered by {@link DcfHarnessChatAtFilePickerComponent}. Every slot is a
 * plain Tailwind class string; every colour comes from the harness theme tokens (`--dcf-harness-*`).
 */
import type { HarnessAtFileCandidate } from './at-file-picker.component';

/**
 * @description Tailwind class slots rendered by the `@` file picker.
 * @summary Colors come from the harness theme tokens (`--dcf-harness-*`); there is no
 * off-token hex. `row` and `rowActive` are complete alternatives so no hover utility competes
 * with the active wash.
 * @property {string} root - Panel surface, border, rounding, elevation, max height and transform origin.
 * @property {string} header - Header row holding the small `at-file` label.
 * @property {string} title - Small muted header label.
 * @property {string} list - Scrollable listbox reset.
 * @property {string} group - One group wrapper inside the listbox.
 * @property {string} groupHeading - Small muted heading of one group.
 * @property {string} row - Default candidate row surface and hover.
 * @property {string} rowActive - Active candidate row, a complete alternative to `row`.
 * @property {string} icon - Leading folder/file icon tone.
 * @property {string} initials - Initials badge of an agent row.
 * @property {string} agentText - Stacked name and description of an agent row.
 * @property {string} description - One-line description under an agent name.
 * @property {string} name - Candidate name text.
 * @property {string} trailing - Folder row trailing group with the Tab hint and browse button.
 * @property {string} drillHintText - Hint naming the Tab action on the highlighted folder row.
 * @property {string} drillHint - Tab keycap shown next to the hint on the highlighted folder row.
 * @property {string} drill - Browse folder button at the end of a folder row.
 * @property {string} status - Loading line.
 * @property {string} error - Error line.
 * @property {string} empty - Empty-state line.
 * @property {string} truncated - Truncated-index note.
 * @property {string} panelEnter - Enter animation class of the panel (fade plus rise from the composer).
 * @property {string} panelLeave - Leave animation class of the panel (fade out).
 * @property {string} stateEnter - Enter animation class of the loading, empty and error states.
 * @interface IHarnessAtFilePickerTheme
 * @memberOf module:harness-chat/ui/components/at-file-picker/theme
 */
export interface IHarnessAtFilePickerTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly list: string;
  readonly group: string;
  readonly groupHeading: string;
  readonly row: string;
  readonly rowActive: string;
  readonly icon: string;
  readonly initials: string;
  readonly agentText: string;
  readonly description: string;
  readonly name: string;
  readonly trailing: string;
  readonly drillHintText: string;
  readonly drillHint: string;
  readonly drill: string;
  readonly status: string;
  readonly error: string;
  readonly empty: string;
  readonly truncated: string;
  readonly panelEnter: string;
  readonly panelLeave: string;
  readonly stateEnter: string;
}

/**
 * @description Theme of the `@` file picker.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces every
 * slot of {@link IHarnessAtFilePickerTheme}.
 * @const harnessAtFilePickerTheme
 * @type {IHarnessAtFilePickerTheme}
 * @memberOf module:harness-chat/ui/components/at-file-picker/theme
 */
export const harnessAtFilePickerTheme = {
  root: 'origin-bottom flex max-h-64 w-full flex-col overflow-hidden rounded-[var(--dcf-harness-radius)] border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-color-bg-elevated)] text-[var(--dcf-harness-fg)] shadow-lg',
  header: 'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-1.5',
  title: 'text-[length:calc(var(--dcf-font-size)*11/14)] font-[650] tracking-[0.02em] text-[var(--dcf-harness-fg-muted)]',
  list: 'm-0 flex list-none flex-col overflow-y-auto p-1',
  group: 'flex flex-col',
  groupHeading:
    'px-2 pt-1.5 pb-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-[var(--dcf-harness-fg-muted)]',
  row: 'flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-fg)] transition-[background-color,transform] duration-100 ease-out hover:bg-[var(--dcf-harness-interactive-hover)]',
  rowActive:
    'flex cursor-pointer items-center gap-2 rounded-md bg-[var(--dcf-harness-interactive-active)] px-2 py-1.5 text-[length:calc(var(--dcf-font-size)*13.12/14)] text-[var(--dcf-harness-fg)] transition-[background-color,transform] duration-100 ease-out hover:bg-[var(--dcf-harness-interactive-hover)]',
  icon: 'shrink-0 text-[var(--dcf-harness-fg-muted)]',
  initials:
    'inline-flex size-6 shrink-0 items-center justify-center rounded-full border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold text-[var(--dcf-harness-fg)]',
  agentText: 'flex min-w-0 flex-1 flex-col',
  description:
    'min-w-0 truncate text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  name: 'min-w-0 truncate',
  trailing: 'ml-auto inline-flex shrink-0 items-center gap-[3px]',
  drillHintText:
    'whitespace-nowrap text-[length:calc(var(--dcf-font-size)*10/14)] leading-4 text-[var(--dcf-harness-fg-muted)]',
  drillHint:
    'inline-flex items-center rounded-sm bg-[var(--dcf-harness-interactive-hover)] px-1 text-[length:calc(var(--dcf-font-size)*10/14)] leading-4 text-[var(--dcf-harness-fg-muted)]',
  drill:
    'inline-grid size-6 shrink-0 cursor-pointer place-items-center rounded-sm border-0 bg-transparent p-0 text-[var(--dcf-harness-fg-muted)] hover:bg-[var(--dcf-harness-interactive-hover)] hover:text-[var(--dcf-harness-fg)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  status: 'm-0 px-3 py-2 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)]',
  error: 'm-0 px-3 py-2 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-color-text-danger)]',
  empty: 'm-0 px-3 py-2 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)]',
  truncated:
    'm-0 border-t border-[var(--dcf-harness-color-border)] px-3 py-1.5 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-[var(--dcf-harness-fg-muted)]',
  panelEnter: 'animate-[dcf-fade-rise_150ms_ease-out_both]',
  panelLeave: 'animate-[dcf-fade-out_100ms_ease-out_both]',
  stateEnter: 'animate-[dcf-fade-in_120ms_ease-out_both]',
} as const satisfies IHarnessAtFilePickerTheme;

/** One picker row projected from a ranked workspace entry. */
export type { HarnessAtFileCandidate };
