/**
 * @module app/app.theme
 * @description Tailwind class slots of the harness root placeholders.
 * @summary Placeholder content of the root shell regions; replaced as real panels land.
 */
export const appTheme = {
  pane: 'flex min-h-0 flex-1 items-center justify-center p-3 text-sm text-[var(--dcf-harness-fg-muted)]',
  bar: 'flex w-full items-center px-4 py-2 text-sm font-medium text-[var(--dcf-harness-fg)]',
  overlay:
    'pointer-events-auto absolute bottom-4 left-4 rounded-lg bg-[var(--dcf-harness-fg)] px-3 py-2 text-xs text-[var(--dcf-harness-bg)] shadow-lg',
  outlet: 'relative block h-full min-h-0 w-full',
} as const;
