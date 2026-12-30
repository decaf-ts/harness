/**
 * @module harness-ui/projects/harness-projects-page/theme
 * @description Tailwind class slots of the harness projects page.
 * @summary Holds the constants, interfaces and types that belong only to
 * {@link HarnessProjectsPage}. Every slot is a plain Tailwind class string; a class that changes
 * between palettes carries its `dark:` counterpart in the same string, and every colour comes from
 * the library palette. There is no off-palette value, no `color-mix` literal and no
 * alias-variable fallback. Modifier slots (`buttonGhost`, `stateError`, `cardActive`,
 * `navItemStatic`, `navItemActive`, `inspectorAction`, `formWide`, `fieldTextarea`) repeat the base
 * classes they compose, so the template applies exactly one complete slot per element. The
 * `healthDot` and `pillTone` records repeat their indicator base per tone, and `markTones` holds the
 * five palette backgrounds that replace the former runtime per-project gradient.
 */

/**
 * @description Editing mode of the page's single create/edit dialog.
 * @summary `idle` keeps the dialog closed; `create` and `edit` open it for a new or an existing
 * project.
 * @typedef {'idle' | 'create' | 'edit'} EditorMode
 */
export type EditorMode = 'idle' | 'create' | 'edit';

/**
 * @description Health tone derived for a project card.
 * @summary Keys both tone records of the theme; `healthTone` in the component returns it.
 * @typedef {'success' | 'warning' | 'danger'} ProjectHealthTone
 */
export type ProjectHealthTone = 'success' | 'warning' | 'danger';

