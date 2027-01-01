/**
 * @module harness-prompt-studio/ui/components/rating/theme
 * @description Theme and grade colour tokens of the Prompt Studio four-level rating control.
 * @summary The grade colour tokens have one owner here: the rating control, the completion card
 * edge and the variant rating bar all read them, so a grade means the same colour everywhere and
 * in both palettes. Each grade pairs a solid fill (bar segments and dots) with a readable text
 * and border colour of at least 4.5:1.
 */
import type { PromptStudioRating } from "../../../shared/contracts";

/** The four grades from best to worst, in the order the control draws them. */
export const PROMPT_STUDIO_RATING_GRADES: readonly PromptStudioRating[] = [
  "great",
  "good",
  "neutral",
  "bad",
];

/** Icon shown for each grade. */
export const PROMPT_STUDIO_RATING_ICONS: Readonly<Record<PromptStudioRating, string>> = {
  great: "star",
  good: "thumb-up",
  neutral: "circle",
  bad: "thumb-down",
};

/** Solid colour token of each grade (bar segments and dots). */
export const PROMPT_STUDIO_RATING_COLORS: Readonly<Record<PromptStudioRating, string>> = {
  great: "bg-emerald-500 dark:bg-emerald-400",
  good: "bg-lime-500 dark:bg-lime-400",
  neutral: "bg-gray-400 dark:bg-gray-500",
  bad: "bg-orange-500 dark:bg-orange-400",
};

/** Border colour of the completion card edge for each grade. */
export const PROMPT_STUDIO_RATING_EDGES: Readonly<Record<PromptStudioRating, string>> = {
  great: "border-emerald-500 dark:border-emerald-400",
  good: "border-lime-600 dark:border-lime-400",
  neutral: "border-gray-400 dark:border-gray-500",
  bad: "border-orange-500 dark:border-orange-400",
};

/**
 * @description Class slots of the rating control
 * @interface IHarnessPromptStudioRatingTheme
 * @property {string} root - the group of grade buttons.
 * @property {string} button - one grade button.
 * @property {string} buttonActive - the pressed grade button.
 * @property {string} icon - the grade icon.
 * @property {string} label - the grade name in text.
 * @property {string} dot - the small colour dot of a grade.
 * @property {string} error - the refusal line.
 */
export interface IHarnessPromptStudioRatingTheme {
  readonly root: string;
  readonly button: string;
  readonly buttonActive: string;
  readonly icon: string;
  readonly label: string;
  readonly dot: string;
  readonly error: string;
}

/**
 * @description Theme of the rating control
 * @const harnessPromptStudioRatingTheme
 * @type {IHarnessPromptStudioRatingTheme}
 */
export const harnessPromptStudioRatingTheme = {
  root: "inline-flex min-w-0 max-w-full flex-wrap items-center gap-1",
  button:
    "inline-flex items-center gap-1 rounded-full border border-transparent px-2 py-0.5 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] disabled:cursor-not-allowed",
  buttonActive: "border-[var(--dcf-harness-color-border)] bg-[var(--dcf-harness-bg-2)] font-medium",
  icon: "shrink-0",
  label: "whitespace-nowrap",
  dot: "inline-block h-2 w-2 shrink-0 rounded-full",
  error: "m-0 text-xs text-error-600 dark:text-error-400",
} as const satisfies IHarnessPromptStudioRatingTheme;
