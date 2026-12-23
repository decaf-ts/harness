/**
 * @module gen-ui/components/genui-social-post/theme
 * @description Tailwind class slots of the GenUI social post renderer.
 * @summary Holds the class strings rendered by {@link GenuiSocialPostComponent}. Every slot is a
 * plain Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string. Colours come only from the library palette (`gray-*`, `white`,
 * `secondary-light-*`, `success-*`, `warning-*` and `error-*`): muted text uses the AA-safe
 * `text-gray-500 dark:text-gray-400` pairing on neutral surfaces, links use
 * `text-secondary-light-700 dark:text-secondary-light-400`, state inks use the 700/400 tone tails
 * (`warning-700 dark:warning-400`, `error-700 dark:error-400`), surfaces use
 * `bg-white dark:bg-white/[0.03]` and borders use `border-gray-200 dark:border-gray-700`. State
 * travels through ARIA and `data-*` attributes plus full replacement slots (`rootX`,
 * `rootLinkedIn`, `xPostFollow`, `counterNear`, `counterError`, `counterFillNear`,
 * `counterFillError`, `deviceOptionActive`). The component stylesheet keeps only the host
 * geometry and the `_genui-palette.scss` dark mixin.
 */

/**
 * @description Tailwind class slots rendered by the social post renderer.
 * @summary The slots of the `x-post` and `linkedin-post` nodes: the article root with its two
 * variant modifiers, the X thread card pieces (gutter, avatar and its two sizes, thread line, body,
 * header, name, verified badge, meta, text, media, quote, footer and counter ring with
 * its state variants), the thread rejection summary, the LinkedIn feed pieces (wrapper, header,
 * author block, text, fold, media and actions), the fold bar with its note and device switch, and
 * the inline entity span. Modifier slots repeat their base classes so one class binding paints the
 * whole element.
 * @property {string} root - Article root layout, border, surface and text colour.
 * @property {string} rootX - X variant modifier of the root (max width, radius, overflow).
 * @property {string} rootLinkedIn - LinkedIn variant modifier of the root (radius, padding, overflow).
 * @property {string} xPost - One X thread card (first post spacing).
 * @property {string} xPostFollow - Follow-up X thread card spacing (full replacement).
 * @property {string} xGutter - X card gutter column.
 * @property {string} avatar - Avatar image or initials base layout.
 * @property {string} avatarX - X avatar size (40px box, 16px initials).
 * @property {string} avatarLi - LinkedIn avatar size (48px box, 19px initials).
 * @property {string} threadLine - X thread connector line.
 * @property {string} xBody - X card body column.
 * @property {string} xHeader - X author header row.
 * @property {string} xName - Author display name.
 * @property {string} verified - Verified badge icon colour and size.
 * @property {string} xMeta - Secondary X header text.
 * @property {string} xText - X post text block.
 * @property {string} media - Attachment grid base (data-count column/row templates).
 * @property {string} xMedia - X attachment grid frame (border, radius, top margin).
 * @property {string} liMedia - LinkedIn attachment grid frame (top margin, horizontal edges).
 * @property {string} mediaImage - Attachment image cell filling the grid track.
 * @property {string} mediaImageSingle - Single attachment image (intrinsic height, capped height).
 * @property {string} mediaPlaceholder - Attachment image placeholder tint behind the image.
 * @property {string} xQuote - Quoted post block.
 * @property {string} xQuoteText - Quoted post text.
 * @property {string} xFooter - X card footer row.
 * @property {string} counter - Weighted-character counter, neutral state (`role="status"`).
 * @property {string} counterNear - Weighted-character counter, near-limit state (full replacement).
 * @property {string} counterError - Weighted-character counter, over/invalid state (full replacement).
 * @property {string} counterTrack - Counter ring track.
 * @property {string} counterFill - Counter ring progress, neutral state.
 * @property {string} counterFillNear - Counter ring progress, near-limit state (full replacement).
 * @property {string} counterFillError - Counter ring progress, over/invalid state (full replacement).
 * @property {string} counterText - Counter text (tabular numerals).
 * @property {string} summary - Thread rejection summary.
 * @property {string} liWrap - LinkedIn wrapper carrying the device attribute (query container group).
 * @property {string} liHeader - LinkedIn author header.
 * @property {string} liAuthor - LinkedIn author block.
 * @property {string} liName - LinkedIn author name.
 * @property {string} liHeadline - LinkedIn author headline.
 * @property {string} liMeta - LinkedIn timestamp/visibility line.
 * @property {string} globe - LinkedIn visibility globe icon.
 * @property {string} liText - LinkedIn post text block.
 * @property {string} liInline - Inline text span inside the LinkedIn body.
 * @property {string} seeMore - Fold toggle button.
 * @property {string} liActions - LinkedIn action row.
 * @property {string} foldBar - Fold note and device switch bar.
 * @property {string} foldNote - Fold budget or over-limit note (data-level over styling).
 * @property {string} deviceSwitch - Desktop/mobile segmented switch frame.
 * @property {string} deviceOption - Device switch option, neutral state.
 * @property {string} deviceOptionActive - Device switch option, pressed state (full replacement).
 * @property {string} entity - Auto-linked mention, hashtag or URL span.
 * @interface IGenuiSocialPostTheme
 * @memberOf module:gen-ui/components/genui-social-post/theme
 */
