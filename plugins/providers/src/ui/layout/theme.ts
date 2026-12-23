/**
 * @module harness-providers/ui/layout/theme
 * @description Theme of the two columns of the providers: the list beside the form.
 * @summary `ngx-decaf-layout` declares the columns; the application has no rule for the width classes
 * it emits, so these utilities size them. They follow the width of the section, not of the window: the settings
 * page has a sidebar.
 */

/**
 * @description Class slots of the two columns
 * @const providersCardTheme
 * @property {string} container - added to the section around them: what the columns measure.
 * @property {string} card - added to the layout of the columns: the frame, one column, and from 40rem of
 * container width the list, a line and the form.
 */
export const providersCardTheme = {
  container: "@container",
  card: "grid gap-3 rounded-md border border-gray-200 p-3 dark:border-gray-700 [&>*]:block [&>*]:min-w-0 @min-[40rem]:grid-cols-[minmax(11rem,1fr)_3fr] @min-[40rem]:[&>*+*]:border-l @min-[40rem]:[&>*+*]:border-gray-200 @min-[40rem]:[&>*+*]:pl-3 dark:@min-[40rem]:[&>*+*]:border-gray-700",
} as const;
