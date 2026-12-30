/**
 * @module harness-genui/ui/components/fence/theme
 * @description Tailwind class slots of the GenUI fence renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiFenceComponent}. The unresolved spec
 * and the muted hint take the terminal look ({@link terminalClasses}). The root keeps the
 * `dcf-genui-fence` hook; structure is exposed through `data-slot` attributes.
 */

import { terminalClasses } from "../../helpers/terminal-classes";

/**
 * @description Tailwind class slots rendered by the fence renderer.
 * @summary The slots of the fence: the additive root wrapper, the panel-routed hint and the
 * unresolved-spec fallback pre.
 * @property {string} root - Root wrapper hook and preserved whitespace, joined with caller classes.
 * @property {string} panel - Panel-routed hint line.
 * @property {string} fallback - Unresolved-spec `<pre>` fallback.
 * @interface IGenuiFenceTheme
 * @memberOf module:harness-genui/ui/components/fence/theme
 */
export interface IGenuiFenceTheme {
  readonly root: string;
  readonly panel: string;
  readonly fallback: string;
}

/**
 * @description Theme of the fence renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiFenceTheme} is covered.
 * @const genuiFenceTheme
 * @type {IGenuiFenceTheme}
 * @memberOf module:harness-genui/ui/components/fence/theme
 */
export const genuiFenceTheme = {
  root: "dcf-genui-fence whitespace-pre-wrap",
  panel: `my-2 block text-sm ${terminalClasses.muted}`,
  fallback: `my-2 overflow-auto text-xs ${terminalClasses.block}`,
} as const satisfies IGenuiFenceTheme;