export interface IGenuiSocialPostTheme {
  readonly root: string;
  readonly rootX: string;
  readonly rootLinkedIn: string;
  readonly xPost: string;
  readonly xPostFollow: string;
  readonly xGutter: string;
  readonly avatar: string;
  readonly avatarX: string;
  readonly avatarLi: string;
  readonly threadLine: string;
  readonly xBody: string;
  readonly xHeader: string;
  readonly xName: string;
  readonly verified: string;
  readonly xMeta: string;
  readonly xText: string;
  readonly media: string;
  readonly xMedia: string;
  readonly liMedia: string;
  readonly mediaImage: string;
  readonly mediaImageSingle: string;
  readonly mediaPlaceholder: string;
  readonly xQuote: string;
  readonly xQuoteText: string;
  readonly xFooter: string;
  readonly counter: string;
  readonly counterNear: string;
  readonly counterError: string;
  readonly counterTrack: string;
  readonly counterFill: string;
  readonly counterFillNear: string;
  readonly counterFillError: string;
  readonly counterText: string;
  readonly summary: string;
  readonly liWrap: string;
  readonly liHeader: string;
  readonly liAuthor: string;
  readonly liName: string;
  readonly liHeadline: string;
  readonly liMeta: string;
  readonly globe: string;
  readonly liText: string;
  readonly liInline: string;
  readonly seeMore: string;
  readonly liActions: string;
  readonly foldBar: string;
  readonly foldNote: string;
  readonly deviceSwitch: string;
  readonly deviceOption: string;
  readonly deviceOptionActive: string;
  readonly entity: string;
}

const COUNTER_BASE =
  'inline-flex items-center gap-1.5 text-[length:calc(var(--dcf-font-size)*13/14)] leading-[calc(var(--dcf-font-size)*16/14)] tabular-nums';
const COUNTER_FILL_BASE =
  'fill-none [stroke-linecap:round] [stroke-width:2]';
const DEVICE_OPTION_BASE =
  'cursor-pointer border-0 px-2.5 py-[3px] [font:inherit] focus-visible:outline-2 focus-visible:-outline-offset-2';
const MEDIA_GRID =
  'grid gap-0.5 overflow-hidden data-[count=2]:aspect-video data-[count=2]:grid-cols-2 data-[count=3]:aspect-video data-[count=3]:grid-cols-2 data-[count=3]:grid-rows-2 data-[count=4]:aspect-video data-[count=4]:grid-cols-2 data-[count=4]:grid-rows-2';

/**
 * @description Tailwind classes consumed by the GenUI social post renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiSocialPostTheme} are covered. The published `genui-social*` hooks were
 * converted into palette utilities and the component stylesheet keeps only the host geometry and
 * the dark palette mixin.
 * @const genuiSocialPostTheme
 * @type {IGenuiSocialPostTheme}
 * @memberOf module:gen-ui/components/genui-social-post/theme
 */
