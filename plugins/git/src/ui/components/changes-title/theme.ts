/**
 * @module harness-git/ui/components/changes-title/theme
 * @description Tailwind class slots of the count beside the title of the changes tab.
 */
export interface IChangesTitleTheme {
  /** Same look as the count the right panel draws for the other entries. */
  readonly badge: string;
}

export const changesTitleTheme = {
  badge:
    "mr-1 inline-flex min-w-4 items-center justify-center rounded-full bg-[var(--dcf-harness-bg-2)] px-1 text-[length:calc(var(--dcf-font-size)*11/14)] text-[var(--dcf-harness-fg)]",
} as const satisfies IChangesTitleTheme;
