/**
 * @module harness-providers/ui/layout/theme
 * @description Theme of the framed section of the providers: the list beside the form.
 * @summary The application loads no width or grid classes of the library, so the two positions are
 * laid out with utilities. They follow the width of the section, not of the window: the settings
 * page has a sidebar.
 */

/**
 * @description Class slots of the framed section
 * @const providersCardTheme
 * @property {string} root - added to the section: the container the positions measure.
 * @property {string} layout - the element that holds the two positions: one column, and from 40rem of
 * section width the list, a line and the form.
 */
export const providersCardTheme = {
  root: "@container",
  layout:
    "grid gap-3 [&>*]:block [&>*]:min-w-0 @min-[40rem]:grid-cols-[minmax(11rem,1fr)_3fr] @min-[40rem]:[&>*+*]:border-l @min-[40rem]:[&>*+*]:border-gray-200 @min-[40rem]:[&>*+*]:pl-3 dark:@min-[40rem]:[&>*+*]:border-gray-700",
} as const;
