/**
 * @module harness-usage/ui/helpers/attribution
 * @description What the attribution screen adds up from the calls.
 */
import type { HarnessCostRow } from "@decaf-ts/harness-core/ui/common";

/** Shown for a call with no project, task or agent. */
const NONE = "—";

/** Tokens of all the calls. */
export interface TokenTotals {
  readonly input: number;
  readonly output: number;
  readonly cache: number;
  /** Share of the prompt that came from the cache, in whole percent. */
  readonly cacheHitRate: number;
  /** Money the cache saved on the calls whose price snapshot has both rates. */
  readonly cacheSaved: number;
}

/** Calls of one project with one model of one provider. */
export interface AttributionRow {
  readonly key: string;
  readonly projectId: string;
  readonly model: string;
  readonly provider: string;
  readonly currency: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  /** `false` when none of the group's calls had a known price. */
  priceKnown: boolean;
  /** Whether any call of the group has no known price; `cost` then holds only the known calls. */
  hasUnknownPrice: boolean;
}

/** Cost of one project or one model. */
export interface BreakdownRow {
  readonly key: string;
  readonly label: string;
  readonly currency: string;
  cost: number;
  /** Whether any call of the group has no known price; `cost` then holds only the known calls. */
  hasUnknownPrice: boolean;
}

/** One level of the project, task and agent tree. */
export interface DrillNode {
  readonly key: string;
  /** Id of the project, task or agent, or a dash when the call has none. */
  readonly id: string;
  readonly label: string;
  readonly currency: string;
  readonly calls: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly cost: number;
  /** Whether any call of the node has no known price; `cost` then holds only the known calls. */
  readonly hasUnknownPrice: boolean;
  readonly children: readonly DrillNode[];
}

const slug = (value: string): string => value.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "x";
const byCost = (left: { cost: number }, right: { cost: number }): number => right.cost - left.cost;

/**
 * @description Adds up the tokens
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @return {TokenTotals} the totals.
 * @function tokenTotals
 */
