/**
 * @module harness-ui/workflow/harness-block-inspector/theme
 * @description Tailwind class slots of the workflow block inspector.
 * @summary Holds the class strings rendered by {@link HarnessBlockInspector}. Every slot is a
 * plain Tailwind class string; a class that changes between palettes carries its `dark:`
 * counterpart in the same string, and every colour comes from the library palette. Gated slots
 * (`empty`, the routing rows, the execution group and the kind-specific fields) render only
 * for the block kinds that own them.
 */

/**
 * @description Tailwind class slots rendered by the block inspector.
 * @summary Colors come from the palette (`gray-*`, `white`, `primary-*`, `error-*`); there is no
 * off-palette hex. Text-like controls carry the library focus pattern, and the destructive remove
 * button keeps the error palette in both palettes.
 * @property {string} root - Root column flow of the inspector.
 * @property {string} title - Inspector heading typography.
 * @property {string} empty - Empty-state line rendered with `role="status"`.
 * @property {string} field - One label/control column (also the kind row).
 * @property {string} kindRow - Row holding the kind and its validity badge.
 * @property {string} kind - Uppercase block-kind token.
 * @property {string} id - Block id token next to the kind.
 * @property {string} input - Library text field surface (`ngx-decaf-input`, `ngx-decaf-text-area`, `ngx-decaf-select`), size and focus ring.
 * @property {string} label - Field label typography passed to `ngx-decaf-label`.
 * @property {string} routes - Routing summary list reset.
 * @property {string} route - One routing row.
 * @property {string} routeLabel - Routing row `<dt>` typography.
 * @property {string} routeValue - Routing row `<dd>` value, right aligned.
 * @property {string} routeCode - Monospace routing value token.
 * @property {string} exec - Execution & governance group (`role="group"`) surface and rhythm.
 * @property {string} execLegend - Execution group label typography.
 * @property {string} execInput - Execution library field surface, size and focus ring.
 * @property {string} remove - Destructive remove button surface, focus ring and hover.
 * @property {string} hint - Muted helper text of the trigger section.
 * @property {string} problem - Validation problem shown under the answer form.
 * @property {string} event - Outcome badge and run button row of one received event.
 * @interface IHarnessBlockInspectorTheme
 * @memberOf module:harness-ui/workflow/harness-block-inspector/theme
 */
export interface IHarnessBlockInspectorTheme {
  readonly root: string;
  readonly title: string;
  readonly empty: string;
  readonly field: string;
  readonly kindRow: string;
  readonly kind: string;
  readonly id: string;
  readonly input: string;
  readonly label: string;
  readonly routes: string;
  readonly route: string;
  readonly routeLabel: string;
  readonly routeValue: string;
  readonly routeCode: string;
  readonly exec: string;
  readonly execLegend: string;
  readonly execInput: string;
  readonly remove: string;
  readonly hint: string;
  readonly problem: string;
  readonly event: string;
}

/**
 * @description Tailwind classes consumed by the block inspector template.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IHarnessBlockInspectorTheme} is covered. Only the root keeps the
 * non-BEM `dcf-harness-block-inspector` hook; state is exposed through `data-*` and ARIA
 * attributes.
 * @const harnessBlockInspectorTheme
 * @type {IHarnessBlockInspectorTheme}
 * @memberOf module:harness-ui/workflow/harness-block-inspector/theme
 */
export const harnessBlockInspectorTheme = {
  root: 'dcf-harness-block-inspector flex flex-col gap-2.5',
  title: 'm-0 text-[length:calc(var(--dcf-font-size)*15/14)] font-[650] text-gray-900 dark:text-white',
  empty: 'm-0 text-[length:calc(var(--dcf-font-size)*13/14)] text-gray-500 dark:text-gray-400',
  field: 'flex flex-col gap-1 text-[length:calc(var(--dcf-font-size)*13/14)]',
  kindRow: 'flex flex-wrap items-center gap-1.5',
  kind: 'text-[length:calc(var(--dcf-font-size)*11/14)] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  id: 'text-xs text-gray-500 dark:text-gray-400',
  input:
    'rounded-md border border-gray-300 bg-white px-2 py-1.5 text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  label: 'font-semibold',
  routes: 'm-0 flex flex-col gap-1',
  route: 'flex items-baseline justify-between gap-2',
  routeLabel: 'text-xs text-gray-500 dark:text-gray-400',
  routeValue: 'm-0 text-right text-xs text-gray-900 dark:text-white',
  routeCode: 'font-mono text-[length:calc(var(--dcf-font-size)*11/14)]',
  exec: 'm-0 flex flex-col gap-1.5 rounded-md border border-gray-300 p-2.5 dark:border-gray-600',
  execLegend:
    'px-1 text-[length:calc(var(--dcf-font-size)*11/14)] font-[650] tracking-[0.04em] text-gray-500 uppercase dark:text-gray-400',
  execInput:
    'rounded-md border border-gray-300 bg-white px-2 py-1.5 text-gray-900 focus:border-primary-500 focus:ring-3 focus:ring-primary-500/20 focus:outline-hidden dark:border-gray-600 dark:bg-gray-900 dark:text-white dark:focus:border-primary-300',
  remove:
    'self-start cursor-pointer rounded-md border border-error-600 bg-transparent px-2.5 py-1.5 text-error-600 hover:bg-error-50 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-error-500 dark:border-error-400 dark:text-error-400 dark:hover:bg-error-500/10 dark:focus-visible:outline-error-400',
  hint: 'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] text-gray-500 dark:text-gray-400',
  problem: 'm-0 text-[length:calc(var(--dcf-font-size)*12/14)] text-error-600 dark:text-error-400',
  event: 'flex items-center gap-1.5',
} as const satisfies IHarnessBlockInspectorTheme;
