/**
 * @module agent/components/chat-skill-row/theme
 * @description Visual slots of the chat skill row component.
 * @summary Holds the interface and the class map that belong only to the skill row: the row
 * surface, the disclosure trigger and its label, separator, name, status and chevron, the error
 * summary and the instructions disclosure with its body. Every slot is a documented Tailwind
 * palette utility with its `dark:` counterpart in the same string; the `state` left accents are
 * keyed by {@link SkillRowView}['state'] so the declared view-state union stays compile-checked.
 */
import type { SkillRowView } from './skill-row.model';

/**
 * @description Class map describing the visual contract of the chat skill row.
 * @summary Every slot is a plain Tailwind class string; element selection uses `data-slot` attributes.
 * Palette-dependent surfaces carry their `dark:` counterparts in the same string, and the
 * left border accent lives in `state`, merged onto the root from the derived view state.
 * @property {string} root - Root row classes (border, surface, radius and text colour).
 * @property {string} trigger - Disclosure trigger button classes (layout, focus ring and cursor).
 * @property {string} label - Leading "Skill" label classes (strong text).
 * @property {string} separator - Middle-dot separator classes.
 * @property {string} name - Skill name classes (monospace, single-line ellipsis).
 * @property {string} nameRunning - Extra name classes while the call is running.
 * @property {string} status - Trailing status classes (icon and state text).
 * @property {string} chevron - Disclosure chevron classes.
 * @property {string} error - Error summary classes.
 * @property {string} instructions - Instructions disclosure surface classes.
 * @property {string} instructionsError - Extra disclosure border classes in the error state.
 * @property {string} body - Instructions body classes (monospace, scrollable).
 * @property {Readonly<Record<SkillRowView['state'], string>>} state - Left accent of each
 * display state; every member of {@link SkillRowView}['state'] must be styled here.
 * @interface IChatSkillRowTheme
 * @memberOf module:agent/components/chat-skill-row/theme
 */
export interface IChatSkillRowTheme {
  readonly root: string;
  readonly trigger: string;
  readonly label: string;
  readonly separator: string;
  readonly name: string;
  readonly nameRunning: string;
  readonly status: string;
  readonly chevron: string;
  readonly error: string;
  readonly instructions: string;
  readonly instructionsError: string;
  readonly body: string;
  readonly state: Readonly<Record<SkillRowView['state'], string>>;
}

/**
 * @description Concrete theme of the chat skill row component.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every {@link SkillRowView} state is covered by `state`.
 * @const chatSkillRowTheme
 * @type {IChatSkillRowTheme}
 * @memberOf module:agent/components/chat-skill-row/theme
 */
export const chatSkillRowTheme = {
  root: 'dcf-chat-skill-row overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg-muted)]',
  trigger:
    'flex w-full cursor-pointer items-center gap-1.5 border-0 bg-transparent px-2.5 py-1.5 text-left text-[0.8rem] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-default',
  label: 'font-semibold text-[var(--dcf-harness-fg)]',
  separator: 'opacity-50',
  name: 'max-w-80 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[var(--dcf-harness-fg)]',
  nameRunning: 'opacity-75',
  status: 'ml-auto inline-flex items-center gap-1 text-[0.72rem] capitalize',
  chevron: 'shrink-0',
  error: 'm-0 px-2.5 pb-1.5 text-[0.78rem] text-[var(--dcf-harness-color-text-danger)]',
  instructions:
    'border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-2.5 py-2',
  instructionsError: 'border-t-[var(--dcf-harness-color-danger)]',
  body: 'm-0 max-h-72 overflow-auto whitespace-pre-wrap break-words font-mono text-[0.74rem] leading-[1.45]',
  state: {
    running: 'border-l-4 border-l-[var(--dcf-harness-color-primary)]',
    ok: 'border-l-4 border-l-[var(--dcf-harness-color-success)]',
    error: 'border-l-4 border-l-[var(--dcf-harness-color-danger)]',
    stopped: 'border-l-4 border-l-[var(--dcf-harness-color-border)]',
  },
} as const satisfies IChatSkillRowTheme;