/**
 * @description Tailwind class slots rendered by the harness projects page.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*`); the muted pairing is `text-gray-500 dark:text-gray-400`, page surfaces
 * are `bg-white dark:bg-white/[0.03]` over the `bg-gray-50 dark:bg-gray-950` ground, and borders
 * are `border-gray-200 dark:border-gray-700`. Text-like fields share the single focus pattern;
 * buttons, links, the card hit area and the table wrap keep their `focus-visible` outline.
 * @property {string} root - Page column: ground, padding, text colour and the under-640 padding.
 * @property {string} header - Header row holding the title and the create action.
 * @property {string} title - Page title typography.
 * @property {string} button - Brand primary button with its focus ring and disabled state.
 * @property {string} buttonGhost - Secondary transparent button, repeating the button base.
 * @property {string} state - Loading, empty and filtered-empty panel.
 * @property {string} stateError - Error panel, repeating the state base with the error border.
 * @property {string} summary - Summary strip grid with the under-640 two-column layout.
 * @property {string} metric - One summary metric tile.
 * @property {string} metricLabel - Uppercase summary metric label.
 * @property {string} metricValue - Summary metric value with tabular figures.
 * @property {string} statSub - Metric sub-line and stat caption.
 * @property {string} list - Project card grid: three, then two, then one column.
 * @property {string} card - One project card surface and column layout.
 * @property {string} cardActive - Selected project card, repeating the card base.
 * @property {string} cardHit - Full-card select hit area with its focus-visible outline.
 * @property {string} itemName - Project name typography.
 * @property {string} itemKey - Monospace project key chip.
 * @property {string} itemDescription - Project description line.
 * @property {string} cardFacts - Project fact row.
 * @property {string} fact - One project fact column.
 * @property {string} factTerm - Uppercase project fact term.
 * @property {string} factValue - Project fact value.
 * @property {string} pill - Neutral chip base.
 * @property {string} pillBrand - Brand chip (current project), repeating the pill base.
 * @property {string} link - Inline edit action over the card footer.
 * @property {string} layout - Sidebar, main column and inspector grid; three, then two, then one
 * column.
 * @property {string} sidebar - Project navigation sidebar; a wrapped row under 1024 px.
 * @property {string} sidebarHead - Sidebar heading block.
 * @property {string} sidebarTitle - Sidebar heading typography.
 * @property {string} search - Project search field with the text-field focus pattern.
 * @property {string} navSection - Uppercase sidebar section label.
 * @property {string} nav - Sidebar navigation list reset.
 * @property {string} navItem - Project navigation button row.
 * @property {string} navItemStatic - Non-interactive sidebar row, repeating the nav item base.
 * @property {string} navItemActive - Selected project navigation row, repeating the nav item base.
 * @property {string} navName - Project name with ellipsis.
 * @property {string} navTrail - Active marker of the selected project row.
 * @property {string} dot - Small project identity dot (colour comes from `markTones`).
 * @property {string} sidebarFoot - Sidebar footer count line.
 * @property {string} main - Main column holding the summary, cards and activity table.
 * @property {string} projHead - Card header row with the mark, identity and current chip.
 * @property {string} mark - Project initials mark layout (background comes from `markTones`).
 * @property {string} projIdentity - Card identity column.
 * @property {string} projRepo - Monospace workspace label under the project key.
 * @property {string} kpis - Card KPI row.
 * @property {string} mini - One card KPI tile.
 * @property {string} miniValue - Card KPI value.
 * @property {string} miniLabel - Card KPI uppercase label.
 * @property {string} health - Card health row.
 * @property {string} projFoot - Card footer with the visibility chip and the edit action.
 * @property {string} cardTitle - Section heading typography of the activity and inspector heads.
 * @property {string} activity - Activity table section surface.
 * @property {string} activityHead - Activity section header row.
 * @property {string} tableWrap - Focusable horizontal table wrapper.
 * @property {string} table - Activity table.
 * @property {string} tableHead - Activity table header cell.
 * @property {string} tableCell - Activity table body cell.
 * @property {string} tableStrong - Project name cell, repeating the table cell base.
 * @property {string} mono - Monospace value text.
 * @property {string} inspector - Project inspector surface; spans the full row under 1280 px.
 * @property {string} inspectorHead - Inspector heading block.
 * @property {string} inspectorSub - Inspector subtitle.
 * @property {string} inspectorBody - Inspector body column.
 * @property {string} chipRow - Inspector chip row.
 * @property {string} fieldBlock - One labelled inspector block.
 * @property {string} fieldLabel - Uppercase inspector block label.
 * @property {string} member - Agent member row.
 * @property {string} avatar - Agent avatar layout (background comes from `markTones`).
 * @property {string} memberName - Agent member name.
 * @property {string} memberRole - Trailing agent member role.
 * @property {string} seg - Credential scope segmented control track.
 * @property {string} segItem - One segmented control item.
 * @property {string} segItemActive - Selected segmented item, repeating the segmented item base.
 * @property {string} muted - Muted inspector hint text.
 * @property {string} rowline - Inspector key/value row with its top border.
 * @property {string} rowlineLabel - Inspector row label.
 * @property {string} rowlineDesc - Inspector row description.
 * @property {string} inspectorAction - Full-width inspector action, repeating the ghost button.
 * @property {string} overlay - Fixed dialog backdrop.
 * @property {string} dialog - Create/edit dialog surface with the 640 px width cap.
 * @property {string} form - Dialog form grid; one column under 640 px.
 * @property {string} formTitle - Dialog title row.
 * @property {string} formError - Dialog error line.
 * @property {string} formWide - Full-width dialog field, repeating the field base.
 * @property {string} formActions - Dialog action row.
 * @property {string} confirm - Inline workspace reassign confirmation panel.
 * @property {string} confirmText - Reassign confirmation message.
 * @property {string} field - Dialog field label column.
 * @property {string} fieldControl - Dialog input and select with the text-field focus pattern.
 * @property {string} fieldTextarea - Dialog textarea, repeating the control with a taller minimum.
 * @property {Readonly<Record<ProjectHealthTone, string>>} healthDot - Health indicator per tone,
 * each entry repeating the indicator base.
 * @property {Readonly<Record<ProjectHealthTone, string>>} pillTone - Health chip per tone, each
 * entry repeating the pill base.
 * @property {readonly string[]} markTones - Five palette backgrounds that paint the project mark,
 * the sidebar dot and the agent avatar, in place of the former runtime gradient.
 * @interface IHarnessProjectsPageTheme
 * @memberOf module:harness-ui/projects/harness-projects-page/theme
 */
