/**
 * @module harness-ui/board/harness-board-page/theme
 * @description Tailwind class slots of the harness board page.
 * @summary Holds the class strings rendered by {@link HarnessBoardPage}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string, and every colour comes from the library palette. There is no off-palette hex,
 * no `color-mix` literal and no alias-variable fallback. Modifier slots (`cardBusy`,
 * `cardSelected`, `avatarSm`, `pillRun`, `actionPrimary`, `actionGhost`) repeat the base
 * classes they compose, so the template applies exactly one slot per element (the card joins its
 * busy and selected modifiers when both apply). A keyed tone
 * never concatenates its colour over a base that already paints the same property: `priorityTone`,
 * `nodeTone` and `nodeIcon` entries are complete class sets that replace the neutral base, and
 * `routeTone`/`tlTone` carry only the colour over a base stripped of that family (`routeChip` has
 * no colour utilities and `tl` no `before:bg-*`). Equal specificity means the compiled Tailwind
 * order decides otherwise, and the neutral base wins.
 */

/**
 * @description Tailwind class slots rendered by the harness board page.
 * @summary Colours come from the palette (`gray-*`, `white`, `primary-*`, `success-*`,
 * `warning-*`, `error-*` and `secondary-light-*` for the violet/info tone); the muted pairing is
 * `text-gray-500 dark:text-gray-400`, with `text-gray-600` on `bg-gray-100` for the neutral pills
 * and status glyph that need light-mode AA, surfaces are `bg-white dark:bg-white/[0.03]` over the
 * `bg-gray-50 dark:bg-gray-950` page ground, and borders are `border-gray-200
 * dark:border-gray-700`. The kanban column widths stay on the `board` slot as
 * `[&_ngx-decaf-kanban-column]` arbitrary variants at the exact 641 px breakpoint.
 * @property {string} root - Page column: ground, padding, text colour and the mobile padding.
 * @property {string} header - Header row holding the title and the toolbar.
 * @property {string} title - Page title typography.
 * @property {string} toolbar - Toolbar row aligned to the end of the header.
 * @property {string} workarea - Board plus drawer row, stacking under 900 px.
 * @property {string} board - Scrollable board host; forces the kanban column widths above 641 px.
 * @property {string} filterScope - Width of the scope select of the bar.
 * @property {string} filterAgent - Width of the agent filter select of the bar.
 * @property {string} filterSource - Width of the source filter select of the bar.
 * @property {string} noResultActions - Row of the clear-filters action under the empty search state.
 * @property {string} card - Board card column layout over the card surface.
 * @property {string} cardBusy - Card while a board write is in flight, repeating the card base.
 * @property {string} cardSelected - Selected card ring, repeating the card base.
 * @property {string} cardTop - Card header row.
 * @property {string} cardId - Monospace external/short id.
 * @property {string} priority - Priority pill base; the neutral muted text uses `text-gray-600` on `bg-gray-100` for AA in light mode.
 * @property {string} spacer - Flex spacer inside rows.
 * @property {string} cardTitle - Card title typography.
 * @property {string} cardMeta - Card meta line (updated time, subtask count).
 * @property {string} subs - Subtask progress row.
 * @property {string} cardFoot - Card footer with the assignee, open needs and cost.
 * @property {string} avatarSm - Small card avatar, repeating the avatar base at 20 px; the dark primary fill flips its initials to `dark:text-gray-950`.
 * @property {string} cardAssignee - Card assignee label with ellipsis.
 * @property {string} pillRun - Running pill of the drawer header.
 * @property {string} drawer - Task drawer surface and stacking rules under 900 px.
 * @property {string} drawerHead - Drawer header row.
 * @property {string} drawerClose - Drawer close control with a 28 px minimum target.
 * @property {string} drawerTitle - Drawer task title.
 * @property {string} drawerMeta - Drawer status/parent/source/branch meta line.
 * @property {string} dotSep - Meta separator dot.
 * @property {string} waiting - Button of the drawer that opens the checks window.
 * @property {string} checksBody - Column of the checks window.
 * @property {string} drawerSection - One labelled drawer section.
 * @property {string} fieldLabel - Uppercase field label of every drawer section.
 * @property {string} assignee - Assignee summary row surface.
 * @property {string} avatar - Drawer avatar (22 px) over the avatar base; dark mode flips the initials to `dark:text-gray-950`.
 * @property {string} assigneeName - Assignee label with ellipsis.
 * @property {string} routeChip - Route-kind chip layout only; its colour comes from `routeTone`.
 * @property {string} graphNode - Subtask graph node button, neutral state.
 * @property {string} graphIcon - Subtask graph node status glyph, neutral state; muted text uses `text-gray-600` on `bg-gray-100` for AA in light mode.
 * @property {string} graphTitle - Subtask graph node title with ellipsis.
 * @property {string} timeline - Activity timeline list with its rail.
 * @property {string} tl - One activity entry with its dot marker; the dot colour comes from
 * `tlTone` (the base carries no `before:bg-*`).
 * @property {string} tlTime - Activity time in monospace.
 * @property {string} cost - Budget cost table surface.
 * @property {string} costRow - One cost row.
 * @property {string} costValue - Emphasised cost value.
 * @property {string} select - Library select surface (`ngx-decaf-select`) for the agent/workflow pickers.
 * @property {string} routeActions - Conversation action row.
 * @property {string} routeStatus - Route success feedback.
 * @property {string} routeError - Route failure feedback.
 * @property {string} drawerText - Drawer description body text.
 * @property {string} budgetRow - Budget summary row.
 * @property {string} mono - Monospace value text.
 * @property {string} drawerActions - Bottom action row of the drawer.
 * @property {string} action - Secondary action button base.
 * @property {string} actionPrimary - Brand primary action, repeating the action base.
 * @property {string} actionGhost - Transparent secondary action, repeating the action base.
 * @property {Readonly<Record<'high' | 'critical', string>>} priorityTone - Complete priority pill
 * per priority that has one; other priorities keep the neutral `priority` base.
 * @property {Readonly<Record<'agent' | 'workflow' | 'chat', string>>} routeTone - Colour-only
 * route-kind chip per `routeKind` result, composed over the colourless `routeChip` base.
 * @property {Readonly<Record<'done' | 'in_progress', string>>} nodeTone - Complete subtask graph
 * node per node status; other statuses keep the neutral `graphNode` base.
 * @property {Readonly<Record<'done' | 'in_progress', string>>} nodeIcon - Complete subtask graph
 * glyph per node status; other statuses keep the neutral `graphIcon` base.
 * @property {Readonly<Record<'done' | 'run', string>>} tlTone - Colour-only activity dot per
 * activity entry tone, composed over the `tl` base (which carries no `before:bg-*`).
 * @interface IHarnessBoardPageTheme
 * @memberOf module:harness-ui/board/harness-board-page/theme
 */
