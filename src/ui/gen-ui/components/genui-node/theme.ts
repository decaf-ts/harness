/**
 * @module gen-ui/components/genui-node/theme
 * @description Tailwind class slots of the GenUI node renderer.
 * @summary Holds the class strings rendered by {@link GenuiNodeComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`, `primary-*`,
 * `secondary-light-*`, `success-*`, `warning-*` and `error-*`): muted text uses the AA-safe
 * `text-gray-500 dark:text-gray-400` pairing on neutral surfaces, `text-gray-600 dark:text-gray-400`
 * on muted tone/icon slots (`textTones.muted`, `iconTones.muted`), `text-gray-600 dark:text-gray-300`
 * on the accent-tinted hero panel (`heroSubtitle`; dark gray-300 passes on page/card/flat/nested
 * tints) and full-contrast inherited ink
 * on tinted block cells (`blocksCellSub`); surfaces use `bg-white dark:bg-white/[0.03]` and
 * borders use `border-gray-200 dark:border-gray-700`. The keyed records paint the states the
 * renderer derives (text size/tone, card tone, block cell variant/tone, table cell type, step
 * state, quiz outcome and button tone); the modifier slots repeat their base classes so one
 * class binding renders the whole element.
 */

/**
 * @description Text size keys of a `text` node.
 * @typedef {('display'|'h1'|'h2'|'h3'|'muted'|'caption'|'body')} GenuiNodeTextSize
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export type GenuiNodeTextSize = 'display' | 'h1' | 'h2' | 'h3' | 'muted' | 'caption' | 'body';

/**
 * @description Text colour keys of a `text` node tone.
 * @typedef {('muted'|'danger'|'success'|'warning'|'info')} GenuiNodeTextTone
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export type GenuiNodeTextTone = 'muted' | 'danger' | 'success' | 'warning' | 'info';

/**
 * @description Card tone keys that paint a coloured border.
 * @typedef {('info'|'success'|'warning'|'danger')} GenuiNodeCardTone
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export type GenuiNodeCardTone = 'info' | 'success' | 'warning' | 'danger';

/**
 * @description Button tone keys of `button` and `entity-card` action nodes.
 * @typedef {('primary'|'danger'|'success'|'ghost')} GenuiNodeButtonTone
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export type GenuiNodeButtonTone = 'primary' | 'danger' | 'success' | 'ghost';

/**
 * @description Block cell background keys (row variant plus cell tone).
 * @typedef {('fill'|'outline'|'plain'|'accent'|'success'|'warning'|'danger')} GenuiNodeBlockBg
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export type GenuiNodeBlockBg = 'fill' | 'outline' | 'plain' | 'accent' | 'success' | 'warning' | 'danger';

/**
 * @description Steps node item state keys.
 * @typedef {('done'|'current'|'todo')} GenuiNodeStepState
 * @memberOf module:gen-ui/components/genui-node/theme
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
 * @property {string} card - Base card surface (border, radius, padding, column gap).
 * @property {string} cardFlat - Flat card surface replacing the base background.
 * @property {Readonly<Record<GenuiNodeCardTone, string>>} cardTones - Card border colour per tone.
 * @property {Readonly<Record<GenuiNodeCardTone, string>>} cardFlatTones - Flat card border colour per tone.
 * @property {string} cardEyebrow - Card eyebrow typography.
 * @property {string} cardTitle - Card title typography.
 * @property {string} cardBody - Card body column.
 * @property {string} hero - Hero panel with accent tint and border.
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
 * @property {string} progress - Inline progress row.
 * @property {string} progressRing - Ring progress column.
 * @property {string} progressRingSvg - Rotated ring SVG colour.
 * @property {string} progressTrack - Progress track bar.
 * @property {string} progressFill - Progress fill bar.
 * @property {string} progressTarget - Vertical target marker.
 * @property {string} progressValue - Progress value/label typography.
 * @property {string} progressLabel - Progress label typography.
 * @property {string} divider - Divider row with before/after pseudo-element lines.
 * @property {string} avatar - Circular avatar surface.
 * @property {string} spacer - Vertical spacer block.
 * @property {string} arrow - Arrow column layout.
 * @property {string} arrowShaftDown - Vertical arrow shaft using the runtime length.
 * @property {string} arrowShaftRight - Horizontal arrow shaft using the runtime length.
 * @property {string} arrowLabel - Arrow label typography.
 * @property {string} icon - Inline icon wrapper.
 * @property {string} iconTile - Tiled icon surface.
 * @property {Readonly<Record<GenuiNodeTextTone, string>>} iconTones - Icon colour per tone.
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
 * @property {string} tableCellBase - Shared table cell borders, padding and hover background.
 * @property {string} tableCellLeft - Left-aligned table cell.
 * @property {string} tableCellNum - Right-aligned tabular numeric cell.
 * @property {string} tableCellDelta - Right-aligned delta cell.
 * @property {string} tableCellDeltaNegative - Right-aligned negative delta cell.
 * @property {string} tableCellBadge - Compact badge cell.
 * @property {string} tableHeaderCell - Table header cell.
 * @property {string} tableFootCell - Table footer cell.
 * @property {string} meter - Inline meter track.
 * @property {string} meterFill - Inline meter fill.
 * @property {string} ring - Inline ring value.
 * @property {string} chartBars - Bar chart list with grid row template.
 * @property {string} chartBarsTrack - Bar track.
 * @property {string} chartBarsFill - Bar fill.
 * @property {string} chartBarsValue - Bar value label.
 * @property {string} donut - Donut chart circle.
 * @property {string} chartSvg - Line chart SVG colour and size.
 * @property {string} legend - Chart legend list.
 * @property {string} legendSwatch - Chart legend colour swatch.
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
 * @property {string} tree - File tree list reset.
 * @property {string} treeName - File tree entry name with its type marker pseudo-element.
 * @property {string} diff - Diff file column.
 * @property {string} diffPath - Diff path typography.
 * @property {string} diffOld - Removed block surface.
 * @property {string} diffNew - Added block surface.
 * @property {string} code - JSON/code/preformatted surface.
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
 * @property {string} entityName - Entity card name typography.
 * @property {string} entityDesc - Entity card description typography.
 * @property {string} entityActions - Entity card action row.
 * @property {string} popoverSummary - Popover summary typography.
 * @property {string} popoverBody - Popover body typography.
 * @property {string} quizQuestion - Quiz question typography.
 * @property {string} quizOptions - Quiz option list reset.
 * @property {string} quizOption - Quiz option button, neutral state.
 * @property {string} quizOptionSelected - Quiz option button, selected state.
 * @property {string} quizOptionCorrect - Quiz option button, correct state.
 * @property {string} quizOptionWrong - Quiz option button, wrong state.
 * @property {string} quizResult - Quiz result typography base.
 * @property {Readonly<Record<'default'|'correct'|'incorrect', string>>} quizResultTones - Quiz result colour per outcome.
 * @interface IGenuiNodeTheme
 * @memberOf module:gen-ui/components/genui-node/theme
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
  readonly card: string;
  readonly cardFlat: string;
  readonly cardTones: Readonly<Record<GenuiNodeCardTone, string>>;
  readonly cardFlatTones: Readonly<Record<GenuiNodeCardTone, string>>;
  readonly cardEyebrow: string;
  readonly cardTitle: string;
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
  readonly progress: string;
  readonly progressRing: string;
  readonly progressRingSvg: string;
  readonly progressTrack: string;
  readonly progressFill: string;
  readonly progressTarget: string;
  readonly progressValue: string;
  readonly progressLabel: string;
  readonly divider: string;
  readonly avatar: string;
  readonly spacer: string;
  readonly arrow: string;
  readonly arrowShaftDown: string;
  readonly arrowShaftRight: string;
  readonly arrowLabel: string;
  readonly icon: string;
  readonly iconTile: string;
  readonly iconTones: Readonly<Record<GenuiNodeTextTone, string>>;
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
  readonly tableCellBase: string;
  readonly tableCellLeft: string;
  readonly tableCellNum: string;
  readonly tableCellDelta: string;
  readonly tableCellDeltaNegative: string;
  readonly tableCellBadge: string;
  readonly tableHeaderCell: string;
  readonly tableFootCell: string;
  readonly meter: string;
  readonly meterFill: string;
  readonly ring: string;
  readonly chartBars: string;
  readonly chartBarsTrack: string;
  readonly chartBarsFill: string;
  readonly chartBarsValue: string;
  readonly donut: string;
  readonly chartSvg: string;
  readonly legend: string;
  readonly legendSwatch: string;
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
  readonly tree: string;
  readonly treeName: string;
  readonly diff: string;
  readonly diffPath: string;
  readonly diffOld: string;
  readonly diffNew: string;
  readonly code: string;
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
  readonly entityName: string;
  readonly entityDesc: string;
  readonly entityActions: string;
  readonly popoverSummary: string;
  readonly popoverBody: string;
  readonly quizQuestion: string;
  readonly quizOptions: string;
  readonly quizOption: string;
  readonly quizOptionSelected: string;
  readonly quizOptionCorrect: string;
  readonly quizOptionWrong: string;
  readonly quizResult: string;
  readonly quizResultTones: Readonly<Record<'default' | 'correct' | 'incorrect', string>>;
}

const CARD_BASE =
  'flex flex-col gap-[0.4rem] rounded-xl border p-3';
const CARD_SURFACE = 'border-gray-200 bg-white dark:border-gray-700 dark:bg-white/[0.03]';
const CARD_FLAT_SURFACE = 'border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.06]';
const TABLE_CELL_BASE =
  'border-b border-gray-200 px-2 py-1 whitespace-nowrap dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-white/5';
const OPTION_BASE =
  'w-full cursor-pointer rounded-lg border px-2 py-1.5 text-left font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-primary-400';
const QUIZ_OPTION_BASE =
  'w-full cursor-pointer rounded-lg border px-2 py-1.5 text-left font-[inherit] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-primary-400';

/**
 * @description Tailwind classes consumed by the GenUI node renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiNodeTheme} are covered. Only the root keeps the non-BEM
 * `dcf-genui-node` hook; the per-type vocabulary hooks were converted into these palette
 * utilities and the component stylesheet keeps only the host geometry and the dark palette mixin.
 * @const genuiNodeTheme
 * @type {IGenuiNodeTheme}
 * @memberOf module:gen-ui/components/genui-node/theme
 */
