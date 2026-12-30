import "reflect-metadata";
import { HarnessError } from "../../../shared/errors";

export type BudgetScope = "company" | "project";
export type BudgetState = "unset" | "ok" | "warning" | "hard-stop";

export type BudgetOnCap = "stop" | "ask";

export interface BudgetLayer {
  limit: number;
  /** Limit of the present local day in `currency`; absent means none. */
  daily?: number;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  /** Limit of the present local month for each agent profile id, in `currency`. */
  agentCaps?: Record<string, number>;
  /** Limit of one run, in `currency`. */
  perRun?: number;
  /** Limit of a task with no cap of its own, in USD. */
  perTask?: number;
  /** What reaching a limit does; absent means `stop`. */
  onCap?: BudgetOnCap;
  /** Estimate above which the next call asks before it runs; used in slice 7. */
  askAbove?: number;
  /** Use the first cheaper reserve near the alert; absent means off. */
  cheaperAtAlert?: boolean;
  /**
   * Alerts already told, by limit key (`limit`, `daily`, `provider:<id>`,
   * `agent:<id>`); the value is `<YYYY-MM or YYYY-MM-DD>:<warning or hard-stop>`.
   * Never answered by a route nor taken from a request.
   */
  alerted?: Record<string, string>;
  updatedAt: string | null;
}

export interface PersistedBudgetState {
  company: BudgetLayer | null;
  projects: Record<string, BudgetLayer>;
}

export interface BudgetProviderUsage {
  provider: string;
  cap: number | null;
  spent: number;
  currency: string;
  usageRatio: number | null;
  state: BudgetState;
}

export interface BudgetAgentUsage {
  agentId: string;
  cap: number | null;
  spent: number;
  state: BudgetState;
}

export interface HarnessBudgetView {
  scope: BudgetScope;
  projectId: string | null;
  limit: number;
  daily: number | null;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  agentCaps: Record<string, number>;
  perRun: number | null;
  perTask: number | null;
  onCap: BudgetOnCap;
  askAbove: number | null;
  cheaperAtAlert: boolean;
  spent: number;
  spentToday: number;
  spentCurrency: string;
  /** Spend where the warning starts: `limit` × `warningThreshold` (marker only; the month limit stops at `limit`). */
  warningAt: number;
  /** Threshold marker: `limit` × `hardStopThreshold` (the month limit itself is `hard-stop` at `limit`; `daily` and provider caps stop at `hardStopThreshold`). */
  hardStopAt: number;
  usageRatio: number;
  state: BudgetState;
  dailyState: BudgetState;
  /** Local month of the sums, `YYYY-MM`. */
  month: string;
  callsWithoutPrice: number;
  /** Amounts of the other currencies of the month; never added to `spent`. */
  uncounted: { currency: string; amount: number }[];
  providerUsage: BudgetProviderUsage[];
  agentUsage: BudgetAgentUsage[];
  updatedAt: string | null;
}

export interface BudgetScopeInput {
  scope?: unknown;
  projectId?: unknown;
  scopeId?: unknown;
}

export interface BudgetUpdateInput extends BudgetScopeInput {
  limit?: unknown;
  daily?: unknown;
  currency?: unknown;
  warningThreshold?: unknown;
  hardStopThreshold?: unknown;
  providerCaps?: unknown;
  agentCaps?: unknown;
  perRun?: unknown;
  perTask?: unknown;
  onCap?: unknown;
  askAbove?: unknown;
  cheaperAtAlert?: unknown;
}

export interface ResolvedBudgetScope {
  scope: BudgetScope;
  projectId: string | null;
}

/**
 * @description One limit of a layer that is at its alert or at its end
 * @summary Answered by `GET /ai/budgets`; `limit` is the key (`limit`, `daily`,
 * `provider:<id>`, `agent:<id>`) and `label` the name of the agent or provider,
 * else empty.
 * @interface BudgetAlertView
 * @category Budget
 */
export interface BudgetAlertView {
  scope: BudgetScope;
  projectId?: string;
  name: string;
  limit: string;
  label: string;
  spent: number;
  cap: number;
  currency: string;
  state: "warning" | "hard-stop";
}

/**
 * @description One project layer with a limit of any kind
 * @interface BudgetProjectView
 * @category Budget
 */
export interface BudgetProjectView {
  projectId: string;
  name: string;
  archived: boolean;
  view: HarnessBudgetView;
}

