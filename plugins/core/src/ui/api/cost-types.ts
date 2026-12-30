/**
 * @description Shape of the harness AI contribution-kind registry.
 * @summary Literal keys used under `catalog.byKind` to group model-provider,
 * agent-runner, and usage-widget contributions.
 * @typedef {Object} HarnessAiContributionKinds
 * @property {string} modelProvider Discriminator for model-provider entries.
 * @property {string} agentRunner Discriminator for agent-runner entries.
 * @property {string} usageWidget Discriminator for usage-widget entries.
 */
/**
 * @description Discriminator keys for harness AI contribution kinds.
 * @summary Canonical string identifiers used when routing a contribution
 * catalog's `byKind` buckets to the provider, runner, and usage collectors.
 * @type {HarnessAiContributionKinds}
 * @constant
 * @memberOf module:harness-core/ui/api/cost-types
 */
export const HARNESS_AI_CONTRIBUTION_KINDS = {
  modelProvider: 'modelProvider',
  agentRunner: 'agentRunner',
  usageWidget: 'usageWidget',
} as const;

/**
 * @description Union of the harness AI contribution-kind keys.
 * @summary One of the values declared by
 * {@link HARNESS_AI_CONTRIBUTION_KINDS}.
 * @typedef {("modelProvider"|"agentRunner"|"usageWidget")} HarnessAiContributionKind
 * @memberOf module:harness-core/ui/api/cost-types
 */
export type HarnessAiContributionKind =
  (typeof HARNESS_AI_CONTRIBUTION_KINDS)[keyof typeof HARNESS_AI_CONTRIBUTION_KINDS];

/**
 * @description Lightweight descriptor for a single model offered by a provider.
 * @summary Names an optional provider/model pair plus presentation metadata and
 * the roles the model can serve.
 * @interface HarnessModelDescriptor
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessModelDescriptor {
  provider?: string;
  model?: string;
  label?: string;
  contextWindow?: number;
  roles?: readonly string[];
}

/**
 * @description Normalized agent-runner contribution.
 * @summary Identifies an execution backend by `id`, with a display
 * `description`, the `capabilities` it advertises, and ordering/plugin metadata.
 * Built by {@link normalizeAgentRunner} and collected by
 * {@link collectAgentRunners}.
 * @interface HarnessAgentRunner
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessAgentRunner {
  id: string;
  label?: string;
  description?: string;
  capabilities: readonly string[];
  order?: number;
  pluginId?: string;
  kind?: string;
}

/**
 * @description Normalized usage-widget contribution.
 * @summary Identifies an additional usage visualization by `id`, with an
 * optional `label`/`description` and ordering/plugin metadata. Built by
 * {@link normalizeUsageWidget} and collected by {@link collectUsageWidgets}.
 * @interface HarnessUsageWidget
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessUsageWidget {
  id: string;
  label?: string;
  description?: string;
  order?: number;
  pluginId?: string;
  kind?: string;
}

/**
 * @description Minimal view of a contribution catalog consumed by the
 * harness AI collectors.
 * @summary Exposes the `llmProviders` list and the arbitrary `byKind` buckets
 * the collectors read. Entries are typed as `unknown` because every collector
 * normalizes and validates them before use.
 * @interface HarnessContributionCatalogLike
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessContributionCatalogLike {
  byKind?: Record<string, readonly unknown[]>;
  llmProviders?: readonly unknown[];
}

/**
 * @description One AI cost/usage record.
 * @summary Token and cost accounting for a single provider/model call, keyed
 * to the project, task, agent, run, session, or step that produced it.
 * {@link summarizeCostRows} aggregates rows into per-currency totals.
 * @interface HarnessCostRow
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessCostRow {
  id?: string;
  projectId?: string;
  taskId?: string;
  agentId?: string;
  runId?: string;
  sessionId?: string;
  stepId?: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalTokens?: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
  reasoningTokens?: number;
  totalCost: number;
  currency: string;
  createdAt: number | string | Date;
  /**
   * `false` when the server had no price for the call (for example a model
   * without a rate card, or a service tier with no tier price). Costs are then
   * zero because the price is unknown, not because the call was free. Absent
   * on older rows means known.
   */
  priceKnown?: boolean;
  /** Service tier the provider reported serving the call, when it reported one. */
  serviceTier?: string;
  /** Number of the task try when it was not the first; absent means the first try (`1`). */
  attempt?: number;
  /**
   * How many calls this row adds up: present on a group of the server, where the row has
   * the shape of one call. Absent means one call.
   */
  calls?: number;
  /**
   * Money the cache saved on the calls of the group, in the currency of the row: present on a
   * group of the server, only from the calls whose price snapshot has the input and the
   * cache-read rate.
   */
  cacheSaved?: number;
}

