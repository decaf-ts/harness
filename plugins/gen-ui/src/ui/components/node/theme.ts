/**
 * @module harness-genui/ui/components/node/theme
 * @description Tailwind class slots of the GenUI node renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiNodeComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`, `primary-*`,
 * `secondary-light-*`, `success-*`, `warning-*` and `error-*`; the code and diff blocks keep the neutral,
 * green and red surfaces they had): muted text uses the AA-safe
 * `text-gray-500 dark:text-gray-400` pairing on neutral surfaces, `text-gray-600 dark:text-gray-400`
 * on the muted tone slot (`textTones.muted`), `text-gray-600 dark:text-gray-300`
 * on the accent-tinted hero panel (`heroSubtitle`; dark gray-300 passes on page/card/flat/nested
 * tints) and full-contrast inherited ink
 * on tinted block cells (`blocksCellSub`); surfaces use `bg-white dark:bg-white/[0.03]` and
 * borders use `border-gray-200 dark:border-gray-700`. The keyed records paint the states the
 * renderer derives (text size/tone, card tone, block cell variant/tone, table cell type, step
 * state, quiz outcome and button tone); the modifier slots repeat their base classes so one
 * class binding renders the whole element.
 */

import type { IArtifactDiffTheme, IChatCodeBlockTheme } from '@decaf-ts/harness-core/ui';
import { terminalClasses } from '../../helpers/terminal-classes';