export interface IHarnessProjectsPageTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly button: string;
  readonly buttonGhost: string;
  readonly state: string;
  readonly stateError: string;
  readonly summary: string;
  readonly metric: string;
  readonly metricLabel: string;
  readonly metricValue: string;
  readonly statSub: string;
  readonly list: string;
  readonly card: string;
  readonly cardActive: string;
  readonly cardHit: string;
  readonly itemName: string;
  readonly itemKey: string;
  readonly itemDescription: string;
  readonly cardFacts: string;
  readonly fact: string;
  readonly factTerm: string;
  readonly factValue: string;
  readonly pill: string;
  readonly pillBrand: string;
  readonly link: string;
  readonly layout: string;
  readonly sidebar: string;
  readonly sidebarHead: string;
  readonly sidebarTitle: string;
  readonly search: string;
  readonly navSection: string;
  readonly nav: string;
  readonly navItem: string;
  readonly navItemStatic: string;
  readonly navItemActive: string;
  readonly navName: string;
  readonly navTrail: string;
  readonly dot: string;
  readonly sidebarFoot: string;
  readonly main: string;
  readonly projHead: string;
  readonly mark: string;
  readonly projIdentity: string;
  readonly projRepo: string;
  readonly kpis: string;
  readonly mini: string;
  readonly miniValue: string;
  readonly miniLabel: string;
  readonly health: string;
  readonly projFoot: string;
  readonly cardTitle: string;
  readonly activity: string;
  readonly activityHead: string;
  readonly tableWrap: string;
  readonly table: string;
  readonly tableHead: string;
  readonly tableCell: string;
  readonly tableStrong: string;
  readonly mono: string;
  readonly inspector: string;
  readonly inspectorHead: string;
  readonly inspectorSub: string;
  readonly inspectorBody: string;
  readonly chipRow: string;
  readonly fieldBlock: string;
  readonly fieldLabel: string;
  readonly member: string;
  readonly avatar: string;
  readonly memberName: string;
  readonly memberRole: string;
  readonly seg: string;
  readonly segItem: string;
  readonly segItemActive: string;
  readonly muted: string;
  readonly rowline: string;
  readonly rowlineLabel: string;
  readonly rowlineDesc: string;
  readonly inspectorAction: string;
  readonly overlay: string;
  readonly dialog: string;
  readonly form: string;
  readonly formTitle: string;
  readonly formError: string;
  readonly formWide: string;
  readonly formActions: string;
  readonly confirm: string;
  readonly confirmText: string;
  readonly field: string;
  readonly fieldControl: string;
  readonly fieldTextarea: string;
  readonly healthDot: Readonly<Record<ProjectHealthTone, string>>;
  readonly pillTone: Readonly<Record<ProjectHealthTone, string>>;
  readonly markTones: readonly string[];
}

/**
 * @description Tailwind classes consumed by the harness projects page template.
 * @summary `as const satisfies` keeps every class string literal while the compiler forces the
 * `healthDot` and `pillTone` records to cover every {@link ProjectHealthTone}. Modifier slots and
 * record entries repeat the base classes they compose so each element carries exactly one complete
 * slot; equal-specificity colour utilities would otherwise let the compiled CSS order decide.
 * @const harnessProjectsPageTheme
 * @type {IHarnessProjectsPageTheme}
 * @memberOf module:harness-ui/projects/harness-projects-page/theme
 */
