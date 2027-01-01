/**
 * @module harness-prompt-studio/ui/components/affix-templates/theme
 * @description Affixation templates and class slots of the affix-templates buttons.
 */

/** One affixation template: the prefix and suffix it fills, with its translated label key. */
export interface IPromptStudioAffixTemplate {
  readonly id: string;
  readonly labelKey: string;
  readonly prefix: string;
  readonly suffix: string;
}

/** Inline templates: the pair wraps the item on the same line. */
export const PROMPT_STUDIO_INLINE_AFFIXES: readonly IPromptStudioAffixTemplate[] = [
  { id: "square", labelKey: "harness.promptStudio.affix.square", prefix: "[", suffix: "]" },
  { id: "double-square", labelKey: "harness.promptStudio.affix.doubleSquare", prefix: "[[", suffix: "]]" },
  { id: "curly", labelKey: "harness.promptStudio.affix.curly", prefix: "{", suffix: "}" },
  { id: "double-curly", labelKey: "harness.promptStudio.affix.doubleCurly", prefix: "{{", suffix: "}}" },
  { id: "ticks", labelKey: "harness.promptStudio.affix.ticks", prefix: "'", suffix: "'" },
  { id: "triple-ticks", labelKey: "harness.promptStudio.affix.tripleTicks", prefix: "'''", suffix: "'''" },
  { id: "quotes", labelKey: "harness.promptStudio.affix.quotes", prefix: '"', suffix: '"' },
  { id: "triple-quotes", labelKey: "harness.promptStudio.affix.tripleQuotes", prefix: '"""', suffix: '"""' },
];

/** Block templates: the marker opens and closes the item on its own line. */
export const PROMPT_STUDIO_BLOCK_AFFIXES: readonly IPromptStudioAffixTemplate[] = [
  { id: "dashed", labelKey: "harness.promptStudio.affix.dashed", prefix: "---\n", suffix: "\n---" },
  { id: "double", labelKey: "harness.promptStudio.affix.double", prefix: "===\n", suffix: "\n===" },
  { id: "starred", labelKey: "harness.promptStudio.affix.starred", prefix: "***\n", suffix: "\n***" },
  { id: "quoted", labelKey: "harness.promptStudio.affix.quoted", prefix: '"""\n', suffix: '\n"""' },
];

/**
 * @description Class slots of the affixation templates
 * @interface IHarnessPromptStudioAffixTemplatesTheme
 * @property {string} root - the templates container.
 * @property {string} grid - one row of template buttons.
 * @property {string} button - one template button.
 */
export interface IHarnessPromptStudioAffixTemplatesTheme {
  readonly root: string;
  readonly grid: string;
  readonly button: string;
}

export const harnessPromptStudioAffixTemplatesTheme = {
  root: "flex w-full min-w-0 flex-col gap-2",
  grid: "flex flex-wrap items-center gap-2",
  button:
    "rounded-md border border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-1)] px-2 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
} as const satisfies IHarnessPromptStudioAffixTemplatesTheme;