export const genuiSocialPostTheme = {
  root: 'dcf-genui-social box-border min-w-0 border border-gray-200 bg-white text-left font-sans text-gray-900 dark:border-gray-700 dark:bg-white/[0.03] dark:text-white',
  rootX: 'max-w-[598px] overflow-hidden rounded-2xl',
  rootLinkedIn: 'overflow-hidden rounded-lg pb-1',
  xPost: 'flex gap-3 px-4 pt-3 pb-1',
  xPostFollow: 'flex gap-3 px-4 pt-1 pb-1',
  xGutter: 'flex w-10 flex-none flex-col items-center',
  avatar:
    'grid flex-none place-items-center rounded-full! object-cover text-white font-bold leading-none select-none',
  avatarX: 'h-10 w-10 text-base',
  avatarLi: 'h-12 w-12 text-[length:calc(var(--dcf-font-size)*19/14)]',
  threadLine: 'mt-1 -mb-2 min-h-3 w-0.5 flex-1 rounded-[1px] bg-gray-200 dark:bg-gray-700',
  xBody: 'min-w-0 flex-1 pb-2',
  xHeader: 'flex min-w-0 flex-wrap items-center gap-1 text-[length:calc(var(--dcf-font-size)*15/14)] leading-[calc(var(--dcf-font-size)*20/14)]',
  xName: 'font-bold [overflow-wrap:anywhere]',
  verified: 'h-[18px] w-[18px] flex-none text-secondary-light-700 dark:text-secondary-light-400',
  xMeta: 'text-gray-500 dark:text-gray-400',
  xText: 'mt-0.5 text-[length:calc(var(--dcf-font-size)*15/14)] leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap [overflow-wrap:anywhere]',
  media: MEDIA_GRID,
  xMedia: 'mt-3 rounded-2xl border border-gray-200 dark:border-gray-700',
  liMedia: 'mt-2 border-y border-gray-200 dark:border-gray-700',
  mediaImage: 'block h-full w-full min-h-0 object-cover',
  mediaImageSingle: 'block h-auto w-full max-h-[510px] min-h-0 object-cover',
  mediaPlaceholder: 'bg-gray-100 dark:bg-white/[0.06]',
  xQuote: 'mt-3 rounded-2xl border border-gray-200 p-3 dark:border-gray-700',
  xQuoteText: 'mt-0.5 text-[length:calc(var(--dcf-font-size)*15/14)] leading-[calc(var(--dcf-font-size)*20/14)] whitespace-pre-wrap [overflow-wrap:anywhere]',
  xFooter: 'mt-2 flex justify-end',
  counter: `${COUNTER_BASE} text-gray-500 dark:text-gray-400`,
  counterNear: `${COUNTER_BASE} text-warning-700 dark:text-warning-400`,
  counterError: `${COUNTER_BASE} font-bold text-error-700 dark:text-error-400`,
  counterTrack: 'fill-none stroke-gray-200 [stroke-width:2] dark:stroke-gray-700',
  counterFill: `${COUNTER_FILL_BASE} stroke-secondary-light-500 dark:stroke-secondary-light-400`,
  counterFillNear: `${COUNTER_FILL_BASE} stroke-warning-700 dark:stroke-warning-400`,
  counterFillError: `${COUNTER_FILL_BASE} stroke-error-700 dark:stroke-error-400`,
  counterText: 'tabular-nums',
  summary: 'py-2 ps-[68px] pr-4 text-[length:calc(var(--dcf-font-size)*13/14)] font-semibold text-error-700 dark:text-error-400',
  liWrap:
    'group grid max-w-[555px] min-w-0 gap-2 data-[device=mobile]:max-w-[390px]',
  liHeader: 'flex gap-2 px-4 pt-3',
  liAuthor: 'flex min-w-0 flex-col',
  liName: 'text-sm leading-[calc(var(--dcf-font-size)*20/14)] font-semibold [overflow-wrap:anywhere]',
  liHeadline:
    'line-clamp-2 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400',
  liMeta:
    'inline-flex items-center gap-1 text-xs leading-[calc(var(--dcf-font-size)*16/14)] text-gray-500 [overflow-wrap:anywhere] dark:text-gray-400',
  globe: 'inline-flex flex-none',
  liText: 'px-4 pt-2 text-sm leading-[calc(var(--dcf-font-size)*20/14)] [overflow-wrap:anywhere]',
  liInline: 'inline whitespace-pre-wrap',
  seeMore:
    'ms-0.5 inline cursor-pointer border-0 bg-transparent p-0 [font:inherit] font-semibold text-gray-500 hover:text-secondary-light-700 hover:underline focus-visible:rounded-[2px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:text-gray-400 dark:hover:text-secondary-light-400 dark:focus-visible:outline-primary-400',
  liActions:
    'mx-4 mt-2 flex justify-around border-t border-gray-200 pt-1.5 text-sm leading-[calc(var(--dcf-font-size)*20/14)] font-semibold text-gray-500 [&>span]:px-2 [&>span]:py-1.5 group-data-[device=mobile]:text-xs dark:border-gray-700 dark:text-gray-400',
  foldBar:
    'flex flex-wrap items-center gap-x-2.5 gap-y-1.5 text-xs text-gray-500 dark:text-gray-400',
  foldNote:
    'flex-[1_1_260px] leading-[1.45] data-[level=over]:basis-full data-[level=over]:font-semibold data-[level=over]:text-error-700 data-[level=over]:dark:text-error-400',
  deviceSwitch: 'inline-flex overflow-hidden rounded-lg border border-gray-200 dark:border-gray-700',
  deviceOption: `${DEVICE_OPTION_BASE} bg-transparent text-gray-600 focus-visible:outline-primary-500 dark:text-gray-400 dark:focus-visible:outline-primary-400`,
  deviceOptionActive: `${DEVICE_OPTION_BASE} bg-secondary-light-700 font-semibold text-white focus-visible:outline-white dark:bg-secondary-light-400 dark:text-gray-950 dark:focus-visible:outline-gray-950`,
  entity: 'text-secondary-light-700 dark:text-secondary-light-400',
} as const satisfies IGenuiSocialPostTheme;