export const harnessProjectsPageTheme = {
  root:
    'dcf-harness-projects-page flex flex-col gap-3 bg-gray-50 p-3 text-gray-900 max-[640px]:p-2 dark:bg-gray-950 dark:text-white',
  header: 'flex flex-wrap items-center justify-between gap-2',
  title: 'm-0 text-xl font-semibold',
  button:
    'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[0.625rem] border border-primary-600 bg-primary-500 px-3 font-[inherit] text-white transition-colors hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-500 dark:bg-primary-500 dark:text-white dark:hover:bg-primary-400 dark:focus-visible:outline-primary-400',
  buttonGhost:
    'inline-flex min-h-9 cursor-pointer items-center justify-center rounded-[0.625rem] border border-gray-200 bg-transparent px-3 font-[inherit] text-gray-900 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-transparent dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  state:
    'rounded-[0.625rem] p-4 text-center text-sm text-gray-500 dark:text-gray-400',
  stateError:
    'rounded-[0.625rem] border border-error-500 p-4 text-center text-sm text-error-600 dark:border-error-600 dark:text-error-400',
  summary:
    'grid grid-cols-4 gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-3 max-[640px]:grid-cols-2 dark:border-gray-700 dark:bg-white/[0.03]',
  metric:
    'flex min-w-0 flex-col gap-[0.15rem] rounded-lg bg-gray-50 px-2.5 py-2 dark:bg-white/[0.06]',
  metricLabel:
    'text-[length:calc(var(--dcf-font-size)*10.88/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  metricValue: 'text-[length:calc(var(--dcf-font-size)*19.2/14)] font-bold tabular-nums',
  statSub: 'text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  list: 'm-0 grid list-none grid-cols-3 gap-3 p-0 max-[1024px]:grid-cols-2 max-[640px]:grid-cols-1',
  card:
    'relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]',
  cardActive:
    'relative flex min-w-0 cursor-pointer flex-col gap-2 rounded-[0.875rem] border border-primary-500 bg-white p-3 ring-2 ring-primary-500/25 dark:border-primary-400 dark:bg-white/[0.03] dark:ring-primary-400/25',
  cardHit:
    'absolute inset-0 cursor-pointer rounded-[inherit] border-0 bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  itemName: 'font-semibold',
  itemKey:
    'rounded-md border border-gray-200 px-[0.4rem] py-[0.05rem] font-mono text-[length:calc(var(--dcf-font-size)*12.8/14)] text-gray-500 dark:border-gray-700 dark:text-gray-400',
  itemDescription:
    'm-0 text-[length:calc(var(--dcf-font-size)*13.6/14)] text-gray-500 dark:text-gray-400',
  cardFacts: 'm-0 flex flex-wrap gap-3',
  fact: 'flex min-w-0 flex-col gap-[0.1rem]',
  factTerm:
    'text-[length:calc(var(--dcf-font-size)*11.2/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  factValue: 'm-0 text-[length:calc(var(--dcf-font-size)*13.6/14)]',
  pill:
    'inline-flex items-center rounded-full border border-gray-200 bg-gray-50 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*12/14)] dark:border-gray-700 dark:bg-white/[0.06]',
  pillBrand:
    'inline-flex items-center rounded-full border border-transparent bg-primary-50 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*12/14)] text-primary-600 dark:bg-primary-500/[0.12] dark:text-primary-400',
  link:
    'inline-flex min-h-9 cursor-pointer items-center justify-center self-start rounded-[0.625rem] border border-gray-200 bg-transparent px-3 font-[inherit] text-primary-600 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-primary-400 dark:focus-visible:outline-primary-400',
  layout:
    'grid min-h-0 grid-cols-[minmax(180px,220px)_minmax(0,1fr)_minmax(220px,280px)] items-start gap-3 max-[1280px]:grid-cols-[minmax(160px,200px)_minmax(0,1fr)] max-[1024px]:grid-cols-1',
  sidebar:
    'flex flex-col gap-1 rounded-[0.875rem] border border-gray-200 bg-white p-2 max-[1024px]:flex-row max-[1024px]:flex-wrap max-[1024px]:items-center dark:border-gray-700 dark:bg-white/[0.03]',
  sidebarHead: 'px-1.5 pt-1 pb-1.5',
  sidebarTitle: 'text-[length:calc(var(--dcf-font-size)*13.6/14)] font-bold',
  search:
    'mx-0.5 mb-1.5 min-h-8 rounded-lg border border-gray-300 bg-white px-2 font-[inherit] text-xs text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  navSection:
    'px-1.5 pt-2 pb-0.5 text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  nav: 'm-0 flex list-none flex-col gap-px p-0',
  navItem:
    'flex w-full cursor-pointer items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-start font-[inherit] text-xs text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  navItemStatic:
    'flex w-full cursor-default items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-start font-[inherit] text-xs text-gray-500 dark:text-gray-400',
  navItemActive:
    'flex w-full cursor-pointer items-center gap-2 rounded-md border-none bg-primary-50 px-2 py-1.5 text-start font-[inherit] text-xs font-semibold text-primary-600 hover:bg-primary-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:bg-primary-500/[0.12] dark:text-primary-400 dark:hover:bg-primary-500/[0.12] dark:focus-visible:outline-primary-400',
  navName: 'truncate',
  navTrail: 'ms-auto text-[length:calc(var(--dcf-font-size)*9.5/14)] text-primary-600 dark:text-primary-400',
  dot: 'inline-block h-2 w-2 flex-none rounded-full',
  sidebarFoot:
    'mt-auto px-1.5 pt-2 pb-0.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  main: 'flex min-w-0 flex-col gap-3',
  projHead: 'flex items-center gap-[9px]',
  mark: 'grid h-[34px] w-[34px] flex-none place-items-center rounded-lg text-xs font-extrabold text-white dark:text-white',
  projIdentity: 'flex min-w-0 flex-col gap-px',
  projRepo:
    'truncate font-mono text-[length:calc(var(--dcf-font-size)*10/14)] text-gray-500 dark:text-gray-400',
  kpis: 'grid grid-cols-3 gap-1.5',
  mini: 'flex flex-col gap-px rounded-md bg-gray-50 px-2 py-1.5 dark:bg-white/[0.06]',
  miniValue: 'text-[length:calc(var(--dcf-font-size)*13/14)] font-bold tabular-nums',
  miniLabel:
    'text-[length:calc(var(--dcf-font-size)*9/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  health: 'flex items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  projFoot:
    'flex items-center gap-1.5 border-t border-gray-200 pt-2 dark:border-gray-700',
  cardTitle: 'm-0 text-[length:calc(var(--dcf-font-size)*14.4/14)] font-bold',
  activity:
    'flex flex-col gap-2 rounded-[0.875rem] border border-gray-200 bg-white p-3 dark:border-gray-700 dark:bg-white/[0.03]',
  activityHead: 'flex items-center justify-between',
  tableWrap:
    'overflow-x-auto rounded-sm focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:focus-visible:outline-primary-400',
  table: 'w-full border-collapse text-[length:calc(var(--dcf-font-size)*12.48/14)]',
  tableHead:
    'whitespace-nowrap border-b border-gray-200 px-2 py-[7px] text-start text-[length:calc(var(--dcf-font-size)*10.88/14)] tracking-[0.05em] text-gray-500 uppercase dark:border-gray-700 dark:text-gray-400',
  tableCell:
    'whitespace-nowrap border-b border-gray-200 px-2 py-[7px] text-start dark:border-gray-700',
  tableStrong:
    'flex items-center gap-[7px] whitespace-nowrap border-b border-gray-200 px-2 py-[7px] text-start font-semibold dark:border-gray-700',
  mono: 'font-mono',
  inspector:
    'flex flex-col gap-1 rounded-[0.875rem] border border-gray-200 bg-white p-2 max-[1280px]:col-span-full dark:border-gray-700 dark:bg-white/[0.03]',
  inspectorHead: 'flex flex-col gap-0.5 px-1 pt-1 pb-1.5',
  inspectorSub: 'm-0 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  inspectorBody: 'flex flex-col gap-2.5 p-1',
  chipRow: 'flex flex-wrap gap-[5px]',
  fieldBlock: 'flex flex-col gap-[5px]',
  fieldLabel:
    'text-[length:calc(var(--dcf-font-size)*10/14)] font-bold tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  member: 'flex items-center gap-[7px] text-xs',
  avatar:
    'grid h-[22px] w-[22px] flex-none place-items-center rounded-full text-[length:calc(var(--dcf-font-size)*9/14)] font-bold text-white dark:text-white',
  memberName: 'font-medium',
  memberRole:
    'ms-auto text-[length:calc(var(--dcf-font-size)*10/14)] text-gray-500 dark:text-gray-400',
  seg: 'flex rounded-lg bg-gray-100 p-0.5 dark:bg-white/[0.06]',
  segItem:
    'flex-1 rounded-md px-1.5 py-[5px] text-center text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:text-gray-400',
  segItemActive:
    'flex-1 rounded-md bg-white px-1.5 py-[5px] text-center text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold text-gray-900 dark:bg-white/10 dark:text-white',
  muted: 'm-0 text-[length:calc(var(--dcf-font-size)*10.5/14)] leading-[1.4] text-gray-500 dark:text-gray-400',
  rowline:
    'flex items-center justify-between gap-2 border-t border-gray-200 py-[7px] text-[length:calc(var(--dcf-font-size)*11.5/14)] dark:border-gray-700',
  rowlineLabel: 'font-semibold',
  rowlineDesc:
    'text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  inspectorAction:
    'inline-flex min-h-9 w-full cursor-pointer items-center justify-center rounded-[0.625rem] border border-gray-200 bg-transparent px-3 font-[inherit] text-gray-900 transition-colors hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-transparent dark:text-white dark:hover:bg-white/[0.06] dark:focus-visible:outline-primary-400',
  overlay:
    'fixed inset-0 z-[1000] flex items-center justify-center bg-gray-950/40 p-4 dark:bg-gray-950/70',
  dialog:
    'max-h-[min(90vh,720px)] w-[min(640px,100%)] overflow-auto rounded-[0.875rem] border border-gray-200 bg-white shadow-xl dark:border-gray-700 dark:bg-gray-900',
  form: 'grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3 p-4 max-[640px]:grid-cols-1',
  formTitle: 'col-span-full m-0 text-base',
  formError: 'col-span-full m-0 text-error-600 dark:text-error-400',
  formWide:
    'col-span-full flex flex-col gap-1 text-[length:calc(var(--dcf-font-size)*13.6/14)]',
  formActions: 'col-span-full flex gap-2',
  confirm:
    'col-span-full flex flex-col gap-2 rounded-[0.625rem] border border-warning-500 bg-warning-50 p-2 dark:border-warning-600 dark:bg-warning-500/10',
  confirmText: 'm-0 text-[length:calc(var(--dcf-font-size)*13.12/14)]',
  field: 'flex flex-col gap-1 text-[length:calc(var(--dcf-font-size)*13.6/14)]',
  fieldControl:
    'min-h-9 rounded-[0.625rem] border border-gray-300 bg-white px-[0.55rem] py-[0.4rem] font-[inherit] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  fieldTextarea:
    'min-h-24 resize-y rounded-[0.625rem] border border-gray-300 bg-white px-[0.55rem] py-[0.4rem] font-[inherit] text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  healthDot: {
    success:
      'h-2 w-2 flex-none rounded-full bg-success-500 dark:bg-success-400',
    warning:
      'h-2 w-2 flex-none rounded-full bg-warning-500 dark:bg-warning-400',
    danger:
      'h-2 w-2 flex-none rounded-full bg-error-500 dark:bg-error-400',
  },
  pillTone: {
    success:
      'inline-flex items-center rounded-full border border-success-400 bg-gray-50 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*12/14)] text-success-700 dark:border-success-600 dark:bg-white/[0.06] dark:text-success-400',
    warning:
      'inline-flex items-center rounded-full border border-warning-400 bg-gray-50 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*12/14)] text-warning-700 dark:border-warning-600 dark:bg-white/[0.06] dark:text-warning-400',
    danger:
      'inline-flex items-center rounded-full border border-error-400 bg-gray-50 px-2 py-[0.05rem] text-[length:calc(var(--dcf-font-size)*12/14)] text-error-700 dark:border-error-600 dark:bg-white/[0.06] dark:text-error-400',
  },
  markTones: [
    'bg-primary-600 dark:bg-primary-500',
    'bg-success-600 dark:bg-success-700',
    'bg-warning-600',
    'bg-error-600',
    'bg-gray-600 dark:bg-gray-500',
  ],
} as const satisfies IHarnessProjectsPageTheme;
