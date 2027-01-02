/** Parameters stored on a prompt and frozen on a completion. */
export interface PromptStudioParams {
  maxTokens?: number;
  temperature?: number;
  topP?: number;
  frequencyPenalty?: number;
  presencePenalty?: number;
  seed?: number;
  reasoningEffort?: string;
  webSearch?: { contextSize?: "low" | "medium" | "high" };
  jsonMode?: boolean;
  stop?: string[];
}

export interface PromptStudioVariant {
  id: string;
  name?: string;
}

export interface PromptStudioBlock {
  id: string;
  name?: string;
  kind: "text" | "data";
  datasetId?: string;
  muted: boolean;
  activeId: string;
  variants: PromptStudioVariant[];
}

export interface PromptStudioMessage {
  role: "system" | "user";
  blocks: PromptStudioBlock[];
}

export type PromptStudioVariables = Record<string, string>;

export interface PromptStudioSentMessage {
  role: "system" | "user";
  text: string;
}

export interface PromptStudioFragment {
  role: "system" | "user";
  blockId: string;
  blockName?: string;
  refId: string;
  refName?: string;
  versionId: string;
  versionNumber: number;
  text: string;
  /** Raw template of a text block fragment, kept to mark variables at their composed positions. */
  template?: string;
}

export interface PromptStudioVariableValue {
  name: string;
  scope: "project" | "prompt";
  value: string;
}

export interface PromptStudioEvaluationState {
  evaluatorId: string;
  versionId: string;
  status: "running" | "passed" | "failed" | "error";
  reason?: string;
  /** Frozen evaluator name, kept after the evaluator is edited or deleted. */
  evaluatorName?: string;
  /** Frozen evaluator kind. */
  kind?: string;
  /** Frozen configuration version number. */
  configVersion?: number;
  /** Frozen configuration of the version that ran. */
  config?: unknown;
  /** Frozen one-line rule in words. */
  rule?: string;
  /** Score from 0 to 1 when the evaluator reported one. */
  score?: number;
}

/** One evaluator of a prompt with its head configuration version. */
export interface PromptStudioEvaluatorView {
  id: string;
  promptId: string;
  name: string;
  description: string;
  kind: string;
  enabled: boolean;
  order: number;
  /** Head config version number. */
  configVersion: number;
  /** Head config version id. */
  versionId: string;
  /** Whether the head config version was already executed by a completion. */
  executed: boolean;
  /** Parsed configuration of the head version. */
  config: Record<string, unknown>;
  createdAt: number;
  updatedAt: number;
}

export type PromptStudioCompletionStatus =
  | "queued"
  | "running"
  | "done"
  | "failed"
  | "cancelled"
  | "interrupted";

export type PromptStudioRating = "great" | "good" | "neutral" | "bad";

/** The four grades, in order from best to worst. */
export const PROMPT_STUDIO_RATINGS: readonly PromptStudioRating[] = [
  "great",
  "good",
  "neutral",
  "bad",
];

/** Count of rated completions per grade for one variant or dataset item id. */
export interface PromptStudioRatingCount {
  great: number;
  good: number;
  neutral: number;
  bad: number;
}

/** Rating counts by ref id (variant id or dataset item id). */
export type PromptStudioRatingCounts = Record<string, PromptStudioRatingCount>;

/** Filters of the completion list, applied together by the server. */
export interface PromptStudioCompletionFilters {
  /** Grades to keep (one or more); absent keeps every grade and unrated rows. */
  rating?: PromptStudioRating[];
  /** Text the output must contain, ignoring case. */
  search?: string;
  /** Variant or dataset item id the `refs` must hold. */
  ref?: string;
  /** `true` lists archived completions, `false` (default) the active ones. */
  archived?: boolean;
}

/** One version row of a variant as `GET /prompt-studio/variants/:id/versions` returns it. */
export interface PromptStudioVariantVersion {
  id: string;
  number: number;
  body: string;
  usedAt?: number;
}

export interface PromptStudioUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  serviceTier?: string;
}

/** One prompt summary of the project list, with its count of completions. */
export interface PromptStudioPromptSummary {
  id: string;
  projectId: string;
  name: string;
  notes?: string;
  revision: number;
  provider?: string;
  model?: string;
  params: PromptStudioParams;
  variables: PromptStudioVariables;
  messages: PromptStudioMessage[];
  createdAt: number;
  updatedAt: number;
  completionCount: number;
}

/** One prompt with the latest text and version number of every variant. */
export interface PromptStudioPromptView extends Omit<PromptStudioPromptSummary, "completionCount"> {
  texts: Record<string, string>;
  /** Head version number by variant id (1 when the variant has no version yet). */
  versions: Record<string, number>;
  /** Number of evaluators of the prompt. */
  evaluatorCount: number;
}

