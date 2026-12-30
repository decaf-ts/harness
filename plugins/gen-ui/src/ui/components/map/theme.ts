/**
 * @module gen-ui/components/map/theme
 * @description Tailwind class slots of the GenUI map renderer (live MapLibre and offline schematic).
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiMapComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`, `secondary-light-*`
 * and `warning-*`): muted text uses the AA-safe `text-gray-500 dark:text-gray-400` pairing on
 * neutral surfaces and `text-gray-600 dark:text-gray-400` on tinted or hoverable controls,
 * surfaces use `bg-white dark:bg-white/[0.03]` or `bg-gray-50 dark:bg-white/[0.06]` and borders
 * use `border-gray-200 dark:border-gray-700`. State is expressed by ARIA and `data-selected`
 * attributes plus full replacement slots (`markerSelected`, `pinSelected`, `itemSelected`); only
 * the root keeps the non-BEM `dcf-genui-map` hook. The component stylesheet keeps only the host
 * geometry.
 */

/**
 * @description Tailwind class slots rendered by the map renderer.
 * @summary The slots of the `map` node: the figure root, its title and empty state, the schematic
 * SVG canvas, surface, routes and markers (with the selected state), the live MapLibre container,
 * the live marker pins (with the selected state), the location list (with its base option, its
 * selected option and its description) and the note. Every slot is a utility class string;
 * modifier slots repeat their base classes so one class binding paints the whole element.
 * @property {string} root - Figure root hook, joined with `className`.
 * @property {string} title - Optional figcaption title.
 * @property {string} empty - Empty-state paragraph.
 * @property {string} canvas - Schematic SVG canvas geometry.
 * @property {string} surface - Schematic SVG surface rectangle paint.
 * @property {string} route - Schematic route polyline paint.
 * @property {string} marker - Schematic location marker group paint.
 * @property {string} markerSelected - Selected schematic marker group paint (full replacement).
 * @property {string} map - Live MapLibre container (explicit height, frame).
 * @property {string} pin - Live marker button base classes and accent fill.
 * @property {string} pinSelected - Selected live marker button (full replacement, amber fill).
 * @property {string} list - Location list layout.
 * @property {string} item - Location list option, neutral state.
 * @property {string} itemSelected - Location list option, selected state (full replacement).
 * @property {string} itemDesc - Location description line inside an option.
 * @property {string} note - Offline/loading note.
 * @property {string} retry - Retry action shown after the engine could not be prepared.
 * @interface IGenuiMapTheme
 * @memberOf module:gen-ui/components/map/theme
 */
export interface IGenuiMapTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly canvas: string;
  readonly surface: string;
  readonly route: string;
  readonly marker: string;
  readonly markerSelected: string;
  readonly map: string;
  readonly pin: string;
  readonly pinSelected: string;
  readonly list: string;
  readonly item: string;
  readonly itemSelected: string;
  readonly itemDesc: string;
  readonly note: string;
  readonly retry: string;
}

const ITEM_BASE =
  'flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border border-gray-200 px-2 py-1.5 text-start text-xs leading-[calc(var(--dcf-font-size)*20/14)] text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:focus-visible:outline-primary-400';
const PIN_BASE =
  'm-0 h-[0.875rem] w-[0.875rem] cursor-pointer rounded-full border-white p-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-800 dark:focus-visible:outline-primary-400';

/**
 * @description Tailwind classes consumed by the GenUI map renderer template.
 * @summary `as const satisfies` keeps every class string literal while the compiler enforces that
 * all slots of {@link IGenuiMapTheme} are covered. Only the root keeps the non-BEM `dcf-genui-map`
 * hook; the published `genui-map*` hooks were converted into palette utilities and the component
 * stylesheet keeps only the host geometry.
 * @const genuiMapTheme
 * @type {IGenuiMapTheme}
 * @memberOf module:gen-ui/components/map/theme
 */
export const genuiMapTheme = {
  root: 'dcf-genui-map block m-0 min-w-0',
  title: 'm-0 mb-2 font-semibold',
  empty: 'm-0 text-sm text-gray-500 dark:text-gray-400',
  canvas: 'block h-[220px] w-full',
  surface:
    'fill-gray-50 stroke-gray-300 [stroke-width:0.2] dark:fill-white/[0.06] dark:stroke-gray-700',
  route:
    'stroke-secondary-light-500 opacity-70 [stroke-width:0.6] dark:stroke-secondary-light-400',
  marker:
    'cursor-pointer fill-secondary-light-500 dark:fill-secondary-light-400',
  markerSelected: 'cursor-pointer fill-warning-500 dark:fill-warning-400',
  map: 'h-[320px] w-full overflow-hidden rounded-lg border border-gray-200 bg-gray-50 dark:border-gray-700 dark:bg-white/[0.06]',
  pin: `${PIN_BASE} border-2 bg-secondary-light-500 dark:bg-secondary-light-400`,
  pinSelected: `${PIN_BASE} border-[3px] bg-warning-500 dark:bg-warning-400`,
  list: 'm-0 mt-2 flex list-none flex-wrap items-start gap-2 p-0',
  item: `${ITEM_BASE} bg-transparent hover:bg-gray-50 dark:hover:bg-white/10`,
  itemSelected: `${ITEM_BASE} border-secondary-light-500 bg-gray-100 hover:bg-gray-100 dark:border-secondary-light-400 dark:bg-white/10 dark:hover:bg-white/10`,
  itemDesc: 'text-xs text-gray-600 dark:text-gray-400',
  note: 'm-0 mt-2 text-xs text-gray-500 dark:text-gray-400',
  retry:
    'mt-2 cursor-pointer rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-xs font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400',
} as const satisfies IGenuiMapTheme;