export const genuiNodeTheme = {
  root: 'dcf-genui-node relative min-w-0 data-[gated=true]:pointer-events-none data-[gated=true]:opacity-60',
  gate: 'm-0 mb-1 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-gray-500 dark:text-gray-400',
  fallback:
    'm-0 rounded-lg border-s-[3px] border-s-warning-500 bg-gray-100 px-2 py-1.5 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-600 dark:border-s-warning-400 dark:bg-white/[0.06] dark:text-gray-300',
  empty:
    'm-0 rounded-lg bg-gray-100 px-2 py-1.5 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-600 dark:bg-white/[0.06] dark:text-gray-300',
  srOnly: 'sr-only',
  field: 'flex flex-col gap-[0.2rem] text-[length:calc(var(--dcf-font-size)*13.12/14)]',
  fieldLabel: 'font-medium',
  fieldRange: 'flex gap-1.5',
  fieldOutput: 'text-xs text-gray-500 dark:text-gray-400',
  text: 'leading-normal',
  textSizes: {
    display: 'text-[length:calc(var(--dcf-font-size)*32/14)] font-bold',
    h1: 'text-[length:calc(var(--dcf-font-size)*24/14)] font-bold',
    h2: 'text-[length:calc(var(--dcf-font-size)*19.2/14)] font-semibold',
    h3: 'text-[length:calc(var(--dcf-font-size)*16/14)] font-semibold',
    muted: '',
    caption: 'text-[length:calc(var(--dcf-font-size)*12.48/14)]',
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
  card: `${CARD_BASE} ${CARD_SURFACE}`,
  cardFlat: `${CARD_BASE} ${CARD_FLAT_SURFACE}`,
  cardTones: {
    info: `${CARD_BASE} border-primary-500 bg-white dark:border-primary-400 dark:bg-white/[0.03]`,
    success: `${CARD_BASE} border-success-500 bg-white dark:border-success-400 dark:bg-white/[0.03]`,
    warning: `${CARD_BASE} border-warning-500 bg-white dark:border-warning-400 dark:bg-white/[0.03]`,
    danger: `${CARD_BASE} border-error-500 bg-white dark:border-error-400 dark:bg-white/[0.03]`,
  },
  cardFlatTones: {
    info: `${CARD_BASE} border-primary-500 bg-gray-50 dark:border-primary-400 dark:bg-white/[0.06]`,
    success: `${CARD_BASE} border-success-500 bg-gray-50 dark:border-success-400 dark:bg-white/[0.06]`,
    warning: `${CARD_BASE} border-warning-500 bg-gray-50 dark:border-warning-400 dark:bg-white/[0.06]`,
    danger: `${CARD_BASE} border-error-500 bg-gray-50 dark:border-error-400 dark:bg-white/[0.06]`,
  },
  cardEyebrow:
    'm-0 text-[length:calc(var(--dcf-font-size)*11.2/14)] tracking-[0.08em] text-gray-500 uppercase dark:text-gray-400',
  cardTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*15.2/14)]',
  cardBody: 'flex flex-col gap-2',
  hero:
    'flex flex-col gap-[0.2rem] rounded-[14px] border border-primary-500/35 bg-linear-to-br from-primary-500/10 to-transparent p-4 dark:border-primary-400/35 dark:from-primary-400/10',
  heroLabel:
    'text-[length:calc(var(--dcf-font-size)*11.52/14)] tracking-[0.08em] text-primary-700 uppercase dark:text-primary-300',
  heroValue: 'text-[length:calc(var(--dcf-font-size)*38.4/14)] leading-none font-bold',
  heroTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*16.8/14)]',
  heroSubtitle: 'm-0 text-gray-600 dark:text-gray-300',
  heroDelta: 'text-[length:calc(var(--dcf-font-size)*12.8/14)] text-success-700 dark:text-success-400',
  spark: 'h-6 w-full text-secondary-light-500 dark:text-secondary-light-400',
  sparkInline:
    'h-[18px] w-16 text-secondary-light-500 dark:text-secondary-light-400',
  stat: 'flex flex-col gap-[0.15rem]',
  statLabel: 'text-xs text-gray-500 dark:text-gray-400',
  statValue: 'text-[length:calc(var(--dcf-font-size)*22.4/14)] font-bold',
  statValueHero: 'text-[length:calc(var(--dcf-font-size)*38.4/14)] font-bold',
  statDelta: 'text-[length:calc(var(--dcf-font-size)*12.48/14)] text-success-700 dark:text-success-400',
  progress: 'flex items-center gap-2',
  progressRing: 'flex flex-col items-center gap-2',
  progressRingSvg:
    'h-16 w-16 -rotate-90 text-secondary-light-500 dark:text-secondary-light-400',
  progressTrack:
    'relative h-2 flex-1 overflow-hidden rounded-full bg-gray-200 dark:bg-white/10',
  progressFill: 'block h-full bg-secondary-light-500 dark:bg-secondary-light-400',
  progressTarget: 'absolute top-0 h-full w-0.5 bg-gray-900 dark:bg-white',
  progressValue: 'text-[length:calc(var(--dcf-font-size)*12.48/14)]',
  progressLabel: 'text-[length:calc(var(--dcf-font-size)*12.48/14)]',
  divider:
    "flex items-center gap-2 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-gray-500 before:h-px before:flex-1 before:bg-gray-200 before:content-[''] after:h-px after:flex-1 after:bg-gray-200 after:content-[''] dark:text-gray-400 dark:before:bg-gray-700 dark:after:bg-gray-700",
  avatar:
    'inline-flex h-[2.2rem] w-[2.2rem] items-center justify-center rounded-full bg-secondary-light-500 text-[length:calc(var(--dcf-font-size)*12.8/14)] font-semibold text-white dark:bg-secondary-light-400 dark:text-gray-950',
  spacer: 'block h-2',
  arrow: 'inline-flex flex-col items-center gap-[0.15rem] text-gray-500 dark:text-gray-400',
  arrowShaftDown: 'block h-[var(--arrow-length,26px)] w-0.5 bg-current',
  arrowShaftRight: 'block h-0.5 w-[var(--arrow-length,32px)] bg-current',
  arrowLabel: 'text-[length:calc(var(--dcf-font-size)*11.2/14)]',
  icon: 'inline-flex items-center justify-center',
  iconTile: 'h-8 w-8 rounded-lg bg-gray-100 dark:bg-white/[0.06]',
  iconTones: {
    muted: 'text-gray-600 dark:text-gray-400',
    danger: 'text-error-700 dark:text-error-400',
    success: 'text-success-700 dark:text-success-400',
    warning: 'text-warning-700 dark:text-warning-400',
    info: 'text-primary-700 dark:text-primary-300',
  },
  blocks: 'm-0 flex flex-col gap-1',
  blocksTitle: 'text-xs text-gray-500 dark:text-gray-400',
  blocksRow: 'flex items-stretch gap-1',
  blocksLabel: 'min-w-16 text-[length:calc(var(--dcf-font-size)*11.52/14)] text-gray-500 dark:text-gray-400',
  blocksCells: 'flex flex-1 gap-0.5',
  blocksCell:
    'flex min-h-[1.6rem] flex-1 flex-col items-center justify-center rounded px-1 py-[0.1rem] text-[length:calc(var(--dcf-font-size)*11.52/14)]',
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
  blocksCellSub: 'text-[length:calc(var(--dcf-font-size)*9.6/14)]',
  list: 'm-0 flex list-disc flex-col gap-[0.2rem] pl-[1.2rem]',
  tableWrap: 'overflow-x-auto',
  tableWrapProse: 'overflow-x-auto [&_td]:whitespace-normal',
  tableToolbar: 'mb-1 flex gap-1.5',
  table: 'w-full border-collapse text-[length:calc(var(--dcf-font-size)*13.12/14)]',
  tableCellBase: TABLE_CELL_BASE,
  tableCellLeft: `${TABLE_CELL_BASE} text-left`,
  tableCellNum: `${TABLE_CELL_BASE} text-right tabular-nums`,
  tableCellDelta: `${TABLE_CELL_BASE} text-right`,
  tableCellDeltaNegative: `${TABLE_CELL_BASE} text-right text-error-700 dark:text-error-400`,
  tableCellBadge: `${TABLE_CELL_BASE} text-left text-[length:calc(var(--dcf-font-size)*11.52/14)]`,
  tableHeaderCell: `${TABLE_CELL_BASE} text-left`,
  tableFootCell: `${TABLE_CELL_BASE} text-left font-semibold`,
  meter:
    'inline-block h-[0.4rem] w-16 overflow-hidden rounded-full bg-gray-200 align-middle dark:bg-gray-700',
  meterFill: 'block h-full bg-secondary-light-500 dark:bg-secondary-light-400',
  ring:
    'inline-flex h-[1.6rem] w-[1.6rem] items-center justify-center rounded-full border-2 border-secondary-light-500 text-[length:calc(var(--dcf-font-size)*9.92/14)] dark:border-secondary-light-400',
  chartBars:
    'm-0 flex list-none flex-col gap-1 p-0 [&>li]:grid [&>li]:grid-cols-[6rem_1fr_3rem] [&>li]:items-center [&>li]:gap-[0.4rem] [&>li]:text-[length:calc(var(--dcf-font-size)*12.48/14)]',
  chartBarsTrack:
    'h-[0.65rem] overflow-hidden rounded-full bg-primary-500/10 dark:bg-primary-400/10',
  chartBarsFill: 'block h-full bg-secondary-light-500 dark:bg-secondary-light-400',
  chartBarsValue: 'text-right tabular-nums',
  donut: 'mx-auto my-2 h-[140px] w-[140px] rounded-full',
  chartSvg:
    'h-[140px] w-full text-secondary-light-500 dark:text-secondary-light-400',
  legend: 'm-0 flex list-none flex-wrap gap-2 p-0 text-xs',
  legendSwatch:
    'mr-1 inline-block h-[0.6rem] w-[0.6rem] rounded-sm bg-secondary-light-500 dark:bg-secondary-light-400',
  tabsPanel: 'flex flex-col gap-2',
  steps: 'm-0 flex list-none flex-col gap-[0.4rem] p-0',
  stepsItem: 'flex items-start gap-2',
  stepsDot: 'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-gray-300 dark:bg-gray-600',
  stepsDotDone: 'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-success-500 dark:bg-success-400',
  stepsDotCurrent:
    'mt-[0.3rem] h-[0.7rem] w-[0.7rem] rounded-full bg-secondary-light-500 dark:bg-secondary-light-400',
  stepsTitle: 'text-[length:calc(var(--dcf-font-size)*13.6/14)] font-medium',
  stepsDesc: 'm-0 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-gray-500 dark:text-gray-400',
  keyvalue: 'm-0 flex flex-col gap-[0.2rem]',
  keyvalueRow: 'grid grid-cols-[minmax(6rem,30%)_1fr] gap-2',
  keyvalueTerm: 'text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-500 dark:text-gray-400',
  keyvalueValue: 'm-0 text-[length:calc(var(--dcf-font-size)*12.8/14)]',
  timeline:
    'm-0 flex list-none flex-col gap-2 border-l-2 border-gray-200 pl-3 dark:border-gray-700',
  timelineTime: 'block text-[length:calc(var(--dcf-font-size)*11.2/14)] text-gray-500 dark:text-gray-400',
  timelineTitle: 'text-[length:calc(var(--dcf-font-size)*13.6/14)] font-medium',
  timelineDesc: 'm-0 text-[length:calc(var(--dcf-font-size)*12.48/14)] text-gray-500 dark:text-gray-400',
  tree: 'm-0 list-none pl-[0.8rem]',
  treeName:
    "before:mr-1 data-[type=dir]:before:content-['▸'] data-[type=file]:before:content-['•']",
  diff: 'flex flex-col gap-[0.4rem]',
  diffPath: 'font-mono text-xs',
  diffOld: 'm-0 overflow-auto rounded-md bg-error-500/10 p-1.5 text-xs dark:bg-error-500/15',
  diffNew: 'm-0 overflow-auto rounded-md bg-success-500/10 p-1.5 text-xs dark:bg-success-500/15',
  code: 'm-0 overflow-auto rounded-lg bg-gray-100 p-2 font-mono text-xs text-gray-900 dark:bg-white/[0.06] dark:text-gray-100',
  segmented:
    'inline-flex overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700',
  segmentedOption:
    'cursor-pointer border-0 bg-transparent px-2.5 py-1.5 font-[inherit] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-white dark:focus-visible:outline-primary-400',
  segmentedActive:
    'cursor-pointer border-0 bg-secondary-light-500 px-2.5 py-1.5 font-[inherit] text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-secondary-light-400 dark:text-gray-950 dark:focus-visible:outline-primary-400',
  choicesList: 'm-0 flex list-none flex-col gap-[0.3rem] p-0',
  choicesItem: `${OPTION_BASE} flex flex-wrap items-start gap-[0.4rem] rounded-[10px] border-gray-200 bg-white text-gray-900 hover:bg-gray-50 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:hover:bg-white/10`,
  choicesItemSelected: `${OPTION_BASE} flex flex-wrap items-start gap-[0.4rem] rounded-[10px] border-secondary-light-500 bg-white text-gray-900 ring-1 ring-secondary-light-500 dark:border-secondary-light-400 dark:bg-white/[0.03] dark:text-white dark:ring-secondary-light-400`,
  choicesLabelRecommended:
    "after:text-warning-700 after:content-['_★'] dark:after:text-warning-400",
  choicesHint: 'basis-full text-xs text-gray-500 dark:text-gray-400',
  choicesReason: 'basis-full text-[length:calc(var(--dcf-font-size)*11.68/14)] text-error-700 dark:text-error-400',
  choicesMeta: 'ml-auto text-[length:calc(var(--dcf-font-size)*11.52/14)] text-primary-700 dark:text-primary-300',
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
  imageAlt: 'text-[length:calc(var(--dcf-font-size)*12.48/14)] font-medium',
  imageCaption: 'text-[length:calc(var(--dcf-font-size)*11.52/14)] text-gray-500 dark:text-gray-400',
  imageGroup: 'grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-2',
  compareSide: 'grid grid-cols-2 gap-2',
  compareStack: 'flex flex-col gap-2',
  compareImage: 'max-h-[var(--compare-height,260px)] max-w-full rounded-lg object-contain',
  compareChip:
    'self-start rounded-full bg-primary-500/10 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*11.2/14)] dark:bg-primary-400/10',
  media: 'w-full rounded-lg',
  entityImage: 'h-[72px] w-[72px] rounded-[10px] object-cover',
  carouselTrack: 'flex gap-2 overflow-x-auto pb-1',
  carouselSlide: 'flex-none',
  entity:
    'flex gap-[0.65rem] rounded-xl border border-gray-200 p-[0.65rem] dark:border-gray-700',
  entityBody: 'flex flex-col gap-1',
  entityName: 'm-0 text-[length:calc(var(--dcf-font-size)*15.2/14)]',
  entityDesc: 'm-0 text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-500 dark:text-gray-400',
  entityActions: 'flex flex-wrap gap-1.5',
  popoverSummary: 'cursor-pointer text-[length:calc(var(--dcf-font-size)*13.12/14)] font-medium',
  popoverBody: 'mt-1 text-[length:calc(var(--dcf-font-size)*12.8/14)]',
  quizQuestion: 'mt-0 mb-1.5 font-semibold',
  quizOptions: 'm-0 flex list-none flex-col gap-1 p-0',
  quizOption: `${QUIZ_OPTION_BASE} border-gray-200 bg-white text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white`,
  quizOptionSelected: `${QUIZ_OPTION_BASE} border-secondary-light-500 bg-white text-gray-900 dark:border-secondary-light-400 dark:bg-white/[0.03] dark:text-white`,
  quizOptionCorrect: `${QUIZ_OPTION_BASE} border-success-500 bg-success-500/10 text-gray-900 dark:border-success-400 dark:bg-success-500/15 dark:text-white`,
  quizOptionWrong: `${QUIZ_OPTION_BASE} border-error-500 bg-error-500/10 text-gray-900 dark:border-error-400 dark:bg-error-500/15 dark:text-white`,
  quizResult: 'font-semibold',
  quizResultTones: {
    default: '',
    correct: 'text-success-700 dark:text-success-400',
    incorrect: 'text-error-700 dark:text-error-400',
  },
} as const satisfies IGenuiNodeTheme;