/** One variable name and its value, as the project variables routes carry it. */
export interface PromptStudioVariablePair {
  name: string;
  value: string;
}

/** One dataset summary, with its count of items. */
export interface PromptStudioDatasetSummary {
  id: string;
  projectId: string;
  name: string;
  prefix: string;
  suffix: string;
  createdAt: number;
  updatedAt: number;
  itemCount: number;
}

/** One item of a dataset, with its latest text and head version number. */
export interface PromptStudioItemView {
  id: string;
  datasetId: string;
  name?: string;
  order: number;
  text: string;
  /** Head version number (1 when the item has no version yet). */
  version: number;
  /**
   * Set only on the answer of `PATCH /prompt-studio/items/:id` when a stale base created a
   * new version instead of overwriting the head (both edits kept).
   */
  conflict?: boolean;
  createdAt: number;
  updatedAt: number;
}

/** One prompt that uses a dataset in a data block. */
export interface PromptStudioDatasetPromptRef {
  id: string;
  name: string;
}

/** One dataset with its items, token statistics and the prompts using it. */
export interface PromptStudioDatasetView extends PromptStudioDatasetSummary {
  items: PromptStudioItemView[];
  /** Average token count of the latest item texts, rounded. */
  averageTokenCount: number;
  /** Median token count of the latest item texts. */
  medianTokenCount: number;
  prompts: PromptStudioDatasetPromptRef[];
}

/** Deleted rows count answered by `DELETE /prompt-studio/datasets/:id/items`. */
export interface PromptStudioDeletedCount {
  deleted: number;
}

/** Answer of `POST /prompt-studio/prompts/:id/batches`. */
export interface PromptStudioBatchView {
  batchId: string;
  completions: PromptStudioCompletionView[];
}

/** Answer of `POST /prompt-studio/batches/:id/cancel`. */
export interface PromptStudioBatchCancelView {
  cancelled: number;
}

export interface PromptStudioCompletionView {
  id: string;
  projectId: string;
  promptId: string;
  batchId?: string;
  status: PromptStudioCompletionStatus;
  provider: string;
  model: string;
  answeredModel?: string;
  params: PromptStudioParams;
  sent: PromptStudioSentMessage[];
  hash: string;
  fragments: PromptStudioFragment[];
  variables: PromptStudioVariableValue[];
  refs: string;
  output?: string;
  error?: string;
  usage?: PromptStudioUsage;
  cost?: number;
  currency?: string;
  priceKnown: boolean;
  startedAt?: number;
  durationMs?: number;
  rating?: PromptStudioRating;
  archivedAt?: number;
  evaluations: PromptStudioEvaluationState[];
  createdAt: number;
  updatedAt: number;
}

/** Sum of the known cost of every completion of a prompt, in one currency. */
export interface PromptStudioCostTotal {
  currency: string;
  cost: number;
}

export interface PromptStudioCompletionPage {
  rows: PromptStudioCompletionView[];
  /** Every completion matching the filters, not only the page. */
  total: number;
  /** Every completion of the prompt, archived ones included and filters ignored. */
  allTotal: number;
  /** Known costs of every completion of the prompt, not only of the page. */
  costs: PromptStudioCostTotal[];
  /** Finished completions of the prompt with no known price, not only of the page. */
  unpricedCount: number;
}

/** Answer of `GET /prompt-studio/models/info`. */
export interface PromptStudioModelInfo {
  provider: string;
  model: string;
  priceKnown: boolean;
  inputPerMillion?: number;
  outputPerMillion?: number;
  currency?: string;
  contextWindow: number | "unknown";
  efforts: string[];
  supportedParameters: string[];
  /** Protocol of the provider adapter, when the pair is registered. */
  protocol?: string;
  /** Highest temperature the protocol takes (1 on anthropic-messages, 2 otherwise). */
  maxTemperature?: number;
}

/** One amount in one currency; two currencies are never added together. */
export interface PromptStudioCurrencyAmount {
  currency: string;
  cost: number;
}

/** One local day of the project dashboard: tokens and known spend, one amount per currency. */
export interface PromptStudioDashboardDay {
  /** Local calendar day as `YYYY-MM-DD`. */
  day: string;
  inputTokens: number;
  outputTokens: number;
  /** Known spend of the day; one amount per currency. */
  spend: PromptStudioCurrencyAmount[];
}

/** One point of the spend series of one currency. */
export interface PromptStudioDashboardSpendPoint {
  day: string;
  cost: number;
}

/** Spend per local day of one currency, the last 30 local days. */
export interface PromptStudioDashboardSpendSeries {
  currency: string;
  points: PromptStudioDashboardSpendPoint[];
}