/**
 * @description Aggregated cost and token totals for one currency.
 * @summary Sum of {@link HarnessCostRow} values grouped by currency, produced
 * by {@link summarizeCostRows}.
 * @interface HarnessCostTotals
 * @memberOf module:harness-core/ui/api/cost-types
 */
export interface HarnessCostTotals {
  currency: string;
  totalCost: number;
  inputTokens: number;
  outputTokens: number;
  calls: number;
  /** Whether at least one call in the total has an unknown price; `totalCost` then holds only the known rows. */
  hasUnknownPrice: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === 'string' && value.trim().length ? value : undefined;
}

function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function readTimestamp(value: unknown): number | string | Date | undefined {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? undefined : value;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : undefined;
  }
  return typeof value === 'string' && value.trim().length ? value : undefined;
}

function readStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((entry): entry is string => typeof entry === 'string' && entry.length > 0);
}

/**
 * @description Normalize a raw agent-runner contribution.
 * @summary Reads known fields from an arbitrary value, keeps only non-empty
 * capability strings, and returns `undefined` when the entry has no usable
 * string `id`.
 * @param {unknown} value - the raw contribution entry.
 * @returns {HarnessAgentRunner|undefined} the normalized runner, or `undefined`
 * when it cannot be identified.
 * @function normalizeAgentRunner
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function normalizeAgentRunner(value: unknown): HarnessAgentRunner | undefined {
  if (!isRecord(value)) return undefined;
  const id = readString(value, 'id');
  if (!id) return undefined;
  return {
    id,
    label: readString(value, 'label'),
    description: readString(value, 'description'),
    capabilities: readStringList(value['capabilities']),
    order: readNumber(value, 'order'),
    pluginId: readString(value, 'pluginId'),
    kind: readString(value, 'kind'),
  };
}

/**
 * @description Normalize a raw usage-widget contribution.
 * @summary Reads known fields from an arbitrary value and returns `undefined`
 * when the entry has no usable string `id`.
 * @param {unknown} value - the raw contribution entry.
 * @returns {HarnessUsageWidget|undefined} the normalized widget, or `undefined`
 * when it cannot be identified.
 * @function normalizeUsageWidget
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function normalizeUsageWidget(value: unknown): HarnessUsageWidget | undefined {
  if (!isRecord(value)) return undefined;
  const id = readString(value, 'id');
  if (!id) return undefined;
  return {
    id,
    label: readString(value, 'label'),
    description: readString(value, 'description'),
    order: readNumber(value, 'order'),
    pluginId: readString(value, 'pluginId'),
    kind: readString(value, 'kind'),
  };
}

function byOrderThenLabel(
  left: { order?: number; label?: string; id: string },
  right: { order?: number; label?: string; id: string }
): number {
  const leftOrder = left.order ?? Number.MAX_SAFE_INTEGER;
  const rightOrder = right.order ?? Number.MAX_SAFE_INTEGER;
  if (leftOrder !== rightOrder) return leftOrder - rightOrder;
  return (left.label ?? left.id).localeCompare(right.label ?? right.id);
}

/**
 * @description Collect and merge agent runners from a catalog and extras.
 * @summary Normalizes each entry from the catalog's `byKind.agentRunner`
 * bucket and the supplied `extra` list, merges entries that share an `id`
 * (later non-undefined fields win), and returns them sorted by `order` then
 * label.
 * @param {HarnessContributionCatalogLike|null|undefined} catalog - the
 * contribution catalog to read from; may be omitted.
 * @param {Array<unknown>} [extra] - additional raw entries to merge in.
 * @returns {Array<HarnessAgentRunner>} the deduplicated, sorted runners.
 * @function collectAgentRunners
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function collectAgentRunners(
  catalog: HarnessContributionCatalogLike | null | undefined,
  extra: readonly unknown[] = []
): HarnessAgentRunner[] {
  const runners = new Map<string, HarnessAgentRunner>();
  const add = (runner: HarnessAgentRunner | undefined): void => {
    if (!runner) return;
    const previous = runners.get(runner.id);
    runners.set(
      runner.id,
      previous
        ? {
            ...previous,
            ...Object.fromEntries(Object.entries(runner).filter(([, value]) => value !== undefined)),
            id: previous.id,
          }
        : runner
    );
  };
  for (const entry of catalog?.byKind?.[HARNESS_AI_CONTRIBUTION_KINDS.agentRunner] ?? []) {
    add(normalizeAgentRunner(entry));
  }
  for (const entry of extra) add(normalizeAgentRunner(entry));
  return [...runners.values()].sort(byOrderThenLabel);
}

/**
 * @description Collect and merge usage widgets from a catalog and extras.
 * @summary Normalizes each entry from the catalog's `byKind.usageWidget`
 * bucket and the supplied `extra` list, merges entries that share an `id`
 * (later non-undefined fields win), and returns them sorted by `order` then
 * label.
 * @param {HarnessContributionCatalogLike|null|undefined} catalog - the
 * contribution catalog to read from; may be omitted.
 * @param {Array<unknown>} [extra] - additional raw entries to merge in.
 * @returns {Array<HarnessUsageWidget>} the deduplicated, sorted widgets.
 * @function collectUsageWidgets
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function collectUsageWidgets(
  catalog: HarnessContributionCatalogLike | null | undefined,
  extra: readonly unknown[] = []
): HarnessUsageWidget[] {
  const widgets = new Map<string, HarnessUsageWidget>();
  const add = (widget: HarnessUsageWidget | undefined): void => {
    if (!widget) return;
    const previous = widgets.get(widget.id);
    widgets.set(
      widget.id,
      previous
        ? {
            ...previous,
            ...Object.fromEntries(Object.entries(widget).filter(([, value]) => value !== undefined)),
            id: previous.id,
          }
        : widget
    );
  };
  for (const entry of catalog?.byKind?.[HARNESS_AI_CONTRIBUTION_KINDS.usageWidget] ?? []) {
    add(normalizeUsageWidget(entry));
  }
  for (const entry of extra) add(normalizeUsageWidget(entry));
  return [...widgets.values()].sort(byOrderThenLabel);
}

/**
 * @description Normalize a raw cost-row entry.
 * @summary Validates and coerces an arbitrary value into a
 * {@link HarnessCostRow}: requires a non-empty string `provider` and `model`
 * plus a usable `createdAt` (a valid `Date`, a finite number, or a non-empty
 * string), defaults missing token and cost numbers to `0` while dropping
 * non-finite values, upper-cases `currency` (defaulting to `USD`), and keeps a
 * finite `calls` count of a group when present. Returns
 * `undefined` when the entry is not a plain object or lacks any required
 * identity field, so callers can safely drop malformed rows.
 * @param {unknown} value - the raw cost-row entry.
 * @returns {HarnessCostRow|undefined} the normalized row, or `undefined` when it
 * cannot be identified.
 * @function normalizeCostRow
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function normalizeCostRow(value: unknown): HarnessCostRow | undefined {
  if (!isRecord(value)) return undefined;
  const provider = readString(value, 'provider');
  const model = readString(value, 'model');
  const createdAt = readTimestamp(value['createdAt']);
  if (!provider || !model || createdAt === undefined) return undefined;
  const currency = readString(value, 'currency') ?? 'USD';
  const calls = readNumber(value, 'calls');
  const cacheSaved = readNumber(value, 'cacheSaved');
  const attempt = readNumber(value, 'attempt');
  return {
    id: readString(value, 'id'),
    projectId: readString(value, 'projectId'),
    taskId: readString(value, 'taskId'),
    agentId: readString(value, 'agentId'),
    runId: readString(value, 'runId'),
    sessionId: readString(value, 'sessionId'),
    stepId: readString(value, 'stepId'),
    provider,
    model,
    inputTokens: readNumber(value, 'inputTokens') ?? 0,
    outputTokens: readNumber(value, 'outputTokens') ?? 0,
    totalTokens: readNumber(value, 'totalTokens'),
    cacheReadTokens: readNumber(value, 'cacheReadTokens'),
    cacheWriteTokens: readNumber(value, 'cacheWriteTokens'),
    reasoningTokens: readNumber(value, 'reasoningTokens'),
    totalCost: readNumber(value, 'totalCost') ?? 0,
    currency: currency.toUpperCase(),
    createdAt,
    ...(calls !== undefined ? { calls } : {}),
    ...(cacheSaved !== undefined ? { cacheSaved } : {}),
    ...(typeof value['priceKnown'] === 'boolean' ? { priceKnown: value['priceKnown'] } : {}),
    ...(readString(value, 'serviceTier') ? { serviceTier: readString(value, 'serviceTier') } : {}),
    ...(attempt !== undefined ? { attempt } : {}),
  };
}

/**
 * @description Aggregate cost rows into per-currency totals.
 * @summary Skips null/non-object rows and sums cost, input tokens, output
 * tokens, and call count for each remaining row's currency (treating non-finite
 * numbers as zero, upper-casing the currency, and falling back to `USD` when it
 * is missing or not a non-empty string), and marks a currency total when any of
 * its rows has an unknown price (`priceKnown === false`), returning totals
 * sorted by currency. A row adds its `calls` count to the calls; absent (or not
 * a finite number) is one call.
 * @param {Array<HarnessCostRow>} rows - the cost rows to aggregate.
 * @returns {Array<HarnessCostTotals>} one totals entry per currency.
 * @function summarizeCostRows
 * @memberOf module:harness-core/ui/api/cost-types
 */
