/**
 * @module agent/components/chat-structured-object/theme
 * @description Visual slots of the chat structured object component.
 * @summary Holds the interface and the class map that belong only to the structured object: the
 * root surface, the header and state badge, both empty variants, the flattened rows, the waiting
 * line, the raw viewer wrapper and the commit history. Every slot is a documented Tailwind palette
 * utility with its `dark:` counterpart in the same string.
 */

/**
 * @description Class map describing the visual contract of the chat structured object.
 * @summary Every slot is a plain Tailwind class string; only the root carries the stable
 * `dcf-chat-structured-object` hook, while structure is exposed through `data-slot` attributes.
 * Palette-dependent surfaces carry their `dark:` counterparts in the same string, so light and
 * dark never drift apart. The `state` map mirrors the two viewer states (`ghost`, `committed`)
 * plus the nested-row and ghost-row tints, each kept as its own class string so the template
 * needs no extra state key.
 * @property {string} root - Root surface classes (border, radius, background and text colour).
 * @property {string} header - Header row classes (title and state badge layout, bottom border).
 * @property {string} title - Header title classes.
 * @property {string} stateLabel - State badge classes (base pill shape and muted colour).
 * @property {string} empty - Explanatory empty-state wrapper classes.
 * @property {string} emptyIcon - Empty-state icon classes (primary accent).
 * @property {string} emptyTitle - Empty-state title classes.
 * @property {string} emptyMessage - Empty-state message classes.
 * @property {string} emptyLine - Compact empty-state line classes.
 * @property {string} raw - Raw viewer wrapper classes.
 * @property {string} rows - Flattened rows list classes (scrollable, bounded height).
 * @property {string} row - One flattened row classes.
 * @property {string} key - Row key classes (monospace, muted, wrapping).
 * @property {string} value - Row value classes (monospace, flexible, wrapping).
 * @property {string} waiting - Waiting line classes shown while streaming.
 * @property {string} history - History section classes.
 * @property {string} historyTitle - History heading classes.
 * @property {string} historyList - History list classes.
 * @property {string} historyItem - History item wrapper classes.
 * @property {string} historyButton - History button classes applied through the button
 * `className` input.
 * @property {string} historyRun - History run label classes.
 * @property {string} historySummary - History summary classes (single-line ellipsis).
 * @property {string} historyTime - History timestamp classes.
 * @property {object} state - State-dependent class map.
 * @property {string} state.ghost - No extra root utility while the value streams; the ghost state
 * is exposed through the root `aria-busy` and the rows `data-state="ghost"` attributes.
 * @property {string} state.stateLabelGhost - State badge classes while the value streams.
 * @property {string} state.rowsGhost - Ghost text colour inherited by the row values.
 * @property {string} state.committed - No extra badge utility once the value is committed; the
 * badge is already `inline-flex` and the state is exposed through `data-state="committed"`.
 * @property {string} state.container - Muted colour inherited by object/array rows and their
 * values.
 * @interface IChatStructuredObjectTheme
 * @memberOf module:agent/components/chat-structured-object/theme
 */
export interface IChatStructuredObjectTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly stateLabel: string;
  readonly empty: string;
  readonly emptyIcon: string;
  readonly emptyTitle: string;
  readonly emptyMessage: string;
  readonly emptyLine: string;
  readonly raw: string;
  readonly rows: string;
  readonly row: string;
  readonly key: string;
  readonly value: string;
  readonly waiting: string;
  readonly history: string;
  readonly historyTitle: string;
  readonly historyList: string;
  readonly historyItem: string;
  readonly historyButton: string;
  readonly historyRun: string;
  readonly historySummary: string;
  readonly historyTime: string;
  readonly state: {
    readonly ghost: string;
    readonly stateLabelGhost: string;
    readonly rowsGhost: string;
    readonly committed: string;
    readonly container: string;
  };
}

/**
 * @description Concrete theme of the chat structured object component.
 * @summary Exhaustive class map consumed by the template and the `elementClass` computed value;
 * kept in sync with the {@link IChatStructuredObjectTheme} contract through
 * `as const satisfies`.
 * @const chatStructuredObjectTheme
 * @type {IChatStructuredObjectTheme}
 * @memberOf module:agent/components/chat-structured-object/theme
 */
export const chatStructuredObjectTheme = {
  root: 'dcf-chat-structured-object overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  header:
    'flex items-center gap-2 border-b border-[var(--dcf-harness-color-border)] px-3 py-2',
  title: 'm-0 text-sm font-semibold',
  stateLabel:
    'ml-auto inline-flex items-center gap-1 rounded-full border border-[var(--dcf-harness-color-border)] px-2 py-1 text-[length:calc(var(--dcf-font-size)*10.88/14)] uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  empty: 'flex items-start gap-2 p-3 text-[var(--dcf-harness-fg-muted)]',
  emptyIcon: 'shrink-0 text-[var(--dcf-harness-fg)]',
  emptyTitle: 'm-0 text-sm font-semibold text-[var(--dcf-harness-fg)]',
  emptyMessage: 'm-0 text-xs leading-[calc(var(--dcf-font-size)*20/14)]',
  emptyLine: 'm-0 p-3 text-xs text-[var(--dcf-harness-fg-muted)]',
  raw: 'block p-2',
  rows: 'm-0 max-h-96 list-none overflow-auto py-1',
  row: 'flex items-baseline gap-2 px-3 py-1 text-xs leading-[calc(var(--dcf-font-size)*20/14)]',
  key: 'min-w-24 flex-none wrap-anywhere font-mono text-[var(--dcf-harness-fg-muted)]',
  value: 'min-w-0 flex-1 wrap-anywhere font-mono',
  waiting: 'm-0 px-3 py-2 text-xs italic text-[var(--dcf-harness-fg-muted)]',
  history: 'border-t border-[var(--dcf-harness-color-border)] px-3 py-2',
  historyTitle:
    'mb-1 text-[length:calc(var(--dcf-font-size)*11.2/14)] uppercase tracking-wide text-[var(--dcf-harness-fg-muted)]',
  historyList: 'm-0 grid list-none gap-1 p-0',
  historyItem: 'min-w-0',
  historyButton:
    'flex min-h-11 min-w-[24px] w-full cursor-pointer items-baseline gap-2 rounded-md border border-transparent bg-transparent px-2 py-1 text-left text-xs hover:border-[var(--dcf-harness-color-border)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] forced-colors:border-[ButtonText]',
  historyRun: 'flex-none font-mono text-[var(--dcf-harness-fg)]',
  historySummary:
    'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-[var(--dcf-harness-fg-muted)]',
  historyTime: 'flex-none text-[length:calc(var(--dcf-font-size)*10.56/14)] text-[var(--dcf-harness-fg-muted)]',
  state: {
    ghost: '',
    stateLabelGhost:
      'border-[var(--dcf-harness-color-primary)] text-[var(--dcf-harness-fg)]',
    rowsGhost: 'text-[var(--dcf-harness-fg-muted)]',
    committed: '',
    container: 'text-[var(--dcf-harness-fg-muted)]',
  },
} as const satisfies IChatStructuredObjectTheme;
