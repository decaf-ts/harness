/**
 * @module gen-ui/components/scene3d/theme
 * @description Tailwind class slots of the GenUI 3D scene renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiScene3dComponent}. Every slot is a plain
 * Tailwind class string; a class that changes between palettes carries its `dark:` counterpart in
 * the same string. Colours come only from the library palette (`gray-*`, `white`): the caption
 * reads `text-gray-900 dark:text-white`, the stage keeps its own `bg-gray-50 dark:bg-white/[0.06]`
 * surface because the WebGL canvas is alpha-rendered, and the failure line uses the AA-safe
 * `text-gray-600 dark:text-gray-400` pairing. Only the root keeps the non-BEM `dcf-genui-scene`
 * hook; structure is exposed through `data-slot` attributes. The engine colours are two more
 * kit classes, read back through the computed style.
 */

/**
 * @description Tailwind class slots rendered by the 3D scene renderer.
 * @summary The slots of the `scene3d` node: the canvas host, the optional title caption, the
 * localized failure paragraph and the imperatively created canvas element classes.
 * @property {string} root - Canvas host hook, stage sizing and surface, joined with `className`.
 * @property {string} title - Caption of the optional scene title.
 * @property {string} empty - Localized failure and preparing paragraph.
 * @property {string} retry - Retry action shown after an engine failure.
 * @property {string} canvas - Classes assigned to the imperatively created WebGL canvas.
 * @property {string} meshColor - Kit class whose text colour the meshes take.
 * @property {string} lightColor - Kit class whose text colour the lights take.
 * @interface IGenuiScene3dTheme
 * @memberOf module:gen-ui/components/scene3d/theme
 */
export interface IGenuiScene3dTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly retry: string;
  readonly canvas: string;
  readonly meshColor: string;
  readonly lightColor: string;
}

/**
 * @description Theme of the 3D scene renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiScene3dTheme} is covered. Only the root keeps the non-BEM
 * `dcf-genui-scene` hook; the published `genui-scene*`/`genui-empty` hooks were converted into
 * palette utilities and `data-slot` attributes.
 * @const genuiScene3dTheme
 * @type {IGenuiScene3dTheme}
 * @memberOf module:gen-ui/components/scene3d/theme
 */
export const genuiScene3dTheme = {
  root: "dcf-genui-scene h-[280px] w-full overflow-hidden rounded-lg bg-gray-50 dark:bg-white/[0.06]",
  title: "m-0 mb-2 text-sm font-semibold text-gray-900 dark:text-white",
  empty:
    "m-0 rounded-md bg-gray-50 px-2 py-[0.4rem] text-xs text-gray-600 dark:bg-white/[0.06] dark:text-gray-400",
  retry:
    "m-0 mt-2 cursor-pointer rounded-lg border border-gray-200 bg-transparent px-2 py-1 text-xs font-medium text-gray-900 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-500 dark:border-gray-700 dark:text-white dark:hover:bg-white/10 dark:focus-visible:outline-primary-400",
  canvas: "block h-full w-full",
  meshColor: "text-primary",
  lightColor: "text-white",
} as const satisfies IGenuiScene3dTheme;
