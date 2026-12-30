/**
 * @module harness-genui/ui/components/action-provenance/theme
 * @description Tailwind class slots of the GenUI action provenance renderer.
 * @summary Holds the class strings rendered by {@link DcfHarnessGenUiActionProvenanceComponent}. The
 * payload takes the inner block of the terminal look ({@link terminalClasses}); the status fill comes
 * from `ngx-decaf-badge`. The root keeps the `dcf-genui-action-provenance` hook; structure and state
 * are exposed through `data-slot` and `data-status` attributes.
 */

import { terminalClasses } from "../../helpers/terminal-classes";

/**
 * @description Tailwind class slots rendered by the provenance renderer.
 * @summary The slots of the provenance surface: the status root, the action name code, the payload
 * details block, its JSON pre and the truncated payload summary. Structure is exposed through
 * `data-slot` attributes, so no other class hook is needed.
 * @property {string} root - Status root hook and layout utilities, joined with caller classes.
 * @property {string} name - Action name code emphasis.
 * @property {string} details - Payload `<details>` block (full row).
 * @property {string} json - Pretty-printed payload `<pre>` surface.
 * @property {string} summary - Truncated payload summary code.
 * @interface IGenuiActionProvenanceTheme
 * @memberOf module:harness-genui/ui/components/action-provenance/theme
 */
export interface IGenuiActionProvenanceTheme {
  readonly root: string;
  readonly name: string;
  readonly details: string;
  readonly json: string;
  readonly summary: string;
}

/**
 * @description Theme of the GenUI action provenance renderer.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IGenuiActionProvenanceTheme} is covered.
 * @const genuiActionProvenanceTheme
 * @type {IGenuiActionProvenanceTheme}
 * @memberOf module:harness-genui/ui/components/action-provenance/theme
 */
export const genuiActionProvenanceTheme = {
  root: `dcf-genui-action-provenance mt-2 flex flex-wrap items-center gap-2 text-xs ${terminalClasses.muted}`,
  name: "font-semibold",
  details: "basis-full",
  json: `m-0 mt-1 max-h-40 overflow-auto ${terminalClasses.block}`,
  summary: "min-w-0 basis-full truncate",
} as const satisfies IGenuiActionProvenanceTheme;