/**
 * @description Text size keys of a `text` node.
 * @typedef {('display'|'h1'|'h2'|'h3'|'muted'|'caption'|'body')} GenuiNodeTextSize
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeTextSize = 'display' | 'h1' | 'h2' | 'h3' | 'muted' | 'caption' | 'body';

/**
 * @description Text colour keys of a `text` node tone.
 * @typedef {('muted'|'danger'|'success'|'warning'|'info')} GenuiNodeTextTone
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeTextTone = 'muted' | 'danger' | 'success' | 'warning' | 'info';

/**
 * @description Card tone keys that paint a coloured border.
 * @typedef {('info'|'success'|'warning'|'danger')} GenuiNodeCardTone
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeCardTone = 'info' | 'success' | 'warning' | 'danger';

/**
 * @description Button tone keys of `button` and `entity-card` action nodes.
 * @typedef {('primary'|'danger'|'success'|'ghost')} GenuiNodeButtonTone
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeButtonTone = 'primary' | 'danger' | 'success' | 'ghost';

/**
 * @description Block cell background keys (row variant plus cell tone).
 * @typedef {('fill'|'outline'|'plain'|'accent'|'success'|'warning'|'danger')} GenuiNodeBlockBg
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeBlockBg = 'fill' | 'outline' | 'plain' | 'accent' | 'success' | 'warning' | 'danger';

/**
 * @description Steps node item state keys.
 * @typedef {('done'|'current'|'todo')} GenuiNodeStepState
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export type GenuiNodeStepState = 'done' | 'current' | 'todo';

/**
 * @description Tailwind class slots rendered by the node renderer.
 * @summary Modifier slots (`root` gated state, button sizes/tones, card flat/tone sets, table cell
 * variants, block cell backgrounds, quiz option states and step dot states) are complete class
 * sets so one binding paints the whole element and no two colour utilities compete. The root keeps
 * the non-BEM `dcf-genui-node` hook; state travels through `data-*` and ARIA attributes.
 * @property {string} root - Root wrapper layout, relative positioning and gated state.
 * @property {string} gate - Gated (disabled) node reason line.
 * @property {string} fallback - Unknown-type fallback line.
 * @property {string} empty - Empty-state line (table, chart, image and media failures).
 * @property {string} srOnly - Visually hidden accessible label or caption.
 * @property {string} field - Field column holding one label and control.
 * @property {string} fieldLabel - Field label typography.
 * @property {string} fieldRange - Two-date range row.
 * @property {string} fieldOutput - Slider value readout.
 * @property {string} text - Base text paragraph rhythm.
 * @property {Readonly<Record<GenuiNodeTextSize, string>>} textSizes - Typography per text size.
 * @property {string} textMuted - Muted text colour used by muted/caption sizes.
 * @property {Readonly<Record<GenuiNodeTextTone, string>>} textTones - Text colour per tone.
 * @property {Readonly<Record<'center'|'right', string>>} textAlign - Text alignment utilities.
 * @property {string} textMono - Monospace font utility.
 * @property {string} row - Horizontal flex row.
 * @property {string} rowWrap - Wrapping row modifier.
 * @property {Readonly<Record<'start'|'center'|'end'|'between', string>>} rowJustify - Justification per row setting.
 * @property {string} rowSpacer - Flexible spacer filling the row remainder.
 * @property {string} col - Vertical flex column.
 * @property {string} grid - CSS grid container.
 * @property {string} gridCell - Grid cell wrapper.
 * @property {string} cardFlat - Flat surface over the one of `ngx-decaf-card`.
 * @property {string} cardAccent - Border in the accent colour the spec gives, read from `--card-accent`.
 * @property {string} cardTitleWrap - Title padding given to `ngx-decaf-card`.
 * @property {Readonly<Record<GenuiNodeCardTone, string>>} cardTones - Border colour per tone over `ngx-decaf-card`.
 * @property {string} cardEyebrow - Card eyebrow typography.
 * @property {string} cardBody - Card body column.
 * @property {string} hero - Hero column, with no frame.
 * @property {string} heroLabel - Hero label typography.
 * @property {string} heroValue - Hero value typography.
 * @property {string} heroTitle - Hero title typography.
 * @property {string} heroSubtitle - Hero subtitle typography.
 * @property {string} heroDelta - Hero delta typography.
 * @property {string} spark - Full-width sparkline colour.
 * @property {string} sparkInline - Inline table sparkline colour and size.
 * @property {string} stat - Stat column layout.
 * @property {string} statLabel - Stat label typography.
 * @property {string} statValue - Stat value typography.
 * @property {string} statValueHero - Hero-size stat value typography.
 * @property {string} statDelta - Stat delta typography.
 * @property {string} progressRing - Ring progress column.
 * @property {string} progressValue - Progress value/label typography.
 * @property {string} filterCount - Line with how many entries the filter left in a table or a list.
 * @property {string} chartKeys - List of the point colours a line chart cannot paint.
 * @property {string} chartKey - One entry of that list.
 * @property {string} chartKeySwatch - Colour dot of an entry.
 * @property {string} divider - Divider row with before/after pseudo-element lines.
 * @property {string} avatar - Circular avatar surface.
 * @property {string} spacer - Vertical spacer block.
 * @property {string} arrow - Arrow column layout.
 * @property {string} arrowShaftDown - Vertical arrow shaft using the runtime length.
 * @property {string} arrowShaftRight - Horizontal arrow shaft using the runtime length.
 * @property {string} arrowLabel - Arrow label typography.
 * @property {string} blocks - Blocks figure column.
 * @property {string} blocksTitle - Blocks title/caption typography.
 * @property {string} blocksRow - Blocks row layout.
 * @property {string} blocksLabel - Blocks row label typography.
 * @property {string} blocksCells - Blocks cell group.
 * @property {string} blocksCell - One blocks cell layout.
 * @property {Readonly<Record<GenuiNodeBlockBg, string>>} blocksCellBg - Blocks cell background per variant/tone.
 * @property {string} blocksCellSub - Blocks cell subtext in the inherited full-contrast ink.
 * @property {string} list - List reset and rhythm.
 * @property {string} tableWrap - Scrollable table wrapper.
 * @property {string} tableWrapProse - Scrollable table wrapper allowing wrapped cells.
 * @property {string} tableToolbar - Table export button row.
 * @property {string} table - Table base typography.
 * @property {string} tableRow - Body row hover background, shared with its cells.
 * @property {string} tableCellBase - Shared table cell borders, padding and hover background.
 * @property {string} tableCellLeft - Left-aligned table cell.
 * @property {string} tableCellNum - Right-aligned tabular numeric cell.
 * @property {string} tableCellDelta - Right-aligned delta cell.
 * @property {string} tableCellDeltaNegative - Right-aligned negative delta cell.
 * @property {string} tableCellBadge - Compact badge cell.
 * @property {string} tableHeaderCell - Left-aligned table header cell.
 * @property {string} tableHeaderCellNum - Right-aligned table header cell of a numeric column.
 * @property {string} tableFootCell - Left-aligned table footer cell.
 * @property {string} tableFootCellNum - Right-aligned table footer cell of a numeric column.
 * @property {string} tableSortHost - Host layout of a header sort button, full width through the kit wrapper.
 * @property {string} tableSortButton - Full-width header sort button inside a column header.
 * @property {string} tableSortStart - Left alignment of a header sort button of a text column.
 * @property {string} tableSortEnd - Right alignment of a header sort button of a numeric column.
 * @property {string} tableSortMark - Active sort arrow (`▲` / `▼`) of a header sort button.
 * @property {string} tableSortIdle - Idle sort marker of a header sort button.
 * @property {string} tableGroupCell - Group header cell spanning every column.
 * @property {string} tableGroupToggle - Group header button holding chevron, label and child count.
 * @property {string} tableGroupChevron - Chevron of a group header button.
 * @property {string} tableGroupCount - Child count badge of a group header.
 * @property {string} tableGroupChild - Child row of a group; indents its first cell.
 * @property {string} tableDetailCell - Detail row cell spanning every column.
 * @property {string} tableDetailBody - Column of the detail nodes inside a detail row.
 * @property {string} tableDetailToggle - First-column button that opens and closes a row detail.
 * @property {string} tableDetailChevron - Chevron of a detail button; rotates when the detail is open.
 * @property {string} meter - Inline meter track.
 * @property {string} meterFill - Inline meter fill.
 * @property {string} ring - Inline ring value.
 * @property {string} tabsPanel - Tab panel body column.
 * @property {string} steps - Steps list reset.
 * @property {string} stepsItem - One step row (flex row, top aligned, gap between dot and text).
 * @property {string} stepsDot - Todo step dot.
 * @property {string} stepsDotDone - Done step dot.
 * @property {string} stepsDotCurrent - Current step dot.
 * @property {string} stepsTitle - Step title typography.
 * @property {string} stepsDesc - Step description typography.
 * @property {string} keyvalue - Key/value list reset.
 * @property {string} keyvalueRow - Key/value row grid.
 * @property {string} keyvalueTerm - Key term typography.
 * @property {string} keyvalueValue - Value typography.
 * @property {string} timeline - Timeline list with its rail.
 * @property {string} timelineTime - Timeline time typography.
 * @property {string} timelineTitle - Timeline title typography.
 * @property {string} timelineDesc - Timeline description typography.
 * @property {string} diff - Diff file column.
 * @property {string} diffPath - Diff path typography.
 * @property {Partial<IChatCodeBlockTheme>} codeBlock - Theme of the code blocks: a dark surface in both palettes.
 * @property {Partial<IArtifactDiffTheme>} diffBlock - Theme of the diffs.
 * @property {string} segmented - Segmented control container.
 * @property {string} segmentedOption - Inactive segmented option.
 * @property {string} segmentedActive - Active segmented option.
 * @property {string} choicesList - Choices list reset.
 * @property {string} choicesItem - Choices option button, neutral state.
 * @property {string} choicesItemSelected - Selected choices option button.
 * @property {string} choicesLabelRecommended - Recommended label suffix star.
 * @property {string} choicesHint - Choices hint text.
 * @property {string} choicesReason - Choices reason text.
 * @property {string} choicesMeta - Choices metadata text.
 * @property {string} submit - Submit row layout.
 * @property {string} submitProgress - Submit progress label typography.
 * @property {string} button - Button base layout, focus ring and disabled state.
 * @property {Readonly<Record<'default'|'small', string>>} buttonSizes - Button padding and text size per size.
 * @property {Readonly<Record<GenuiNodeButtonTone, string>>} buttonTones - Button fill, border and ink per tone.
 * @property {string} link - Link colour and underline.
 * @property {string} linkPlain - Neutral plain link text.
 * @property {string} figure - Figure column layout.
 * @property {string} image - Inline image sizing and rounding.
 * @property {string} imageAlt - Image alt caption typography.
 * @property {string} imageCaption - Image/media caption typography.
 * @property {string} imageGroup - Image group grid.
 * @property {string} compareSide - Side-by-side comparison grid.
 * @property {string} compareStack - Stacked comparison column.
 * @property {string} compareImage - Comparison panel image constraint.
 * @property {string} compareChip - Comparison panel label chip.
 * @property {string} media - Audio/video full-width rounding.
 * @property {string} entityImage - Entity card avatar image size and fitting.
 * @property {string} carouselTrack - Carousel horizontal scrolling track.
 * @property {string} carouselSlide - Carousel slide wrapper.
 * @property {string} entity - Entity card surface and row layout.
 * @property {string} entityBody - Entity card body column.
 * @property {string} entityDesc - Entity card description typography.
 * @property {string} entityActions - Entity card action row.
 * @property {string} quizQuestion - Quiz question typography.
 * @property {string} quizOptions - Quiz option list reset.
 * @property {string} quizOption - Quiz option button, neutral state.
 * @property {string} quizOptionSelected - Quiz option button, selected state.
 * @property {string} quizOptionCorrect - Quiz option button, correct state.
 * @property {string} quizOptionWrong - Quiz option button, wrong state.
 * @property {string} quizResult - Quiz result typography base.
 * @property {Readonly<Record<'default'|'correct'|'incorrect', string>>} quizResultTones - Quiz result colour per outcome.
 * @interface IGenuiNodeTheme
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export interface IGenuiNodeTheme {
  readonly root: string;
  readonly gate: string;
  readonly fallback: string;
  readonly empty: string;
  readonly srOnly: string;
  readonly field: string;
  readonly fieldLabel: string;
  readonly fieldRange: string;
  readonly fieldOutput: string;
  readonly text: string;
  readonly textSizes: Readonly<Record<GenuiNodeTextSize, string>>;
  readonly textMuted: string;
  readonly textTones: Readonly<Record<GenuiNodeTextTone, string>>;
  readonly textAlign: Readonly<Record<'center' | 'right', string>>;
  readonly textMono: string;
  readonly row: string;
  readonly rowWrap: string;
  readonly rowJustify: Readonly<Record<'start' | 'center' | 'end' | 'between', string>>;
  readonly rowSpacer: string;
  readonly col: string;
  readonly grid: string;
  readonly gridCell: string;
  readonly cardFlat: string;
  readonly cardAccent: string;
  readonly cardTitleWrap: string;
  readonly cardTones: Readonly<Record<GenuiNodeCardTone, string>>;
  readonly cardEyebrow: string;
  readonly cardBody: string;
  readonly hero: string;
  readonly heroLabel: string;
  readonly heroValue: string;
  readonly heroTitle: string;
  readonly heroSubtitle: string;
  readonly heroDelta: string;
  readonly spark: string;
  readonly sparkInline: string;
  readonly stat: string;
  readonly statLabel: string;
  readonly statValue: string;
  readonly statValueHero: string;
  readonly statDelta: string;
  readonly progressRing: string;
  readonly progressValue: string;
  readonly filterCount: string;
  readonly chartKeys: string;
  readonly chartKey: string;
  readonly chartKeySwatch: string;
  readonly divider: string;
  readonly avatar: string;
  readonly spacer: string;
  readonly arrow: string;
  readonly arrowShaftDown: string;
  readonly arrowShaftRight: string;
  readonly arrowLabel: string;
  readonly blocks: string;
  readonly blocksTitle: string;
  readonly blocksRow: string;
  readonly blocksLabel: string;
  readonly blocksCells: string;
  readonly blocksCell: string;
  readonly blocksCellBg: Readonly<Record<GenuiNodeBlockBg, string>>;
  readonly blocksCellSub: string;
  readonly list: string;
  readonly tableWrap: string;
  readonly tableWrapProse: string;
  readonly tableToolbar: string;
  readonly table: string;
  readonly tableRow: string;
  readonly tableCellBase: string;
  readonly tableCellLeft: string;
  readonly tableCellNum: string;
  readonly tableCellDelta: string;
  readonly tableCellDeltaNegative: string;
  readonly tableCellBadge: string;
  readonly tableHeaderCell: string;
  readonly tableHeaderCellNum: string;
  readonly tableFootCell: string;
  readonly tableFootCellNum: string;
  readonly tableSortHost: string;
  readonly tableSortButton: string;
  readonly tableSortStart: string;
  readonly tableSortEnd: string;
  readonly tableSortMark: string;
  readonly tableSortIdle: string;
  readonly tableGroupCell: string;
  readonly tableGroupToggle: string;
  readonly tableGroupChevron: string;
  readonly tableGroupCount: string;
  readonly tableGroupChild: string;
  readonly tableDetailCell: string;
  readonly tableDetailBody: string;
  readonly tableDetailToggle: string;
  readonly tableDetailChevron: string;
  readonly meter: string;
  readonly meterFill: string;
  readonly ring: string;
  readonly tabsPanel: string;
  readonly steps: string;
  readonly stepsItem: string;
  readonly stepsDot: string;
  readonly stepsDotDone: string;
  readonly stepsDotCurrent: string;
  readonly stepsTitle: string;
  readonly stepsDesc: string;
  readonly keyvalue: string;
  readonly keyvalueRow: string;
  readonly keyvalueTerm: string;
  readonly keyvalueValue: string;
  readonly timeline: string;
  readonly timelineTime: string;
  readonly timelineTitle: string;
  readonly timelineDesc: string;
  readonly diff: string;
  readonly diffPath: string;
  readonly codeBlock: Partial<IChatCodeBlockTheme>;
  readonly diffBlock: Partial<IArtifactDiffTheme>;
  readonly segmented: string;
  readonly segmentedOption: string;
  readonly segmentedActive: string;
  readonly choicesList: string;
  readonly choicesItem: string;
  readonly choicesItemSelected: string;
  readonly choicesLabelRecommended: string;
  readonly choicesHint: string;
  readonly choicesReason: string;
  readonly choicesMeta: string;
  readonly submit: string;
  readonly submitProgress: string;
  readonly button: string;
  readonly buttonSizes: Readonly<Record<'default' | 'small', string>>;
  readonly buttonTones: Readonly<Record<GenuiNodeButtonTone, string>>;
  readonly link: string;
  readonly linkPlain: string;
  readonly figure: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly imageCaption: string;
  readonly imageGroup: string;
  readonly compareSide: string;
  readonly compareStack: string;
  readonly compareImage: string;
  readonly compareChip: string;
  readonly media: string;
  readonly entityImage: string;
  readonly carouselTrack: string;
  readonly carouselSlide: string;
  readonly entity: string;
  readonly entityBody: string;
  readonly entityDesc: string;
  readonly entityActions: string;
  readonly quizQuestion: string;
  readonly quizOptions: string;
  readonly quizOption: string;
  readonly quizOptionSelected: string;
  readonly quizOptionCorrect: string;
  readonly quizOptionWrong: string;
  readonly quizResult: string;
  readonly quizResultTones: Readonly<Record<'default' | 'correct' | 'incorrect', string>>;
}

const TABLE_CELL_BASE =
  'border-b border-gray-200 px-2 py-1 whitespace-nowrap dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-white/5';

/**
 * @description Tailwind classes consumed by the GenUI node renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiNodeTheme} are covered. Only the root keeps the non-BEM
 * `dcf-genui-node` hook; the per-type vocabulary hooks were converted into these palette
 * utilities and the component stylesheet keeps only the host geometry.
 * @const genuiNodeTheme
 * @type {IGenuiNodeTheme}
 * @memberOf module:harness-genui/ui/components/node/theme
 */