export function summarizeCostRows(rows: readonly HarnessCostRow[]): HarnessCostTotals[] {
  const totals = new Map<string, HarnessCostTotals>();
  for (const row of rows) {
    if (!isRecord(row)) continue;
    const currency =
      typeof row.currency === 'string' && row.currency.trim().length ? row.currency.toUpperCase() : 'USD';
    const entry = totals.get(currency) ?? {
      currency,
      totalCost: 0,
      inputTokens: 0,
      outputTokens: 0,
      calls: 0,
      hasUnknownPrice: false,
    };
    entry.totalCost += readNumber(row, 'totalCost') ?? 0;
    entry.inputTokens += readNumber(row, 'inputTokens') ?? 0;
    entry.outputTokens += readNumber(row, 'outputTokens') ?? 0;
    entry.calls += readNumber(row, 'calls') ?? 1;
    if (row.priceKnown === false) entry.hasUnknownPrice = true;
    totals.set(currency, entry);
  }
  return [...totals.values()].sort((left, right) => left.currency.localeCompare(right.currency));
}

export type HarnessRunnerHealthState = 'healthy' | 'degraded' | 'unavailable';

export type HarnessRunnerAuthState = 'authenticated' | 'missing' | 'not-required' | 'unknown';

export interface HarnessRunnerCredentialRequirement {
  provider: string;
  key: string;
}

