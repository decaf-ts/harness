/**
 * @module harness-chat/ui/components/skill-source-preview/theme
 * @description Visual slots of the skill source preview component.
 * @summary Holds the interface and the class map that belong only to the skill source preview:
 * the root surface, the loading row and its text, the failed message, the truncated notice and
 * the scrollable body wrapper around the shared code block. Every colour utility takes its
 * colour from a `var(--dcf-harness-*)` token, which flips with the theme by itself.
 */

/**
 * @description Class map describing the visual contract of the skill source preview.
 * @summary Every slot is a plain Tailwind class string; structure is exposed through `data-slot`
 * attributes and the root `data-testid="harness-skill-source-preview"` hook.
 * @property {string} root - Root surface classes (full-height column, surface and text colour).
 * @property {string} loading - Loading row classes (inline spinner holder).
 * @property {string} loadingText - Loading placeholder text classes.
 * @property {string} failed - Failure message classes.
 * @property {string} truncated - Truncated notice banner classes.
 * @property {string} body - Scrollable body wrapper classes around the code block.
 * @interface IHarnessSkillSourcePreviewTheme
 * @memberOf module:harness-chat/ui/components/skill-source-preview/theme
 */
export interface IHarnessSkillSourcePreviewTheme {
  readonly root: string;
  readonly loading: string;
  readonly loadingText: string;
  readonly failed: string;
  readonly truncated: string;
  readonly body: string;
}

/**
 * @description Concrete theme of the skill source preview component.
 * @summary `as const satisfies` keeps the class strings literal while the compiler enforces that
 * every slot of {@link IHarnessSkillSourcePreviewTheme} is covered.
 * @const harnessSkillSourcePreviewTheme
 * @type {IHarnessSkillSourcePreviewTheme}
 * @memberOf module:harness-chat/ui/components/skill-source-preview/theme
 */
export const harnessSkillSourcePreviewTheme = {
  root: 'dcf-harness-skill-source-preview flex h-full min-h-0 w-full flex-col bg-[var(--dcf-harness-bg)] text-[var(--dcf-harness-fg)]',
  loading: 'flex items-center gap-2 p-3',
  loadingText: 'm-0 text-sm text-[var(--dcf-harness-fg-muted)]',
  failed: 'm-0 p-3 text-sm text-[var(--dcf-harness-color-text-danger)]',
  truncated:
    'm-0 border-b border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] px-3 py-2 text-xs text-[var(--dcf-harness-color-warning)]',
  body: 'min-h-0 flex-1 overflow-auto p-3',
} as const satisfies IHarnessSkillSourcePreviewTheme;