/**
 * @description Answer of `GET /ai/budgets`: the installation, the projects with a limit and the alerts
 * @interface BudgetsView
 * @category Budget
 */
export interface BudgetsView {
  company: HarnessBudgetView;
  projects: BudgetProjectView[];
  alerts: BudgetAlertView[];
}

export const DEFAULT_BUDGET_LIMIT = 0;
export const DEFAULT_BUDGET_CURRENCY = "USD";
export const DEFAULT_BUDGET_WARNING_THRESHOLD = 0.8;
export const DEFAULT_BUDGET_HARD_STOP_THRESHOLD = 1;

const CURRENCY_PATTERN = /^[A-Za-z]{3}$/;

export function budgetValidationError(message: string): HarnessError {
  return new HarnessError(message, "ValidationError", 400);
}

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim().length
    ? value.trim()
    : undefined;
}

function finite(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return (
    !!value && typeof value === "object" && !Array.isArray(value)
  );
}

export function defaultBudgetLayer(): BudgetLayer {
  return {
    limit: DEFAULT_BUDGET_LIMIT,
    currency: DEFAULT_BUDGET_CURRENCY,
    warningThreshold: DEFAULT_BUDGET_WARNING_THRESHOLD,
    hardStopThreshold: DEFAULT_BUDGET_HARD_STOP_THRESHOLD,
    providerCaps: {},
    agentCaps: {},
    updatedAt: null,
  };
}

function parseProviderCaps(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const caps: Record<string, number> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    const cap = finite(rawValue);
    if (key && cap !== undefined && cap >= 0) caps[key] = cap;
  }
  return caps;
}

function parseAgentCaps(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const caps: Record<string, number> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    const cap = finite(rawValue);
    if (key && cap !== undefined && cap > 0) caps[key] = cap;
  }
  return caps;
}

function positive(value: unknown): number | undefined {
  const amount = finite(value);
  return amount !== undefined && amount > 0 ? amount : undefined;
}

function parseAlerted(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined;
  const alerted: Record<string, string> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    const told = typeof rawValue === "string" ? rawValue.trim() : "";
    if (key && told) alerted[key] = told;
  }
  return Object.keys(alerted).length ? alerted : undefined;
}

function parseLayer(value: unknown): BudgetLayer | null {
  if (!isRecord(value)) return null;
  const limit = finite(value.limit);
  const currency = text(value.currency);
  if (limit === undefined || limit < 0) return null;
  if (!currency || !CURRENCY_PATTERN.test(currency)) return null;
  const warningThreshold =
    finite(value.warningThreshold) ?? DEFAULT_BUDGET_WARNING_THRESHOLD;
  const hardStopThreshold =
    finite(value.hardStopThreshold) ?? DEFAULT_BUDGET_HARD_STOP_THRESHOLD;
  if (warningThreshold <= 0 || hardStopThreshold <= 0) return null;
  if (warningThreshold > hardStopThreshold) return null;
  const daily = finite(value.daily);
  const perRun = positive(value.perRun);
  const perTask = positive(value.perTask);
  const askAbove = positive(value.askAbove);
  const onCap =
    value.onCap === "ask" || value.onCap === "stop" ? value.onCap : undefined;
  const cheaperAtAlert =
    typeof value.cheaperAtAlert === "boolean"
      ? value.cheaperAtAlert
      : undefined;
  const alerted = parseAlerted(value.alerted);
  return {
    limit,
    ...(daily !== undefined && daily > 0 ? { daily } : {}),
    currency: currency.toUpperCase(),
    warningThreshold,
    hardStopThreshold,
    providerCaps: parseProviderCaps(value.providerCaps),
    agentCaps: parseAgentCaps(value.agentCaps),
    ...(perRun !== undefined ? { perRun } : {}),
    ...(perTask !== undefined ? { perTask } : {}),
    ...(onCap !== undefined ? { onCap } : {}),
    ...(askAbove !== undefined ? { askAbove } : {}),
    ...(cheaperAtAlert !== undefined ? { cheaperAtAlert } : {}),
    ...(alerted !== undefined ? { alerted } : {}),
    updatedAt: text(value.updatedAt) ?? null,
  };
}

export function parseBudgetState(value: unknown): PersistedBudgetState {
  const record = isRecord(value) ? value : {};
  const projects: Record<string, BudgetLayer> = {};
  if (isRecord(record.projects)) {
    for (const [rawId, entry] of Object.entries(record.projects)) {
      const id = rawId.trim();
      const layer = parseLayer(entry);
      if (id && layer) projects[id] = layer;
    }
  }
  return {
    company: parseLayer(record.company),
    projects,
  };
}

