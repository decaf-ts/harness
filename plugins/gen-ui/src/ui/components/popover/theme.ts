/**
 * @module gen-ui/components/popover/theme
 * @description Tailwind class slots of the GenUI popover.
 */

/**
 * @description Tailwind class slots rendered by the GenUI popover.
 * @property {string} root - Box of the trigger and its panel, joined with `className`.
 * @property {string} trigger - The text that opens the panel.
 * @property {string} panel - The panel, over the page.
 * @property {string} content - Text of the panel; it scrolls when it is long.
 * @property {string} close - Close button of the panel.
 * @interface IGenuiPopoverTheme
 * @memberOf module:gen-ui/components/popover/theme
 */
export interface IGenuiPopoverTheme {
  readonly root: string;
  readonly trigger: string;
  readonly panel: string;
  readonly content: string;
  readonly close: string;
}

/**
 * @description Theme of the GenUI popover.
 * @const genuiPopoverTheme
 * @type {IGenuiPopoverTheme}
 * @memberOf module:gen-ui/components/popover/theme
 */
export const genuiPopoverTheme = {
  root: 'inline-flex max-w-full',
  trigger:
    'cursor-pointer border-0 border-b border-dashed border-current bg-transparent p-0 text-left text-sm font-medium text-primary-700 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:text-primary-300',
  panel:
    'fixed inset-auto z-50 m-0 box-border flex max-h-[min(420px,calc(100vh-24px))] w-max max-w-[min(360px,calc(100vw-24px))] items-start gap-2 rounded-[10px] border border-solid border-gray-200 bg-white py-2 pr-2 pl-3 text-left text-sm text-gray-900 shadow-lg focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:border-gray-700 dark:bg-gray-800 dark:text-white',
  content: 'min-w-0 flex-1 self-stretch overflow-y-auto py-0.5 leading-normal [overflow-wrap:anywhere]',
  close:
    'inline-flex size-6 cursor-pointer items-center justify-center rounded-md border-0 bg-transparent p-0 text-gray-600 hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:text-gray-300 dark:hover:bg-white/10',
} as const satisfies IGenuiPopoverTheme;
