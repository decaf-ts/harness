/**
 * @module harness-genui/ui/components/block/theme
 * @description Tailwind class slots of the GenUI block renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiBlockComponent}. The frame, the ink,
 * the title and the muted text are the terminal look ({@link terminalClasses}). The root keeps the
 * `dcf-genui-block` hook; structure is exposed through `data-slot` attributes.
 */

import { terminalClasses } from "../../helpers/terminal-classes";

/**
 * @description Tailwind class slots rendered by the block renderer.
 * @summary The slots of the block surface: the section root, its optional title header, the
 * heading, the items container and the panel fallback line. Structure is exposed through
 * `data-slot` attributes.
 * @property {string} root - Section root hook and surface/layout utilities, joined with caller classes.
 * @property {string} docked - Root of a block inside a frame of its host: no border of its own.
 * @property {string} header - Optional title header.
 * @property {string} title - Spec title heading.
 * @property {string} items - Items container holding the node tree.
 * @property {string} panelHint - Panel fallback paragraph.
 * @interface IGenuiBlockTheme
 * @memberOf module:harness-genui/ui/components/block/theme
 */
export interface IGenuiBlockTheme {
  readonly root: string;
  readonly docked: string;
  readonly header: string;
  readonly title: string;
  readonly items: string;
  readonly panelHint: string;
}

/**
 * @description Theme of the GenUI block renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiBlockTheme} is covered.
 * @const genuiBlockTheme
 * @type {IGenuiBlockTheme}
 * @memberOf module:harness-genui/ui/components/block/theme
 */
export const genuiBlockTheme = {
  root: `dcf-genui-block flex flex-col gap-3 ${terminalClasses.root} ${terminalClasses.ink}`,
  docked: `dcf-genui-block flex flex-col gap-3 ${terminalClasses.ink}`,
  header: "flex items-center gap-2",
  title: terminalClasses.title,
  items: "flex flex-col",
  panelHint: `m-0 text-sm ${terminalClasses.muted}`,
} as const satisfies IGenuiBlockTheme;