export function resolveBudgetScope(
  input: BudgetScopeInput | null | undefined
): ResolvedBudgetScope {
  const source = isRecord(input) ? input : {};
  const rawScope = text(source.scope)?.toLowerCase();
  const projectId = text(source.projectId) ?? text(source.scopeId);
  let scope: BudgetScope;
  if (!rawScope) {
    scope = projectId ? "project" : "company";
  } else if (rawScope === "company" || rawScope === "project") {
    scope = rawScope;
  } else {
    throw budgetValidationError(
      'Budget scope must be "company" or "project"'
    );
  }
  if (scope === "project") {
    if (!projectId) {
      throw budgetValidationError(
        "Project-scoped budgets require a projectId"
      );
    }
    return { scope, projectId };
  }
  return { scope: "company", projectId: null };
}

export function normalizeProviderCaps(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    throw budgetValidationError(
      "providerCaps must be an object mapping provider ids to non-negative numbers"
    );
  }
  const caps: Record<string, number> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    if (!key) {
      throw budgetValidationError(
        "providerCaps keys must be non-empty provider ids"
      );
    }
    const cap = finite(rawValue);
    if (cap === undefined || cap < 0) {
      throw budgetValidationError(
        `Provider cap for "${key}" must be a non-negative finite number`
      );
    }
    caps[key] = cap;
  }
  return caps;
}

export function normalizeAgentCaps(value: unknown): Record<string, number> {
  if (!isRecord(value)) {
    throw budgetValidationError(
      "agentCaps must be an object mapping agent profile ids to positive numbers"
    );
  }
  const caps: Record<string, number> = {};
  for (const [rawKey, rawValue] of Object.entries(value)) {
    const key = rawKey.trim();
    if (!key) {
      throw budgetValidationError(
        "agentCaps keys must be non-empty agent profile ids"
      );
    }
    const cap = finite(rawValue);
    if (cap === undefined || cap <= 0) {
      throw budgetValidationError(
        `Agent cap for "${key}" must be a positive finite number`
      );
    }
    caps[key] = cap;
  }
  return caps;
}

function optionalPositive(
  value: unknown,
  existing: number | undefined,
  name: string
): number | undefined {
  if (value === undefined) return existing;
  if (value === null) return undefined;
  const amount = finite(value);
  if (amount === undefined || amount <= 0) {
    throw budgetValidationError(
      `${name} must be a positive finite number, or null`
    );
  }
  return amount;
}

/**
 * @description The alerts still told after a limit changes
 * @summary Keeps the keys whose limit kept the same value and drops every key
 * whose limit changed or was taken out, so the next look tells again.
 * @param {BudgetLayer} existing - layer before the change.
 * @param {BudgetLayer} next - layer after the change.
 * @return {Record<string, string> | undefined} the kept alerts, or none.
 * @function pruneAlerted
 * @category Budget
 */
function pruneAlerted(
  existing: BudgetLayer,
  next: BudgetLayer
): Record<string, string> | undefined {
  if (!existing.alerted) return undefined;
  const kept: Record<string, string> = { ...existing.alerted };
  if (existing.limit !== next.limit) delete kept.limit;
  if (existing.daily !== next.daily) delete kept.daily;
  const oldCaps = existing.providerCaps ?? {};
  const newCaps = next.providerCaps ?? {};
  for (const key of new Set([...Object.keys(oldCaps), ...Object.keys(newCaps)])) {
    if (oldCaps[key] !== newCaps[key]) delete kept[`provider:${key}`];
  }
  const oldAgents = existing.agentCaps ?? {};
  const newAgents = next.agentCaps ?? {};
  for (const key of new Set([...Object.keys(oldAgents), ...Object.keys(newAgents)])) {
    if (oldAgents[key] !== newAgents[key]) delete kept[`agent:${key}`];
  }
  return Object.keys(kept).length ? kept : undefined;
}