export function tokenTotals(rows: readonly HarnessCostRow[]): TokenTotals {
  const sum = (field: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens"): number =>
    rows.reduce((total, row) => total + (row[field] ?? 0), 0);
  const input = sum("inputTokens");
  const read = sum("cacheReadTokens");
  return {
    input,
    output: sum("outputTokens"),
    cache: read + sum("cacheWriteTokens"),
    cacheHitRate: read + input > 0 ? Math.round((read / (read + input)) * 100) : 0,
    cacheSaved: rows.reduce((total, row) => total + (row.cacheSaved ?? 0), 0),
  };
}

/**
 * @description Spend of today or of this month
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"day"|"month"} scope - today or this month.
 * @param {Date} [now] - today.
 * @return {number} the spend.
 * @function spendWithin
 */
export function spendWithin(rows: readonly HarnessCostRow[], scope: "day" | "month", now: Date = new Date()): number {
  return rows.reduce((total, row) => (inSpendScope(row, scope, now) ? total + (row.totalCost ?? 0) : total), 0);
}

/**
 * @description Spend of one local day
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {Date} day - the local day.
 * @return {number} the spend of that day.
 * @function spendOnDay
 */
export function spendOnDay(rows: readonly HarnessCostRow[], day: Date): number {
  return rows.reduce((total, row) => {
    const date = new Date(row.createdAt);
    const same =
      date.getFullYear() === day.getFullYear() &&
      date.getMonth() === day.getMonth() &&
      date.getDate() === day.getDate();
    return same ? total + (row.totalCost ?? 0) : total;
  }, 0);
}

function inSpendScope(row: HarnessCostRow, scope: "day" | "month", now: Date): boolean {
  const date = new Date(row.createdAt);
  const inMonth = date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  return inMonth && (scope === "month" || date.getDate() === now.getDate());
}

/**
 * @description Whether a day or month total holds a call with an unknown price
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"day"|"month"} scope - today or this month.
 * @param {Date} [now] - today.
 * @return {boolean} true when any call in that period has `priceKnown === false`.
 * @function spendHasUnknownPrice
 */
export function spendHasUnknownPrice(
  rows: readonly HarnessCostRow[],
  scope: "day" | "month",
  now: Date = new Date()
): boolean {
  return rows.some((row) => inSpendScope(row, scope, now) && row.priceKnown === false);
}

/**
 * @description Spend of the whole month at the daily rate so far
 * @param {number} spent - spend of the month until today.
 * @param {Date} [now] - today.
 * @return {number} the projection.
 * @function projectedSpend
 */
export function projectedSpend(spent: number, now: Date = new Date()): number {
  return (spent / now.getDate()) * new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
}

/**
 * @description Groups the calls by project, provider and model, the most expensive first
 * @summary A row adds its `calls` count (one when absent), so a group of the server counts as its calls.
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @return {AttributionRow[]} the groups.
 * @function attributionOf
 */
export function attributionOf(rows: readonly HarnessCostRow[]): AttributionRow[] {
  const groups = new Map<string, AttributionRow>();
  for (const row of rows) {
    const projectId = row.projectId || NONE;
    const id = `${projectId}::${row.provider}::${row.model}`;
    const entry = groups.get(id) ?? {
      key: slug(id),
      projectId,
      model: row.model,
      provider: row.provider,
      currency: row.currency,
      calls: 0,
      inputTokens: 0,
      outputTokens: 0,
      cost: 0,
      priceKnown: false,
      hasUnknownPrice: false,
    };
    entry.calls += row.calls ?? 1;
    entry.inputTokens += row.inputTokens ?? 0;
    entry.outputTokens += row.outputTokens ?? 0;
    entry.cost += row.totalCost ?? 0;
    if (row.priceKnown !== false) entry.priceKnown = true;
    if (row.priceKnown === false) entry.hasUnknownPrice = true;
    groups.set(id, entry);
  }
  return [...groups.values()].sort(byCost);
}

/**
 * @description The five most expensive projects or models
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"projectId"|"model"} field - what to group by.
 * @return {BreakdownRow[]} the groups.
 * @function breakdownOf
 */
export function breakdownOf(rows: readonly HarnessCostRow[], field: "projectId" | "model"): BreakdownRow[] {
  const groups = new Map<string, BreakdownRow>();
  for (const row of rows) {
    const label = row[field] || NONE;
    const key = slug(label);
    const entry = groups.get(key) ?? { key, label, cost: 0, currency: row.currency, hasUnknownPrice: false };
    entry.cost += row.totalCost ?? 0;
    if (row.priceKnown === false) entry.hasUnknownPrice = true;
    groups.set(key, entry);
  }
  return [...groups.values()].sort(byCost).slice(0, 5);
}

const LEVELS = ["projectId", "taskId", "agentId"] as const;

/**
 * @description The cost of each project, opened by task and by agent
 * @summary The same calls as {@link attributionOf}, so the two always agree. A call with no task or agent stays
 * under a dash. A row adds its `calls` count to the node (one when absent).
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {number} [level] - level of the tree, for the calls of a node.
 * @param {string} [prefix] - key of the node above.
 * @return {DrillNode[]} the projects, the most expensive first.
 * @function drilldownOf
 */
export function drilldownOf(rows: readonly HarnessCostRow[], level = 0, prefix = ""): DrillNode[] {
  const field = LEVELS[level];
  if (!field) return [];
  const groups = new Map<string, HarnessCostRow[]>();
  for (const row of rows) {
    const key = `${prefix}${slug(row[field] || NONE)}`;
    const calls = groups.get(key);
    if (calls) calls.push(row);
    else groups.set(key, [row]);
  }
  return [...groups]
    .map(([key, calls]) => ({
      key,
      id: calls[0][field] || NONE,
      label: calls[0][field] || NONE,
      currency: calls[0].currency,
      calls: calls.reduce((total, row) => total + (row.calls ?? 1), 0),
      inputTokens: calls.reduce((total, row) => total + (row.inputTokens ?? 0), 0),
      outputTokens: calls.reduce((total, row) => total + (row.outputTokens ?? 0), 0),
      cost: calls.reduce((total, row) => total + (row.totalCost ?? 0), 0),
      hasUnknownPrice: calls.some((row) => row.priceKnown === false),
      children: drilldownOf(calls, level + 1, `${key}-`),
    }))
    .sort(byCost);
}

/**
 * @description The calls of one task, one agent or one model, added up
 * @summary The same accumulation as {@link attributionOf}, grouped by the
 * field given; a call with no value stays under a dash. The key is the task or
 * agent id, or for a model the slug of its provider and model, which is one
 * model of one provider. The groups are the most expensive first.
 * @param {readonly HarnessCostRow[]} rows - the calls.
 * @param {"taskId"|"agentId"|"model"} field - what to group by.
 * @return {AttributionRow[]} the groups.
 * @function byKey
 */
export function byKey(
  rows: readonly HarnessCostRow[],
  field: "taskId" | "agentId" | "model"
): AttributionRow[] {
  const groups = new Map<string, HarnessCostRow[]>();
  for (const row of rows) {
    const value = row[field] || NONE;
    const id = field === "model" ? `${row.provider}::${value}` : value;
    const calls = groups.get(id);
    if (calls) calls.push(row);
    else groups.set(id, [row]);
  }
  return [...groups.entries()]
    .map(([id, calls]) => {
      const parts = attributionOf(calls);
      const [first] = parts;
      return {
        key: field === "model" ? slug(id) : id,
        projectId: first?.projectId ?? NONE,
        model: field === "model" ? id.slice(id.indexOf("::") + 2) : (first?.model ?? ""),
        provider: first?.provider ?? "",
        currency: first?.currency ?? "USD",
        calls: parts.reduce((total, part) => total + part.calls, 0),
        inputTokens: parts.reduce((total, part) => total + part.inputTokens, 0),
        outputTokens: parts.reduce((total, part) => total + part.outputTokens, 0),
        cost: parts.reduce((total, part) => total + part.cost, 0),
        priceKnown: parts.some((part) => part.priceKnown),
        hasUnknownPrice: parts.some((part) => part.hasUnknownPrice),
      } satisfies AttributionRow;
    })
    .sort(byCost);
}

/**
 * @description The share of the cache and the cost for a million tokens of one model
 * @summary `cacheHit` is `cacheRead / (cacheRead + input)` in whole percent,
 * absent with nothing in both; `perMillion` is the cost by a million of input,
 * output and cache tokens, absent when a price is not known or there is no
 * token.
 * @param {readonly HarnessCostRow[]} rows - the calls of the model.
 * @return {{ cacheHit?: number; perMillion?: number }} the two facts of the model.
 * @function modelFacts
 */
export function modelFacts(rows: readonly HarnessCostRow[]): { cacheHit?: number; perMillion?: number } {
  const sum = (field: "inputTokens" | "outputTokens" | "cacheReadTokens" | "cacheWriteTokens"): number =>
    rows.reduce((total, row) => total + (row[field] ?? 0), 0);
  const input = sum("inputTokens");
  const cacheRead = sum("cacheReadTokens");
  const tokens = input + sum("outputTokens") + cacheRead + sum("cacheWriteTokens");
  const cacheHit = cacheRead + input > 0 ? Math.round((cacheRead / (cacheRead + input)) * 100) : undefined;
  const cost = rows.reduce((total, row) => total + (row.totalCost ?? 0), 0);
  const known = rows.length > 0 && rows.every((row) => row.priceKnown !== false);
  const perMillion = known && tokens > 0 ? (cost / tokens) * 1e6 : undefined;
  return {
    ...(cacheHit !== undefined ? { cacheHit } : {}),
    ...(perMillion !== undefined ? { perMillion } : {}),
  };
}
