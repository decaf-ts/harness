/**
 * @module agent/components/chat-skill-row/theme
 * @description Visual slots of the chat skill row component.
 * @summary Holds the interface and the class map that belong only to the skill row: the row
 * surface, the disclosure trigger and its label, separator, name/summary and chevron, the
 * running highlight, the error name, the visually hidden status text, and the bounded
 * instructions card with its header and scrolling body. Every colour utility takes its colour
 * from a `var(--dcf-harness-*)` token, which flips with the theme by itself; the `state` left
 * accents are keyed by {@link SkillRowView}['state'] so the declared view-state union stays
 * compile-checked.
 */
import type { SkillRowView } from './skill-row.model';

/** Layout and type shared by the name and error-summary variants of the summary span. */
const summaryBase =
  'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-[length:calc(var(--dcf-font-size)*12.48/14)]';

/** Layout, padding and type shared by the body and error-body variants of the instructions text. */
const bodyBase =
  'm-0 max-h-72 min-h-0 flex-1 overflow-auto whitespace-pre-wrap break-words px-3 pt-2.5 pb-3 font-mono text-[length:calc(var(--dcf-font-size)*11.84/14)] leading-[1.45]';

/**
 * @description Class map describing the visual contract of the chat skill row.
 * @summary Every slot is a plain Tailwind class string; element selection uses `data-slot`
 * attributes. Colours come from `var(--dcf-harness-*)` tokens, so light and dark follow the
 * active palette; the running highlight uses `animate-pulse` with `motion-reduce:animate-none`.
 * The left border accent lives in `state`, merged onto the root from the derived view state.
 * @property {string} root - Root row classes (border, surface, radius and text colour).
 * @property {string} trigger - Disclosure trigger button classes (layout, focus ring and cursor).
 * @property {string} label - Leading "Skill" label classes (strong text).
 * @property {string} separator - Separator dot classes.
 * @property {string} name - Skill name summary classes (monospace, single-line ellipsis).
 * @property {string} nameError - Error summary classes; replaces `name` in the error state.
 * @property {string} highlight - Running highlight classes (animated, reduced-motion aware).
 * @property {string} status - Visually hidden state text classes.
 * @property {string} chevron - Disclosure chevron classes.
 * @property {string} instructions - Instructions card classes (bounded height, clipped overflow).
 * @property {string} instructionsHeader - Instructions card header classes.
 * @property {string} body - Instructions body classes (bounded height, scrollable).
 * @property {string} bodyError - Instructions body classes in the error state; replaces `body`.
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
  readonly nameError: string;
  readonly highlight: string;
  readonly status: string;
  readonly chevron: string;
  readonly instructions: string;
  readonly instructionsHeader: string;
  readonly body: string;
  readonly bodyError: string;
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
  root: 'dcf-chat-skill-row flex min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg-muted)]',
  trigger:
    'flex w-full cursor-pointer items-center gap-1.5 border-0 bg-[var(--dcf-harness-bg)] px-2.5 py-1.5 text-left text-[length:calc(var(--dcf-font-size)*12.8/14)] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-default',
  label: 'shrink-0 font-semibold text-[var(--dcf-harness-fg)]',
  separator: 'shrink-0 opacity-50',
  name: `${summaryBase} text-[var(--dcf-harness-fg)]`,
  nameError: `${summaryBase} text-[var(--dcf-harness-color-text-danger)]`,
  highlight: 'animate-pulse motion-reduce:animate-none',
  status: 'sr-only',
  chevron: 'shrink-0',
  instructions:
    'flex max-h-[260px] flex-col overflow-hidden border-t border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)]',
  instructionsHeader:
    'flex-none border-b border-[var(--dcf-harness-color-border)] px-3 py-2 text-[length:calc(var(--dcf-font-size)*11/14)] font-medium uppercase tracking-[0.04em] text-[var(--dcf-harness-fg-muted)]',
  body: `${bodyBase} text-[var(--dcf-harness-fg-muted)]`,
  bodyError: `${bodyBase} text-[var(--dcf-harness-color-text-danger)]`,
  state: {
    running: 'border-l-4 border-l-[var(--dcf-harness-color-primary)]',
    ok: 'border-l-4 border-l-[var(--dcf-harness-color-success)]',
    error: 'border-l-4 border-l-[var(--dcf-harness-color-danger)]',
    stopped: 'border-l-4 border-l-[var(--dcf-harness-color-border)]',
  },
} as const satisfies IChatSkillRowTheme;
