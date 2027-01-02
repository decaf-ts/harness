/**
 * @module harness-prompt-studio/backend/services/dashboard
 * @description Project dashboard of Prompt Studio, owned by `PromptStudioService`.
 * @summary Sums the completions of one project (archived ones included, deleted ones are gone)
 * into totals, the last 30 local days of tokens and spend, spend series per currency, the counts
 * by model and by provider, the creation time of the latest completion and the count of
 * completions with no known price. Currencies are never added together: every amount names its
 * currency, and every currency gets its own day series.
 */
import type {
  PromptStudioDashboardDay,
  PromptStudioDashboardSpendSeries,
  PromptStudioDashboardView,
  PromptStudioCurrencyAmount,
} from "../../shared/contracts.js";
import type { PromptStudioCompletion } from "../../shared/models/PromptStudioCompletion.js";
import { promptStudioLocalDay } from "../../shared/spreadsheet.js";
import type { PromptStudioService } from "./PromptStudioService.js";

/** Number of local days the dashboard covers. */
export const PROMPT_STUDIO_DASHBOARD_DAYS = 30;

/** Local day keys of the last 30 local days, oldest first. */
function dashboardDays(now: Date): string[] {
  const days: string[] = [];
  for (let offset = PROMPT_STUDIO_DASHBOARD_DAYS - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset);
    days.push(promptStudioLocalDay(date));
  }
  return days;
}

/** Whether the completion carries a known cost that counts in the spend. */
function priced(row: PromptStudioCompletion): boolean {
  return (
    row.priceKnown === true &&
    typeof row.cost === "number" &&
    Number.isFinite(row.cost) &&
    typeof row.currency === "string" &&
    row.currency.length > 0
  );
}

/** Input and output tokens of a completion, zero when it stored no usage. */
function tokensOf(row: PromptStudioCompletion): { input: number; output: number } {
  const usage = row.usage;
  const input = typeof usage?.inputTokens === "number" && Number.isFinite(usage.inputTokens)
    ? usage.inputTokens
    : 0;
  const output = typeof usage?.outputTokens === "number" && Number.isFinite(usage.outputTokens)
    ? usage.outputTokens
    : 0;
  return { input, output };
}

/**
 * @description Build the dashboard of one project
 * @summary `404` when the core project does not exist. Every stored completion of the project is
 * counted, archived ones included and deleted ones absent; no completion is filtered by status in
 * the counts. Spend adds only completions with a known price that name their currency; a
 * completion without a known price is counted in `unpricedCount` and adds nothing to spend.
 * @param {PromptStudioService} studio - the owning service.
 * @param {string} projectId - the core project id.
 * @param {Date} [now] - the moment whose local day ends the 30-day window; the present when absent.
 * @param {...any} args - trailing decaf contextual arguments.
 * @return {Promise<PromptStudioDashboardView>} totals, days, series, groups, latest and unpriced.
 * @function dashboardView
 */
export async function dashboardView(
  studio: PromptStudioService,
  projectId: string,
  now: Date = new Date(),
  ...args: any[]
): Promise<PromptStudioDashboardView> {
  await studio.ensureProject(projectId, ...args);
  const rows = (await studio.allCompletions(...args)).filter(
    (row) => row.projectId === projectId
  );
  const dayKeys = dashboardDays(now);
  const daySet = new Set(dayKeys);
  const dayTokens = new Map<string, { inputTokens: number; outputTokens: number }>();
  const daySpend = new Map<string, Map<string, number>>();
  for (const day of dayKeys) {
    dayTokens.set(day, { inputTokens: 0, outputTokens: 0 });
    daySpend.set(day, new Map());
  }
  const totalSpend = new Map<string, number>();
  const models = new Map<string, number>();
  const providers = new Map<string, number>();
  let inputTokens = 0;
  let outputTokens = 0;
  let latest: number | null = null;
  let unpricedCount = 0;
  for (const row of rows) {
    models.set(row.model, (models.get(row.model) ?? 0) + 1);
    providers.set(row.provider, (providers.get(row.provider) ?? 0) + 1);
    const tokens = tokensOf(row);
    inputTokens += tokens.input;
    outputTokens += tokens.output;
    if (typeof row.createdAt === "number" && Number.isFinite(row.createdAt)) {
      latest = latest === null ? row.createdAt : Math.max(latest, row.createdAt);
    }
    if (row.priceKnown !== true) unpricedCount += 1;
    const isPriced = priced(row);
    if (isPriced) {
      const currency = row.currency as string;
      totalSpend.set(currency, (totalSpend.get(currency) ?? 0) + (row.cost as number));
    }
    const day = promptStudioLocalDay(new Date(row.createdAt));
    if (!daySet.has(day)) continue;
    const tokensOfDay = dayTokens.get(day)!;
    tokensOfDay.inputTokens += tokens.input;
    tokensOfDay.outputTokens += tokens.output;
    if (isPriced) {
      const currency = row.currency as string;
      const spend = daySpend.get(day)!;
      spend.set(currency, (spend.get(currency) ?? 0) + (row.cost as number));
    }
  }
  const amounts = (spend: Map<string, number>): PromptStudioCurrencyAmount[] =>
    [...spend.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([currency, cost]) => ({ currency, cost }));
  const days: PromptStudioDashboardDay[] = dayKeys.map((day) => ({
    day,
    inputTokens: dayTokens.get(day)!.inputTokens,
    outputTokens: dayTokens.get(day)!.outputTokens,
    spend: amounts(daySpend.get(day)!),
  }));
  const currencies = new Set<string>(totalSpend.keys());
  for (const spend of daySpend.values()) for (const currency of spend.keys()) currencies.add(currency);
  const spendSeries: PromptStudioDashboardSpendSeries[] = [...currencies]
    .sort((left, right) => left.localeCompare(right))
    .map((currency) => ({
      currency,
      points: dayKeys.map((day) => ({
        day,
        cost: daySpend.get(day)!.get(currency) ?? 0,
      })),
    }));
  const groups = <T>(
    map: Map<string, number>,
    key: string
  ): T[] =>
    [...map.entries()]
      .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
      .map(([name, count]) => ({ [key]: name, count }) as T);
  return {
    totals: {
      inputTokens,
      outputTokens,
      spend: amounts(totalSpend),
      completions: rows.length,
    },
    days,
    spendSeries,
    models: groups<{ model: string; count: number }>(models, "model"),
    providers: groups<{ provider: string; count: number }>(providers, "provider"),
    latest,
    unpricedCount,
  };
}
