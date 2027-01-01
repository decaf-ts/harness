/**
 * @module harness-prompt-studio/ui/components/completion-card/theme
 * @description Theme of the Prompt Studio completion card.
 */
import { PROMPT_STUDIO_RATING_EDGES } from "../rating/theme";

/** How much of a completion the card draws. */
export type PromptStudioCompletionMode = "minimal" | "details" | "details-fragments";

/** How the card draws the output text. */
export type PromptStudioCompletionFormat = "text" | "markdown";

/**
 * @description Class slots of the completion card
 * @interface IHarnessPromptStudioCompletionCardTheme
 * @property {string} root - the card surface (the border colour comes from the edge slot).
 * @property {string} edgeDefault - border colour of an unrated completion.
 * @property {string} edgeRatedDefault - the wider edge of a rated completion.
 * @property {Readonly<Record<import("../../../shared/contracts").PromptStudioRating, string>>} edge - border colour token of each grade.
 * @property {string} header - the header row with model, rating, status and time.
 * @property {string} model - the model text.
 * @property {string} status - the status badge wrap.
 * @property {string} actions - the actions group of the header.
 * @property {string} time - the relative time.
 * @property {string} body - the collapsible body of output, trail and metadata.
 * @property {string} evaluations - the row of evaluator result status icons.
 * @property {string} evaluation - one evaluator result status icon host.
 * @property {string} evaluationRunning - the running status colour.
 * @property {string} evaluationPassed - the passed status colour.
 * @property {string} evaluationFailed - the failed status colour.
 * @property {string} evaluationError - the error status colour.
 * @property {string} output - the output text.
 * @property {string} outputMarkdown - the output frame in Markdown format.
 * @property {string} outputJson - the JSON output code block frame.
 * @property {string} error - the error text.
 * @property {string} meta - the metadata list.
 * @property {string} metaItem - one metadata entry.
 * @property {string} metaLabel - the label of a metadata entry.
 * @property {string} metaValue - the value of a metadata entry.
 * @property {string} footer - the footer line with parameters and controls.
 * @property {string} params - the sent parameters line.
 * @property {string} footerActions - the controls of the footer line.
 * @property {string} control - an icon control of the footer.
 * @property {string} controlDanger - a destructive icon control of the footer.
 * @property {string} minimal - the single line of the Minimal mode.
 * @property {string} minimalModel - the model of the Minimal line.
 * @property {string} minimalOutput - the output preview of the Minimal line.
 * @property {string} minimalMeta - the status and time of the Minimal line.
 */
export interface IHarnessPromptStudioCompletionCardTheme {
  readonly root: string;
  readonly edgeDefault: string;
  readonly edgeRatedDefault: string;
  readonly edge: Readonly<Record<"great" | "good" | "neutral" | "bad", string>>;
  readonly header: string;
  readonly model: string;
  readonly status: string;
  readonly actions: string;
  readonly time: string;
  readonly body: string;
  readonly evaluations: string;
  readonly evaluation: string;
  readonly evaluationRunning: string;
  readonly evaluationPassed: string;
  readonly evaluationFailed: string;
  readonly evaluationError: string;
  readonly output: string;
  readonly outputMarkdown: string;
  readonly outputJson: string;
  readonly error: string;
  readonly meta: string;
  readonly metaItem: string;
  readonly metaLabel: string;
  readonly metaValue: string;
  readonly footer: string;
  readonly params: string;
  readonly footerActions: string;
  readonly control: string;
  readonly controlDanger: string;
  readonly minimal: string;
  readonly minimalModel: string;
  readonly minimalOutput: string;
  readonly minimalMeta: string;
}

/**
 * @description Theme of the completion card
 * @const harnessPromptStudioCompletionCardTheme
 * @type {IHarnessPromptStudioCompletionCardTheme}
 */
export const harnessPromptStudioCompletionCardTheme = {
  root: "flex w-full min-w-0 flex-col gap-2 rounded-lg border bg-[var(--dcf-harness-bg-1)] p-3 text-sm text-[var(--dcf-harness-fg)]",
  edgeDefault: "border-[var(--dcf-harness-color-border)]",
  edgeRatedDefault: "border-l-4",
  edge: PROMPT_STUDIO_RATING_EDGES,
  header: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  model: "min-w-0 flex-1 basis-32 truncate font-medium text-[var(--dcf-harness-fg)]",
  status: "inline-flex shrink-0 items-center",
  actions: "flex min-w-0 max-w-full flex-wrap items-center gap-2",
  time: "shrink-0 text-xs text-[var(--dcf-harness-fg-muted)]",
  body: "flex min-w-0 flex-col gap-2",
  evaluations: "flex min-w-0 flex-wrap items-center gap-2",
  evaluation:
    "inline-flex h-5 w-5 items-center justify-center rounded-md bg-[var(--dcf-harness-bg-2)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  evaluationRunning: "text-[var(--dcf-harness-fg-muted)]",
  evaluationPassed: "text-success-600 dark:text-success-400",
  evaluationFailed: "text-error-600 dark:text-error-400",
  evaluationError: "text-warning-600 dark:text-warning-400",
  output:
    "m-0 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-sm text-[var(--dcf-harness-fg)]",
  outputMarkdown: "min-w-0 rounded-md bg-[var(--dcf-harness-bg-2)] p-2 text-sm text-[var(--dcf-harness-fg)]",
  outputJson: "min-w-0 overflow-auto rounded-md",
  error: "m-0 whitespace-pre-wrap break-words text-sm text-error-600 dark:text-error-400",
  meta: "m-0 grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:grid-cols-3",
  metaItem: "flex min-w-0 flex-col",
  metaLabel: "text-[var(--dcf-harness-fg-muted)]",
  metaValue: "truncate text-[var(--dcf-harness-fg)]",
  footer: "flex min-w-0 flex-wrap items-center justify-between gap-2",
  params: "m-0 min-w-0 flex-1 basis-40 break-words text-xs text-[var(--dcf-harness-fg-muted)]",
  footerActions: "flex min-w-0 max-w-full flex-wrap items-center gap-1",
  control:
    "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-[var(--dcf-harness-fg)] hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)]",
  controlDanger:
    "inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-xs text-error-600 hover:bg-[var(--dcf-harness-interactive-hover)] focus-visible:outline-2 focus-visible:outline-[var(--dcf-harness-color-brand-primary)] dark:text-error-400",
  minimal:
    "flex min-w-0 items-center gap-2 text-xs text-[var(--dcf-harness-fg)]",
  minimalModel: "shrink-0 font-medium text-[var(--dcf-harness-fg)]",
  minimalOutput: "min-w-0 flex-1 truncate text-[var(--dcf-harness-fg)]",
  minimalMeta: "shrink-0 text-[var(--dcf-harness-fg-muted)]",
} as const satisfies IHarnessPromptStudioCompletionCardTheme;