export interface IHarnessBoardPageTheme {
  readonly root: string;
  readonly header: string;
  readonly title: string;
  readonly toolbar: string;
  readonly workarea: string;
  readonly board: string;
  readonly filterScope: string;
  readonly filterAgent: string;
  readonly filterSource: string;
  readonly noResultActions: string;
  readonly card: string;
  readonly cardBusy: string;
  readonly cardSelected: string;
  readonly cardTop: string;
  readonly cardId: string;
  readonly priority: string;
  readonly spacer: string;
  readonly cardTitle: string;
  readonly cardMeta: string;
  readonly subs: string;
  readonly cardFoot: string;
  readonly avatarSm: string;
  readonly cardAssignee: string;
  readonly pillRun: string;
  readonly drawer: string;
  readonly drawerHead: string;
  readonly drawerClose: string;
  readonly drawerTitle: string;
  readonly drawerMeta: string;
  readonly dotSep: string;
  readonly drawerSection: string;
  readonly fieldLabel: string;
  readonly waiting: string;
  readonly checksBody: string;
  readonly assignee: string;
  readonly avatar: string;
  readonly assigneeName: string;
  readonly routeChip: string;
  readonly graphNode: string;
  readonly graphIcon: string;
  readonly graphTitle: string;
  readonly timeline: string;
  readonly tl: string;
  readonly tlTime: string;
  readonly cost: string;
  readonly costRow: string;
  readonly costValue: string;
  readonly select: string;
  readonly routeActions: string;
  readonly routeStatus: string;
  readonly routeError: string;
  readonly drawerText: string;
  readonly budgetRow: string;
  readonly mono: string;
  readonly drawerActions: string;
  readonly action: string;
  readonly actionPrimary: string;
  readonly actionGhost: string;
  readonly priorityTone: Readonly<Record<'high' | 'critical', string>>;
  readonly routeTone: Readonly<Record<'agent' | 'workflow' | 'chat', string>>;
  readonly nodeTone: Readonly<Record<'done' | 'in_progress', string>>;
  readonly nodeIcon: Readonly<Record<'done' | 'in_progress', string>>;
  readonly tlTone: Readonly<Record<'done' | 'run', string>>;
}

