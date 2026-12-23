/**
 * @module gen-ui/components/genui-diagram/theme
 * @description Tailwind class slots of the GenUI diagram renderer.
 * @summary Holds the class strings rendered by {@link GenuiDiagramComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`, `secondary-light-*`,
 * `primary-*`, `success-*`, `warning-*` and `error-*`): node fills stay light pastel tints in both
 * palettes with dark ink, the focal accent fill flips its ink to the dark contrast step, and every
 * connector stroke keeps >= 3:1 against the canvas. Only the root keeps the non-BEM
 * `dcf-genui-diagram` hook; structure and state are exposed through `data-slot`, `data-kind` and
 * `data-type` attributes. The component stylesheet keeps only the host geometry and compiles the
 * `_genui-palette.scss` dark mixin.
 */

/**
 * @description Fill and stroke class strings for one diagram node category.
 * @typedef {Object} GenuiDiagramPaint
 * @property {string} fill - Background fill utility classes for the node box.
 * @property {string} stroke - Border stroke utility classes for the node box.
 * @memberOf module:gen-ui/components/genui-diagram/theme
 */
export interface GenuiDiagramPaint {
  readonly fill: string;
  readonly stroke: string;
}

/**
 * @description Tailwind class slots rendered by the diagram renderer.
 * @summary The slots of the `diagram` node: the figure root, its heading, the localized empty
 * state, the canvas, the background zone paint and label, the routed connector paint per kind,
 * the connector label, the node category paints, and the label/sub/tag text with their focal
 * ink variants.
 * @property {string} root - Figure root hook, joined with `className`.
 * @property {string} title - Optional figcaption heading.
 * @property {string} empty - Localized empty-state paragraph.
 * @property {string} canvas - SVG canvas surface.
 * @property {string} zone - Background zone rectangle paint (dashed outline).
 * @property {string} zoneLabel - Background zone label text.
 * @property {Readonly<Record<'solid'|'dashed'|'accent'|'link', string>>} edgeKinds - Routed
 * connector paint per edge kind; unknown kinds fall back to `solid`.
 * @property {string} edgeLabel - Connector label text.
 * @property {Readonly<Record<'focal'|'backend'|'store'|'external'|'input'|'optional'|'security', GenuiDiagramPaint>>} types -
 * Node box fill and stroke per category.
 * @property {string} label - Fitted node label ink on the light node fills.
 * @property {string} labelFocal - Fitted node label ink on the focal accent fill.
 * @property {string} sub - Node sub-line ink on the light node fills.
 * @property {string} subFocal - Node sub-line ink on the focal accent fill.
 * @property {string} tag - Corner tag ink on the light node fills.
 * @property {string} tagFocal - Corner tag ink on the focal accent fill.
 * @interface IGenuiDiagramTheme
 * @memberOf module:gen-ui/components/genui-diagram/theme
 */
export interface IGenuiDiagramTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly canvas: string;
  readonly zone: string;
  readonly zoneLabel: string;
  readonly edgeKinds: Readonly<Record<"solid" | "dashed" | "accent" | "link", string>>;
  readonly edgeLabel: string;
  readonly types: Readonly<
    Record<"focal" | "backend" | "store" | "external" | "input" | "optional" | "security", GenuiDiagramPaint>
  >;
  readonly label: string;
  readonly labelFocal: string;
  readonly sub: string;
  readonly subFocal: string;
  readonly tag: string;
  readonly tagFocal: string;
}

/**
 * @description Theme of the diagram renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiDiagramTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-diagram` hook; the published `genui-diagram*`/`genui-empty` hooks were converted into
 * palette utilities and `data-slot` attributes.
 * @const genuiDiagramTheme
 * @type {IGenuiDiagramTheme}
 * @memberOf module:gen-ui/components/genui-diagram/theme
 */
export const genuiDiagramTheme = {
  root: "dcf-genui-diagram m-0 min-w-0",
  title: "m-0 mb-2 font-semibold text-gray-900 dark:text-white",
  empty: "m-0 text-gray-600 dark:text-gray-400",
  canvas: "h-auto w-full rounded-lg bg-gray-50 dark:bg-white/[0.06]",
  zone: "fill-none stroke-gray-500 [stroke-dasharray:4_3] dark:stroke-gray-400",
  zoneLabel: "fill-gray-600 text-[length:calc(var(--dcf-font-size)*9/14)] dark:fill-gray-300",
  edgeKinds: {
    solid: "fill-none stroke-gray-500 [stroke-width:1.2] dark:stroke-gray-400",
    dashed:
      "fill-none stroke-gray-500 [stroke-dasharray:4_3] [stroke-width:1.2] dark:stroke-gray-400",
    accent: "fill-none stroke-warning-700 [stroke-width:1.2] dark:stroke-warning-400",
    link: "fill-none stroke-tertiary-shade [stroke-width:1.2] dark:stroke-secondary-light-400",
  },
  edgeLabel: "fill-gray-600 text-[length:calc(var(--dcf-font-size)*8/14)] dark:fill-gray-300",
  types: {
    focal: {
      fill: "fill-secondary-light-500 dark:fill-secondary-light-400",
      stroke: "stroke-secondary-light-500 dark:stroke-secondary-light-400",
    },
    backend: {
      fill: "fill-secondary-light-100 dark:fill-secondary-light-50",
      stroke: "stroke-secondary-light-500 dark:stroke-secondary-light-700",
    },
    store: {
      fill: "fill-success-100 dark:fill-success-50",
      stroke: "stroke-success-700 dark:stroke-success-800",
    },
    external: {
      fill: "fill-warning-100 dark:fill-warning-50",
      stroke: "stroke-warning-700 dark:stroke-warning-800",
    },
    input: {
      fill: "fill-primary-100 dark:fill-primary-50",
      stroke: "stroke-primary-500 dark:stroke-primary-800",
    },
    optional: {
      fill: "fill-gray-100 dark:fill-gray-50",
      stroke: "stroke-gray-500 dark:stroke-gray-600",
    },
    security: {
      fill: "fill-error-100 dark:fill-error-50",
      stroke: "stroke-error-700 dark:stroke-error-800",
    },
  },
  label: "fill-gray-900 text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold dark:fill-gray-800",
  labelFocal: "fill-white text-[length:calc(var(--dcf-font-size)*11/14)] font-semibold dark:fill-gray-950",
  sub: "fill-gray-700 text-[length:calc(var(--dcf-font-size)*8/14)] dark:fill-gray-800",
  subFocal: "fill-white text-[length:calc(var(--dcf-font-size)*8/14)] dark:fill-gray-950",
  tag: "fill-gray-700 text-[length:calc(var(--dcf-font-size)*8/14)] dark:fill-gray-800",
  tagFocal: "fill-white text-[length:calc(var(--dcf-font-size)*8/14)] dark:fill-gray-950",
} as const satisfies IGenuiDiagramTheme;