/** Count of completions grouped by one key (model or provider). */
export interface PromptStudioDashboardGroup {
  count: number;
}

/** Completions of the project grouped by model. */
export interface PromptStudioDashboardModelGroup extends PromptStudioDashboardGroup {
  model: string;
}

/** Completions of the project grouped by provider. */
export interface PromptStudioDashboardProviderGroup extends PromptStudioDashboardGroup {
  provider: string;
}

/** Answer of `GET /prompt-studio/projects/:projectId/dashboard`. */
export interface PromptStudioDashboardView {
  totals: {
    inputTokens: number;
    outputTokens: number;
    /** Known spend of every completion of the project, one amount per currency. */
    spend: PromptStudioCurrencyAmount[];
    /** Every stored completion of the project, archived ones included. */
    completions: number;
  };
  /** The last 30 local days, oldest first; days without completions carry zeroes. */
  days: PromptStudioDashboardDay[];
  /** One spend series per currency of the last 30 local days. */
  spendSeries: PromptStudioDashboardSpendSeries[];
  /** Completions grouped by model, highest count first. */
  models: PromptStudioDashboardModelGroup[];
  /** Completions grouped by provider, highest count first. */
  providers: PromptStudioDashboardProviderGroup[];
  /** Creation time of the newest completion, or `null` when the project has none. */
  latest: number | null;
  /** Completions with no known price, not counted in the spend. */
  unpricedCount: number;
}

/** Formats a prompt can be exported in. */
export type PromptStudioPromptExportFormat = "txt" | "csv" | "xlsx" | "json";

/** How variables are written in a composed prompt export: their value or their name in place. */
export type PromptStudioVariablesMode = "value" | "name";

/** Formats the completions or the project file can be exported in. */
export type PromptStudioTableFormat = "csv" | "xlsx" | "json";

/** Options of `GET /prompt-studio/prompts/:id/completions/export`. */
export interface PromptStudioCompletionsExportQuery {
  format: PromptStudioTableFormat;
  /** Apply the search, grades, ref and archive view; when false they are ignored. */
  applyFilters: boolean;
  includeInfo: boolean;
  includeRatings: boolean;
  includeSettings: boolean;
  includePrompts: boolean;
  filters?: PromptStudioCompletionFilters;
  /** When set, exports exactly that completion of the prompt. */
  completionId?: string;
}

/** What a Forge project import could not hold, reported to the person instead of dropped. */
export type PromptStudioImportNoticeCode =
  | "outputsSkipped"
  | "datasetDescription"
  | "inactiveDatasetItem"
  | "unsupportedVariable"
  | "unknownVariable"
  | "orphanLocalVariable"
  | "conflictingVariable"
  | "unsupportedOption"
  | "stopTruncated"
  | "nameTruncated"
  | "activeFallback";

/** One notice of an import: what was not held (or changed), with the record name or count. */
export interface PromptStudioImportNotice {
  code: PromptStudioImportNoticeCode;
  /** Name of the record the notice is about. */
  name?: string;
  /** How many entries the notice covers. */
  count?: number;
}

/** Answer of `POST /prompt-studio/projects/:projectId/import`. */
export interface PromptStudioImportResult {
  /** Prompts written under new ids. */
  prompts: number;
  /** Datasets written under new ids. */
  datasets: number;
  /** Dataset items written under new ids. */
  items: number;
  /** Project variables added; a conflicting name keeps the stored value. */
  variables: number;
  /** Evaluators written under new ids. */
  evaluators: number;
  /** Names of imported code evaluators, stored turned off until the person reviews their code. */
  codeEvaluatorsOff: string[];
  /** Completions written under new ids; no cost row is created for them. */
  completions: number;
  /** Variable names of the file already stored with another value; the stored value was kept. */
  keptVariables: string[];
  /** What a Forge export carried that Prompt Studio cannot hold (absent for a native project file). */
  notices?: PromptStudioImportNotice[];
}

/** Request body accepted by `PATCH /prompt-studio/prompts/:id`. */
export interface PromptStudioPromptPatch {
  name?: string;
  notes?: string;
  provider?: string;
  model?: string;
  params?: PromptStudioParams;
  messages?: PromptStudioMessage[];
  texts?: Record<string, string>;
  variables?: PromptStudioVariables;
  revision: number;
}

/** How the code evaluator sandbox of this server runs a check (network cut and OS confinement). */
export interface PromptStudioCodeSandboxView {
  /** Whether the child runs under Bubblewrap (mount and process confinement). */
  bwrap: boolean;
  /** Whether the child runs in its own network namespace. */
  networkIsolated: boolean;
}