export function normalizeBudgetLayer(
  input: BudgetUpdateInput,
  existing: BudgetLayer
): BudgetLayer {
  const scopeFields = new Set(["scope", "scopeId", "projectId", "limit", "currency"]);
  const changesAnotherField = Object.entries(input as Record<string, unknown>).some(
    ([key, value]) => value !== undefined && !scopeFields.has(key)
  );
  let limit: number;
  if (input.limit === null) {
    limit = 0;
  } else if (input.limit === undefined) {
    if (!changesAnotherField) {
      throw budgetValidationError(
        "Budget limit must be a positive finite number"
      );
    }
    limit = existing.limit;
  } else {
    const value = finite(input.limit);
    if (value === undefined || value <= 0) {
      throw budgetValidationError(
        "Budget limit must be a positive finite number"
      );
    }
    limit = value;
  }
  let currency: string;
  if (input.currency === undefined) {
    if (!changesAnotherField) {
      throw budgetValidationError(
        "Budget currency must be a three-letter ISO 4217 code"
      );
    }
    currency = existing.currency;
  } else {
    const value = text(input.currency);
    if (!value || !CURRENCY_PATTERN.test(value)) {
      throw budgetValidationError(
        "Budget currency must be a three-letter ISO 4217 code"
      );
    }
    currency = value.toUpperCase();
  }
  let daily: number | undefined;
  if (input.daily === undefined) {
    daily = existing.daily;
  } else if (input.daily === null) {
    daily = undefined;
  } else {
    const value = finite(input.daily);
    if (value === undefined || value <= 0) {
      throw budgetValidationError(
        "daily must be a positive finite number, or null"
      );
    }
    daily = value;
  }
  const warningThreshold =
    input.warningThreshold === undefined
      ? existing.warningThreshold
      : finite(input.warningThreshold);
  if (warningThreshold === undefined || warningThreshold <= 0) {
    throw budgetValidationError(
      "warningThreshold must be a positive finite number"
    );
  }
  const hardStopThreshold =
    input.hardStopThreshold === undefined
      ? existing.hardStopThreshold
      : finite(input.hardStopThreshold);
  if (hardStopThreshold === undefined || hardStopThreshold <= 0) {
    throw budgetValidationError(
      "hardStopThreshold must be a positive finite number"
    );
  }
  if (warningThreshold > hardStopThreshold) {
    throw budgetValidationError(
      "warningThreshold must not exceed hardStopThreshold"
    );
  }
  const providerCaps =
    input.providerCaps === undefined
      ? { ...existing.providerCaps }
      : normalizeProviderCaps(input.providerCaps);
  const agentCaps =
    input.agentCaps === undefined
      ? { ...(existing.agentCaps ?? {}) }
      : normalizeAgentCaps(input.agentCaps);
  const perRun = optionalPositive(input.perRun, existing.perRun, "perRun");
  const perTask = optionalPositive(input.perTask, existing.perTask, "perTask");
  const askAbove = optionalPositive(input.askAbove, existing.askAbove, "askAbove");
  let onCap: BudgetOnCap | undefined;
  if (input.onCap === undefined) {
    onCap = existing.onCap;
  } else if (input.onCap === "stop" || input.onCap === "ask") {
    onCap = input.onCap;
  } else {
    throw budgetValidationError('onCap must be "stop" or "ask"');
  }
  let cheaperAtAlert: boolean | undefined;
  if (input.cheaperAtAlert === undefined) {
    cheaperAtAlert = existing.cheaperAtAlert;
  } else if (typeof input.cheaperAtAlert === "boolean") {
    cheaperAtAlert = input.cheaperAtAlert;
  } else {
    throw budgetValidationError("cheaperAtAlert must be a boolean");
  }
  const layer: BudgetLayer = {
    limit,
    ...(daily !== undefined ? { daily } : {}),
    currency,
    warningThreshold,
    hardStopThreshold,
    providerCaps,
    agentCaps,
    ...(perRun !== undefined ? { perRun } : {}),
    ...(perTask !== undefined ? { perTask } : {}),
    ...(onCap !== undefined ? { onCap } : {}),
    ...(askAbove !== undefined ? { askAbove } : {}),
    ...(cheaperAtAlert !== undefined ? { cheaperAtAlert } : {}),
    updatedAt: new Date().toISOString(),
  };
  const alerted = pruneAlerted(existing, layer);
  if (alerted) layer.alerted = alerted;
  return layer;
}

export function ratioState(
  ratio: number,
  warningThreshold: number,
  hardStopThreshold: number
): BudgetState {
  if (ratio >= hardStopThreshold) return "hard-stop";
  if (ratio >= warningThreshold) return "warning";
  return "ok";
}
