/**
 * @module harness-prompt-studio/ui/components/fingerprint/theme
 * @description Theme of the fingerprint line of Prompt Studio.
 */

/**
 * @description Class slots of the fingerprint line
 * @interface IHarnessPromptStudioFingerprintTheme
 * @property {string} root - the row.
 * @property {string} label - "SHA-256".
 * @property {string} hash - the hash text.
 */
export interface IHarnessPromptStudioFingerprintTheme {
  readonly root: string;
  readonly label: string;
  readonly hash: string;
}

export const harnessPromptStudioFingerprintTheme = {
  root: "flex min-w-0 flex-wrap items-center gap-2 text-xs text-[var(--dcf-harness-fg-muted)]",
  label: "shrink-0 font-medium uppercase tracking-wide",
  hash: "min-w-0 break-all font-mono text-[var(--dcf-harness-fg)]",
} as const satisfies IHarnessPromptStudioFingerprintTheme;
