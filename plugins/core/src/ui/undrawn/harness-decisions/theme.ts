/**
 * @module harness-ui/chat/harness-decisions/theme
 * @description Tailwind class slots of the harness decision cards.
 * @summary Holds the class strings rendered by
 * {@link HarnessDecisionsComponent}. Every slot is a plain Tailwind class string; a
 * class that changes between palettes carries its `dark:` counterpart in the same
 * string, and every colour comes from the library palette.
 */
import type { HarnessDecision } from './harness-decisions.component';

/**
 * @description Tailwind class slots rendered by the decision cards.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); there is no off-palette hex. The three keyed maps cover every
 * rendered decision kind (`question`, `approval`), status tone (`pass`, `fail`) and card
 * status accent (all five statuses).
 * @property {string} root - Root column flow, width and centering.
 * @property {string} header - Header row holding the title and count.
 * @property {string} title - Uppercase section title.
 * @property {string} count - Decision count badge.
 * @property {string} card - One decision card surface, border and left accent width.
 * @property {string} cardHead - Card head row (kind, header, status).
 * @property {string} kind - Kind badge base (padding, radius, typography).
 * @property {Readonly<Record<HarnessDecision['kind'], string>>} kindTone - Kind badge tone per decision kind.
 * @property {string} headerText - Optional decision header text.
 * @property {string} status - Status pill base (padding, radius, typography).
 * @property {Readonly<Record<'pass' | 'fail', string>>} statusTone - Status pill text tone per outcome.
 * @property {Readonly<Record<HarnessDecision['status'], string>>} accent - Card left border accent per status.
 * @property {string} question - Question paragraph.
 * @property {string} options - Option list reset.
 * @property {string} option - One default option button: full surface, hover and focus ring.
 * @property {string} optionChosen - Chosen option, a COMPLETE alternative to `option` (never
 * appended to it) so no background or border utility competes in the cascade.
 * @property {string} optionRecommended - Recommended option inset ring; appended to `option` or
 * `optionChosen` because it paints a different property.
 * @property {string} optionIndex - A/B/C badge base, the complete default badge.
 * @property {string} optionIndexActive - A/B/C badge of a chosen or recommended option, a COMPLETE
 * alternative to `optionIndex` (never appended to it) so its dark background and text tone win.
 * @property {string} optionContent - Option text column.
 * @property {string} optionLabel - Option label row.
 * @property {string} recommendation - Recommendation badge.
 * @property {string} consequence - Option consequence text.
 * @property {string} estimate - Option estimate text.
 * @property {string} actions - Pending action row.
 * @property {string} button - Discuss action button.
 * @property {string} chosen - Chosen line of a settled decision.
 * @property {string} chosenBy - Deciding actor inside the chosen line.
 * @property {string} empty - Empty state.
 * @interface IHarnessDecisionsTheme
 * @memberOf module:harness-ui/chat/harness-decisions/theme
 */
export interface IHarnessDecisionsTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly count: string;
  readonly card: string;
  readonly cardHead: string;
  readonly kind: string;
  readonly kindTone: Readonly<Record<HarnessDecision['kind'], string>>;
  readonly headerText: string;
  readonly status: string;
  readonly statusTone: Readonly<Record<'pass' | 'fail', string>>;
  readonly accent: Readonly<Record<HarnessDecision['status'], string>>;
  readonly question: string;
  readonly options: string;
  readonly option: string;
  readonly optionChosen: string;
  readonly optionRecommended: string;
  readonly optionIndex: string;
  readonly optionIndexActive: string;
  readonly optionContent: string;
  readonly optionLabel: string;
  readonly recommendation: string;
  readonly consequence: string;
  readonly estimate: string;
  readonly actions: string;
  readonly button: string;
  readonly chosen: string;
  readonly chosenBy: string;
  readonly empty: string;
}

/**
 * @description Theme of the decision cards.
 * @summary `as const satisfies` keeps the class strings literal while the compiler
 * enforces that every slot of {@link IHarnessDecisionsTheme} and every key of its maps
 * is covered. The root keeps the stable non-BEM `dcf-harness-decisions` selector; the
 * state variants are complete class strings selected by the template.
 * @const harnessDecisionsTheme
 * @type {IHarnessDecisionsTheme}
 * @memberOf module:harness-ui/chat/harness-decisions/theme
 */