export interface HarnessRunnerHealthStatus {
  state: HarnessRunnerHealthState;
  reasons: readonly string[];
}

export interface HarnessRunnerAuthStatus {
  state: HarnessRunnerAuthState;
  required: readonly HarnessRunnerCredentialRequirement[];
  present: readonly string[];
  missing: readonly string[];
}

export interface HarnessRunnerRegistrationStatus {
  registered: boolean;
  registeredAt: string | null;
}

export interface HarnessRunnerAssignmentStatus {
  assigned: boolean;
  assignedAt: string | null;
}

export interface HarnessRunnerPluginStatus {
  installed: boolean;
  id: string | null;
  name: string | null;
  enabled: boolean;
  error: string | null;
}

export interface HarnessRunnerView {
  id: string;
  label: string;
  description: string | null;
  capabilities: readonly string[];
  order: number | null;
  pluginId: string | null;
  plugin: HarnessRunnerPluginStatus;
  health: HarnessRunnerHealthStatus;
  auth: HarnessRunnerAuthStatus;
  registration: HarnessRunnerRegistrationStatus;
  assignment: HarnessRunnerAssignmentStatus;
}

export interface HarnessRunnerCatalogView {
  catalogRevision: number;
  assignedRunnerId: string | null;
  runners: readonly HarnessRunnerView[];
}

export type HarnessRunnerPendingAction = 'register' | 'assign' | 'unassign';

export interface HarnessRunnerPending {
  runnerId: string;
  action: HarnessRunnerPendingAction;
}

export interface HarnessRunnerAssignmentIntent {
  id: string;
  assigned: boolean;
}