export const genuiNodeTheme = {
  root: 'dcf-genui-node relative min-w-0 data-[gated=true]:pointer-events-none data-[gated=true]:opacity-60',
  gate: 'm-0 mb-1 text-xs text-gray-500 dark:text-gray-400',
  fallback:
    'm-0 rounded-lg border-s-[3px] border-s-warning-500 bg-gray-100 px-2 py-1.5 text-xs text-gray-600 dark:border-s-warning-400 dark:bg-white/[0.06] dark:text-gray-300',
  empty:
    'm-0 rounded-lg bg-gray-100 px-2 py-1.5 text-xs text-gray-600 dark:bg-white/[0.06] dark:text-gray-300',
  srOnly: 'sr-only',
  field: 'flex flex-col gap-[0.2rem] text-sm',
  fieldLabel: 'font-medium',
  fieldRange: 'flex gap-1.5',
  fieldOutput: 'text-xs text-gray-500 dark:text-gray-400',
  text: 'leading-normal',
  textSizes: {
    display: 'text-3xl font-bold',
    h1: 'text-2xl font-bold',
    h2: 'text-xl font-semibold',
    h3: 'text-base font-semibold',
    muted: '',
    caption: 'text-xs',
    body: '',
  },
  textMuted: 'text-gray-500 dark:text-gray-400',
  textTones: {
    muted: 'text-gray-600 dark:text-gray-400',
    danger: 'text-error-700 dark:text-error-400',
    success: 'text-success-700 dark:text-success-400',
    warning: 'text-warning-700 dark:text-warning-400',
    info: 'text-primary-700 dark:text-primary-300',
  },
  textAlign: {
    center: 'text-center',
    right: 'text-right',
  },
  textMono: 'font-mono',
  row: 'flex items-center gap-[0.6rem]',
  rowWrap: 'flex-wrap',
  rowJustify: {
    start: '',
    center: 'justify-center',
    end: 'justify-end',
    between: 'justify-between',
  },
  rowSpacer: 'flex-auto',
  col: 'flex flex-col gap-2',
  grid: 'grid gap-[0.6rem]',
  gridCell: 'min-w-0',
  cardFlat: 'bg-gray-50! dark:bg-white/[0.06]!',
  cardTones: {
    info: 'border-primary-500! dark:border-primary-400!',
    success: 'border-success-500! dark:border-success-400!',
    warning: 'border-warning-500! dark:border-warning-400!',
    danger: 'border-error-500! dark:border-error-400!',
  },
  cardAccent: 'border-(--card-accent)!',
  cardTitleWrap: 'p-3',
  cardEyebrow:
    'm-0 text-xs tracking-[0.08em] text-gray-500 uppercase dark:text-gray-400',
  cardBody: 'flex flex-col gap-2',
  hero: 'flex flex-col gap-1',
  heroLabel:
    'text-xs tracking-[0.08em] text-primary-700 uppercase dark:text-primary-300',
  heroValue: 'text-4xl leading-none font-bold',
  heroTitle: 'm-0 text-base',
  heroSubtitle: 'm-0 text-gray-600 dark:text-gray-300',
  heroDelta: 'text-xs text-success-700 dark:text-success-400',
  spark: 'h-6 w-full text-secondary-light-500 dark:text-secondary-light-400',
  sparkInline:
    'h-[18px] w-16 text-secondary-light-500 dark:text-secondary-light-400',
  stat: 'flex flex-col gap-[0.15rem]',
  statLabel: 'text-xs text-gray-500 dark:text-gray-400',
  statValue: 'text-2xl font-bold',
  statValueHero: 'text-4xl font-bold',
  statDelta: 'text-xs text-success-700 dark:text-success-400',
  progressRing: 'flex flex-col items-center gap-2',
  progressValue: 'text-xs',
  filterCount: 'm-0 mt-1 text-xs text-gray-600 empty:hidden dark:text-gray-400',
  chartKeys: 'm-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-xs text-gray-600 dark:text-gray-400',
  chartKey: 'flex items-center gap-1',
  chartKeySwatch: 'size-2 rounded-full',
  divider:
    "flex items-center gap-2 text-xs text-gray-500 before:h-px before:flex-1 before:bg-gray-200 before:content-[''] after:h-px after:flex-1 after:bg-gray-200 after:content-[''] dark:text-gray-400 dark:before:bg-gray-700 dark:after:bg-gray-700",
  avatar:
    'inline-flex h-[2.2rem] w-[2.2rem] items-center justify-center rounded-full bg-secondary-light-500 text-xs font-semibold text-white dark:bg-secondary-light-400 dark:text-gray-950',
  spacer: 'block h-2',
  arrow: 'inline-flex flex-col items-center gap-[0.15rem] text-gray-500 dark:text-gray-400',
  arrowShaftDown: 'block h-[var(--arrow-length,26px)] w-0.5 bg-current',
  arrowShaftRight: 'block h-0.5 w-[var(--arrow-length,32px)] bg-current',
  arrowLabel: 'text-xs',
  blocks: 'm-0 flex flex-col gap-1',
  blocksTitle: 'text-xs text-gray-500 dark:text-gray-400',
  blocksRow: 'flex items-stretch gap-1',
  blocksLabel: 'min-w-16 text-xs text-gray-500 dark:text-gray-400',
  blocksCells: 'flex flex-1 gap-0.5',
  blocksCell:
    'flex min-h-[1.6rem] flex-1 flex-col items-center justify-center rounded px-1 py-[0.1rem] text-xs',
  blocksCellBg: {
    fill: 'bg-primary-500/10 dark:bg-primary-400/10',
    outline:
      'border border-primary-500/35 bg-transparent dark:border-primary-400/35',
    plain: 'bg-transparent',
    accent: 'bg-primary-500/35 dark:bg-primary-400/35',
    success: 'bg-success-500/20 dark:bg-success-500/20',
    warning: 'bg-warning-500/20 dark:bg-warning-500/20',
    danger: 'bg-error-500/20 dark:bg-error-500/20',
  },
  blocksCellSub: 'text-xs',
  list: 'm-0 flex list-disc flex-col gap-[0.2rem] pl-[1.2rem]',
  tableWrap: 'overflow-x-auto',
  tableWrapProse: 'overflow-x-auto [&_td]:whitespace-normal',
  tableToolbar: 'mb-1 flex gap-1.5',
  table: 'w-full border-collapse text-sm',
  tableRow: 'hover:bg-gray-50 dark:hover:bg-white/5',
  tableCellBase: TABLE_CELL_BASE,
  tableCellLeft: `${TABLE_CELL_BASE} text-left`,
  tableCellNum: `${TABLE_CELL_BASE} text-right tabular-nums`,
  tableCellDelta: `${TABLE_CELL_BASE} text-right`,
  tableCellDeltaNegative: `${TABLE_CELL_BASE} text-right text-error-700 dark:text-error-400`,
  tableCellBadge: `${TABLE_CELL_BASE} text-left text-xs`,
  tableHeaderCell: `${TABLE_CELL_BASE} text-left`,
  tableHeaderCellNum: `${TABLE_CELL_BASE} text-right`,
  tableFootCell: `${TABLE_CELL_BASE} text-left font-semibold`,
  tableFootCellNum: `${TABLE_CELL_BASE} text-right font-semibold`,
  tableSortHost: 'flex w-full [&>div]:w-full',
  tableSortButton:
    'flex w-full cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 font-[inherit] text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  tableSortStart: 'justify-start',
  tableSortEnd: 'justify-end',
  tableSortMark: 'text-xs leading-none',
  tableSortIdle: 'h-2.5 w-2 shrink-0 text-gray-400 dark:text-gray-500',
  tableGroupCell:
    'border-b border-gray-200 bg-gray-50 px-2 py-1 text-left font-semibold dark:border-gray-700 dark:bg-white/[0.04]',
  tableGroupToggle:
    'inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 text-left font-[inherit] text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  tableGroupChevron: 'inline-block w-3 text-gray-500 dark:text-gray-400',
  tableGroupCount:
    'rounded-full bg-gray-200 px-1.5 text-xs font-normal text-gray-600 dark:bg-white/10 dark:text-gray-300',
  tableGroupChild: '[&>td:first-child]:pl-4',
  tableDetailCell:
    'border-b border-gray-200 bg-gray-50 px-3 py-2 dark:border-gray-700 dark:bg-white/[0.04]',
  tableDetailBody: 'flex flex-col gap-2',
  tableDetailToggle:
    'inline-flex cursor-pointer items-center gap-1 rounded-sm border-0 bg-transparent p-0 text-left font-[inherit] text-inherit focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  tableDetailChevron:
    'inline-block w-3 text-gray-500 transition-transform data-[open=true]:rotate-90 dark:text-gray-400',
  meter:
    'inline-block h-[0.4rem] w-16 overflow-hidden rounded-full bg-gray-200 align-middle dark:bg-gray-700',
  meterFill: 'block h-full bg-secondary-light-500 dark:bg-secondary-light-400',
  ring:
    'inline-flex h-[1.6rem] w-[1.6rem] items-center justify-center rounded-full border-2 border-secondary-light-500 text-xs dark:border-secondary-light-400',
  tabsPanel: 'flex flex-col gap-2',
  steps: 'm-0 flex list-none flex-col gap-[0.4rem] p-0',
  stepsItem: 'flex items-start gap-2',
  stepsDot: 'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-gray-300 dark:bg-gray-600',
  stepsDotDone: 'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-success-500 dark:bg-success-400',
  stepsDotCurrent:
    'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-secondary-light-500 dark:bg-secondary-light-400',
  stepsTitle: 'text-sm font-medium',
  stepsDesc: 'm-0 text-xs text-gray-500 dark:text-gray-400',
  keyvalue: 'm-0 flex flex-col gap-[0.2rem]',
  keyvalueRow: 'grid grid-cols-[minmax(6rem,30%)_1fr] gap-2',
  keyvalueTerm: 'text-xs text-gray-500 dark:text-gray-400',
  keyvalueValue: 'm-0 text-xs',
  timeline:
    'm-0 flex list-none flex-col gap-2 border-l-2 border-gray-200 pl-3 dark:border-gray-700',
  timelineTime: 'block text-xs text-gray-500 dark:text-gray-400',
  timelineTitle: 'text-sm font-medium',
  timelineDesc: 'm-0 text-xs text-gray-500 dark:text-gray-400',
  diff: 'flex flex-col gap-[0.4rem]',
  diffPath: 'font-mono text-xs',
  codeBlock: {
    root: 'm-0 min-w-0 overflow-hidden rounded-lg border border-neutral-700 bg-neutral-950 text-neutral-100 dark:border-neutral-600 dark:bg-neutral-950',
    header: 'flex min-h-10 items-center gap-2 border-b border-neutral-700 bg-neutral-900 px-3 py-1 text-neutral-300 dark:border-neutral-600 dark:bg-neutral-900',
    title: 'min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap font-mono text-xs text-neutral-100',
    copy: 'ml-auto inline-flex min-h-11 min-w-[24px] items-center justify-center gap-1 rounded-md border border-neutral-600 bg-transparent px-2 py-1 text-xs text-neutral-200 hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-400 motion-reduce:transition-none forced-colors:border-[ButtonText]',
    pre: 'm-0 max-h-96 overflow-auto p-3 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-400',
    code: 'whitespace-pre font-mono text-xs leading-6 [tab-size:2]',
    tokens: {
      plain: 'text-neutral-100',
      comment: 'italic text-gray-400',
      string: 'text-success-300',
      number: 'text-warning-300',
      keyword: 'font-semibold text-primary-300',
      literal: 'text-secondary-light-300',
      punctuation: 'text-gray-300',
    },
  },
  diffBlock: {
    root: 'min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 forced-colors:border-[CanvasText] forced-colors:bg-[Canvas] forced-colors:text-[CanvasText]',
    header: 'flex min-w-0 flex-wrap items-center gap-3 border-b border-gray-200 px-3 py-2 dark:border-gray-700 forced-colors:border-[CanvasText]',
    statAdded: 'text-green-700 dark:text-green-300 forced-colors:text-[Highlight]',
    statRemoved: 'text-red-700 dark:text-red-300 forced-colors:text-[Mark]',
    empty: 'm-0 flex items-center gap-2 px-3 py-5 text-sm text-gray-600 dark:text-gray-300 forced-colors:text-[CanvasText]',
    inline: 'max-h-[32rem] overflow-auto p-2 font-mono text-xs',
    line: 'grid min-h-6 grid-cols-[3rem_1rem_minmax(0,1fr)] gap-2 whitespace-pre-wrap break-words px-2 py-0.5',
    lineState: {
      equal: '[&>span:nth-child(2)]:hidden text-gray-700 dark:text-gray-200 forced-colors:text-[CanvasText]',
      added: '[&>span:nth-child(1)]:hidden bg-green-50 text-green-900 dark:bg-green-950 dark:text-green-100 forced-colors:bg-[Canvas] forced-colors:text-[Highlight]',
      removed: '[&>span:nth-child(2)]:hidden bg-red-50 text-red-900 dark:bg-red-950 dark:text-red-100 forced-colors:bg-[Canvas] forced-colors:text-[Mark]',
    },
    number: 'select-none text-right text-gray-500 dark:text-gray-400 forced-colors:text-[CanvasText]',
  },
  segmented:
    'inline-flex overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700',
  segmentedOption:
    'cursor-pointer border-0 bg-transparent px-2.5 py-1.5 font-[inherit] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-white dark:focus-visible:outline-primary-400',
  segmentedActive:
    'cursor-pointer border-0 bg-secondary-light-500 px-2.5 py-1.5 font-[inherit] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-secondary-light-400 dark:text-gray-950 dark:focus-visible:outline-primary-400',
  choicesList: 'm-0 flex list-none flex-col gap-[0.3rem] p-0',
  choicesItem: terminalClasses.option,
  choicesItemSelected: `${terminalClasses.option} ${terminalClasses.optionSelected}`,
  choicesLabelRecommended:
    "after:text-warning-700 after:content-['_★'] dark:after:text-warning-400",
  choicesHint: 'basis-full text-xs text-gray-500 dark:text-gray-400',
  choicesReason: 'basis-full text-xs text-error-700 dark:text-error-400',
  choicesMeta: 'ml-auto text-xs text-primary-700 dark:text-primary-300',
  submit: 'flex items-center gap-2',
  submitProgress: 'text-xs text-gray-500 dark:text-gray-400',
  button:
    'cursor-pointer rounded-lg font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:outline-primary-400',
  buttonSizes: {
    default: 'px-3 py-[0.4rem]',
    small: 'px-2 py-[0.2rem] text-xs',
  },
  buttonTones: {
    primary:
      'bg-secondary-light-500 text-white dark:bg-secondary-light-400 dark:text-gray-950',
    danger: 'bg-error-600 text-white dark:bg-error-500 dark:text-gray-950',
    success: 'bg-success-700 text-white dark:bg-success-500 dark:text-gray-950',
    ghost:
      'border border-gray-200 bg-transparent text-gray-900 dark:border-gray-700 dark:text-white',
  },
  link: 'text-secondary-light-700 underline dark:text-secondary-light-400',
  linkPlain: 'text-inherit no-underline',
  figure: 'm-0 flex flex-col gap-1',
  image: 'max-w-full rounded-lg',
  imageAlt: 'text-xs font-medium',
  imageCaption: 'text-xs text-gray-500 dark:text-gray-400',
  imageGroup: 'grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2',
  compareSide: 'grid grid-cols-2 gap-2',
  compareStack: 'flex flex-col gap-2',
  compareImage: 'max-h-[var(--compare-height,260px)] max-w-full rounded-lg object-contain',
  compareChip:
    'self-start rounded-full bg-primary-500/10 px-2 py-[0.05rem] text-xs dark:bg-primary-400/10',
  media: 'w-full rounded-lg',
  entityImage: 'h-[72px] w-[72px] rounded-[10px] object-cover',
  carouselTrack: 'flex gap-2 overflow-x-auto pb-1',
  carouselSlide: 'flex-none',
  entity: 'flex gap-3',
  entityBody: 'flex flex-col gap-1',
  entityDesc: 'm-0 text-xs text-gray-500 dark:text-gray-400',
  entityActions: 'flex flex-wrap gap-1.5',
  quizQuestion: 'mt-0 mb-1.5 font-semibold',
  quizOptions: 'm-0 flex list-none flex-col gap-1 p-0',
  quizOption: terminalClasses.option,
  quizOptionSelected: `${terminalClasses.option} ${terminalClasses.optionSelected}`,
  quizOptionCorrect: `${terminalClasses.option} bg-success-500/10! dark:bg-success-500/15!`,
  quizOptionWrong: `${terminalClasses.option} bg-error-500/10! dark:bg-error-500/15!`,
  quizResult: 'font-semibold',
  quizResultTones: {
    default: '',
    correct: 'text-success-700 dark:text-success-400',
    incorrect: 'text-error-700 dark:text-error-400',
  },
} as const satisfies IGenuiNodeTheme;