export const harnessDecisionsTheme = {
  root: 'dcf-harness-decisions mx-auto flex w-full max-w-[820px] flex-col gap-2',
  header: 'flex items-center gap-2',
  title:
    'm-0 text-xs font-bold tracking-[0.03em] text-[var(--dcf-harness-fg-muted)] uppercase',
  count:
    'rounded-full bg-[var(--dcf-harness-bg-2)] px-[7px] text-[length:calc(var(--dcf-font-size)*10.5/14)] tabular-nums text-[var(--dcf-harness-fg-muted)]',
  card:
    'rounded-[10px] border border-l-[3px] border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg)] px-3 py-2.5 text-[var(--dcf-harness-fg)]',
  cardHead: 'flex items-center gap-1.5',
  kind: 'rounded-[5px] px-[7px] text-[length:calc(var(--dcf-font-size)*9.5/14)] font-bold uppercase',
  kindTone: {
    question: 'bg-[var(--dcf-harness-interactive-active)] text-[var(--dcf-harness-fg)]',
    approval: 'bg-[var(--dcf-harness-bg-2)] text-[var(--dcf-harness-color-warning)]',
  },
  headerText: 'text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  status:
    'ml-auto rounded-[5px] bg-[var(--dcf-harness-bg-2)] px-[7px] text-[length:calc(var(--dcf-font-size)*9.5/14)] font-[650] uppercase',
  statusTone: {
    pass: 'text-[var(--dcf-harness-color-text-success)]',
    fail: 'text-[var(--dcf-harness-color-text-danger)]',
  },
  accent: {
    pending: 'border-l-[var(--dcf-harness-color-primary)]',
    answered: 'border-l-[var(--dcf-harness-color-success)]',
    approved: 'border-l-[var(--dcf-harness-color-success)]',
    rejected: 'border-l-[var(--dcf-harness-color-danger)]',
    cancelled: 'border-l-[var(--dcf-harness-color-danger)]',
  },
  question:
    'my-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold leading-[1.4] text-[var(--dcf-harness-fg)]',
  options: 'm-0 flex list-none flex-col gap-1.5 p-0',
  option:
    'flex w-full cursor-pointer items-start gap-2 rounded-lg border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 py-[7px] text-left text-[var(--dcf-harness-fg)] hover:border-[var(--dcf-harness-color-primary)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-default disabled:opacity-70',
  optionChosen:
    'flex w-full cursor-pointer items-start gap-2 rounded-lg border border-[var(--dcf-harness-color-success)] bg-[var(--dcf-harness-bg-2)] px-2.5 py-[7px] text-left text-[var(--dcf-harness-fg)] hover:border-[var(--dcf-harness-color-success)] hover:bg-[var(--dcf-harness-bg-2)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)] disabled:cursor-default disabled:opacity-70',
  optionRecommended:
    'inset-ring-1 inset-ring-[var(--dcf-harness-alias-border-focus)]',
  optionIndex:
    'grid h-5 w-5 flex-none place-items-center rounded-[5px] bg-[var(--dcf-harness-bg-2)] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-bold text-[var(--dcf-harness-fg-muted)]',
  optionIndexActive:
    'grid h-5 w-5 flex-none place-items-center rounded-[5px] bg-[var(--dcf-harness-color-primary)] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-bold text-[var(--dcf-harness-color-primary-contrast)]',
  optionContent: 'flex min-w-0 flex-1 flex-col gap-0.5',
  optionLabel: 'flex items-center gap-1.5 text-xs font-semibold',
  recommendation:
    'rounded-[5px] bg-[var(--dcf-harness-interactive-active)] px-1.5 text-[length:calc(var(--dcf-font-size)*9/14)] font-bold text-[var(--dcf-harness-fg)] uppercase',
  consequence: 'text-[length:calc(var(--dcf-font-size)*10.5/14)] text-[var(--dcf-harness-fg-muted)]',
  estimate: 'font-mono text-[length:calc(var(--dcf-font-size)*10/14)] text-[var(--dcf-harness-fg-muted)]',
  actions: 'mt-2 flex gap-2',
  button:
    'h-[26px] cursor-pointer rounded-[7px] border border-[var(--dcf-harness-color-border)] bg-transparent px-2.5 text-[length:calc(var(--dcf-font-size)*11.5/14)] text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-alias-border-focus)]',
  chosen: 'mt-2 mb-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg-muted)]',
  chosenBy: 'text-[var(--dcf-harness-fg-muted)]',
  empty:
    'rounded-lg p-2.5 text-center text-[length:calc(var(--dcf-font-size)*11.5/14)] text-[var(--dcf-harness-fg-muted)]',
} as const satisfies IHarnessDecisionsTheme;