/** @description Tailwind classes consumed by the board page template. @const harnessBoardPageTheme @type {IHarnessBoardPageTheme} */
export const harnessBoardPageTheme = {
  root:
    'dcf-harness-board-page flex h-full min-h-0 flex-col gap-3 bg-gray-50 p-3 text-gray-900 max-[480px]:p-2 dark:bg-gray-950 dark:text-white',
  header: 'flex flex-wrap items-center gap-2',
  title: 'm-0 text-[length:calc(var(--dcf-font-size)*17.6/14)] font-bold text-gray-900 dark:text-white',
  toolbar: 'ms-auto flex flex-wrap items-center gap-1.5',
  workarea:
    'flex min-h-0 flex-1 gap-3 max-[900px]:flex-col',
  board:
    'min-h-0 min-w-0 flex-1 overflow-x-auto min-[641px]:[&_ngx-decaf-kanban-column]:flex-[0_0_16.5rem] min-[641px]:[&_ngx-decaf-kanban-column]:min-w-[15rem] min-[641px]:[&_ngx-decaf-kanban-column]:max-w-[18rem]',
  filterScope: 'w-44',
  filterAgent: 'w-44',
  filterSource: 'w-40',
  noResultActions: 'flex justify-end',
  card:
    'flex flex-col gap-1.5 rounded-[10px] bg-white dark:bg-white/[0.03]',
  cardBusy:
    'flex flex-col gap-1.5 rounded-[10px] bg-white opacity-60 dark:bg-white/[0.03]',
  cardSelected:
    'flex flex-col gap-1.5 rounded-[10px] bg-white ring-2 ring-primary-500/25 dark:bg-white/[0.03] dark:ring-primary-400/25',
  cardTop: 'flex items-center gap-1.5',
  cardId: 'font-mono text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  priority:
    'inline-flex h-[18px] items-center rounded-full bg-gray-100 px-[7px] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-semibold text-gray-600 dark:bg-white/10 dark:text-gray-400',
  spacer: 'flex-1',
  cardTitle:
    'text-[length:calc(var(--dcf-font-size)*12.5/14)] leading-[1.4] font-semibold text-gray-900 dark:text-white',
  cardMeta: 'text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  subs: 'flex items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*10.5/14)] text-gray-500 dark:text-gray-400',
  cardFoot:
    'flex items-center gap-1.5 border-t border-gray-200 pt-2 text-[length:calc(var(--dcf-font-size)*11/14)] text-gray-500 dark:border-gray-700 dark:text-gray-400',
  avatarSm:
    'grid h-5 w-5 place-items-center rounded-[7px] bg-primary-600 text-[length:calc(var(--dcf-font-size)*9/14)] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
  cardAssignee: 'max-w-36 truncate',
  pillRun:
    'inline-flex h-[18px] items-center whitespace-nowrap rounded-full bg-primary-100 px-[7px] text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold text-primary-700 dark:bg-primary-500/15 dark:text-primary-400',
  drawer:
    'flex w-[340px] flex-none flex-col gap-3 overflow-y-auto rounded-xl border border-gray-200 bg-white p-3.5 shadow-theme-sm max-[900px]:w-full max-[900px]:max-h-[46%] dark:border-gray-700 dark:bg-white/[0.03]',
  drawerHead: 'flex items-center gap-1.5',
  drawerClose:
    'inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded border-0 bg-transparent text-base text-gray-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-400 dark:focus-visible:outline-primary-400',
  drawerTitle:
    'm-0 text-sm leading-[1.35] font-bold text-gray-900 dark:text-white',
  drawerMeta:
    'm-0 flex items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-500 dark:text-gray-400',
  dotSep: 'opacity-60',
  drawerSection: 'flex flex-col gap-[5px]',
  fieldLabel:
    'text-[length:calc(var(--dcf-font-size)*10.5/14)] font-bold tracking-[0.06em] text-gray-500 uppercase dark:text-gray-400',
  waiting: 'self-start',
  checksBody: 'flex flex-col gap-3',
  assignee:
    'flex items-center gap-2 rounded-lg border border-gray-200 px-[9px] py-[7px] text-xs text-gray-900 dark:border-gray-700 dark:text-white',
  avatar:
    'grid h-[22px] w-[22px] place-items-center rounded-[7px] bg-primary-600 text-[length:calc(var(--dcf-font-size)*9/14)] font-bold text-white dark:bg-primary-500 dark:text-gray-950',
  assigneeName: 'truncate',
  routeChip: 'ms-auto rounded-full px-[7px] py-0.5 text-[length:calc(var(--dcf-font-size)*10/14)] font-semibold capitalize',
  graphNode:
    'flex w-full cursor-pointer items-center gap-2 rounded-lg border border-gray-200 bg-white px-[9px] py-[7px] text-start font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 [&+&]:mt-1.5 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white dark:focus-visible:outline-primary-400',
  graphIcon:
    'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-gray-100 text-[length:calc(var(--dcf-font-size)*9/14)] text-gray-600 dark:bg-white/10 dark:text-gray-400',
  graphTitle: 'truncate',
  timeline:
    'm-0 ms-[5px] list-none border-s-2 border-gray-200 ps-3 dark:border-gray-700',
  tl: "relative pb-2.5 text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-500 before:absolute before:-start-[18px] before:top-1 before:h-[7px] before:w-[7px] before:rounded-full before:border-2 before:border-white before:content-[''] dark:text-gray-400 dark:before:border-gray-900",
  tlTime: 'font-mono font-semibold text-gray-900 dark:text-white',
  cost: 'flex flex-col rounded-lg border border-gray-200 px-2.5 py-2 dark:border-gray-700',
  costRow:
    'flex items-center justify-between gap-2 py-[3px] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-500 dark:text-gray-400',
  costValue: 'text-gray-900 dark:text-white',
  select:
    'min-h-8 w-full rounded-lg border border-gray-300 bg-white px-2 text-xs text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  routeActions: 'flex flex-wrap gap-1.5',
  routeStatus:
    'm-0 rounded-lg border border-success-500 bg-success-50 px-[9px] py-[7px] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-success-700 dark:border-success-400 dark:bg-success-500/10 dark:text-success-400',
  routeError:
    'm-0 rounded-lg border border-error-500 bg-error-50 px-[9px] py-[7px] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-error-700 dark:border-error-400 dark:bg-error-500/10 dark:text-error-400',
  drawerText:
    'm-0 text-xs leading-normal text-gray-500 dark:text-gray-400',
  budgetRow:
    'flex items-center justify-between rounded-lg border border-gray-200 px-[9px] py-[7px] text-xs text-gray-900 dark:border-gray-700 dark:text-white',
  mono: 'font-mono text-gray-500 dark:text-gray-400',
  drawerActions: 'mt-auto flex flex-wrap justify-end gap-1.5',
  action:
    'min-h-8 cursor-pointer rounded-lg border border-gray-200 bg-gray-100 px-3 text-xs text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:bg-white/10 dark:text-white dark:focus-visible:outline-primary-400',
  actionPrimary:
    'min-h-8 cursor-pointer rounded-lg border border-primary-500 bg-primary-600 px-3 text-xs text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-primary-400 dark:bg-primary-500 dark:text-gray-950 dark:focus-visible:outline-primary-300',
  actionGhost:
    'min-h-8 cursor-pointer rounded-lg border border-gray-200 bg-transparent px-3 text-xs text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-white dark:focus-visible:outline-primary-400',
  priorityTone: {
    high: 'inline-flex h-[18px] items-center rounded-full bg-warning-100 px-[7px] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-semibold text-warning-700 dark:bg-warning-500/15 dark:text-warning-400',
    critical:
      'inline-flex h-[18px] items-center rounded-full bg-error-100 px-[7px] text-[length:calc(var(--dcf-font-size)*10.5/14)] font-semibold text-error-700 dark:bg-error-500/15 dark:text-error-400',
  },
  routeTone: {
    agent:
      'bg-secondary-light-100 text-secondary-light-700 dark:bg-secondary-light-500/15 dark:text-secondary-light-300',
    workflow: 'bg-success-100 text-success-700 dark:bg-success-500/15 dark:text-success-400',
    chat:
      'bg-secondary-light-100 text-secondary-light-700 dark:bg-secondary-light-500/15 dark:text-secondary-light-300',
  },
  nodeTone: {
    done: 'flex w-full cursor-pointer items-center gap-2 rounded-lg border border-success-400 bg-white px-[9px] py-[7px] text-start font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 [&+&]:mt-1.5 dark:border-success-600 dark:bg-white/[0.03] dark:text-white dark:focus-visible:outline-primary-400',
    in_progress:
      'flex w-full cursor-pointer items-center gap-2 rounded-lg border border-primary-500 bg-primary-50 px-[9px] py-[7px] text-start font-[inherit] text-[length:calc(var(--dcf-font-size)*11.5/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 [&+&]:mt-1.5 dark:border-primary-400 dark:bg-primary-500/10 dark:text-white dark:focus-visible:outline-primary-400',
  },
  nodeIcon: {
    done: 'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-success-100 text-[length:calc(var(--dcf-font-size)*9/14)] text-success-700 dark:bg-success-500/15 dark:text-success-400',
    in_progress:
      'inline-grid h-[18px] w-[18px] place-items-center rounded-full bg-primary-100 text-[length:calc(var(--dcf-font-size)*9/14)] text-primary-700 dark:bg-primary-500/15 dark:text-primary-400',
  },
  tlTone: {
    done: 'before:bg-success-500 dark:before:bg-success-400',
    run: 'before:bg-primary-500 dark:before:bg-primary-400',
  },
} as const satisfies IHarnessBoardPageTheme;
