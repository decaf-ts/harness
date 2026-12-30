import { InternalError } from '@decaf-ts/db-decorators';
import { normalizeCostRow, type HarnessCostRow } from '@decaf-ts/harness-core/ui/common';

/**
 * @description Error raised by the harness cost client.
 * @summary Thrown when {@link createHarnessCostClient} cannot find a fetch
 * implementation, when a cost endpoint rejects the request, or when its response
 * does not have the expected shape: a cost-row array from `list` (`GET /ai/cost`),
 * a `groups` array from `groups` (`GET /ai/cost/groups`), a `rows` array and a
 * finite `total` from `page` (`GET /ai/cost/page`), the three name maps from
 * `names` (`GET /ai/cost/names`), or a month with its lines and totals from
 * `statement` (`GET /ai/cost/statement`).
 * @class HarnessCostClientError
 * @extends InternalError
 * @category Harness UI
 */
export class HarnessCostClientError extends InternalError {
  constructor(message: string) {
    super(message);
    this.name = 'HarnessCostClientError';
  }
}

/**
 * @description Optional filters for a cost-row query.
 * @summary Narrows the cost endpoint by session, project, task, agent, run,
 * provider, or model, and by an inclusive time window (`from`/`to`). Empty or
 * undefined fields are omitted from the request.
 * @interface HarnessCostQuery
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostQuery {
  sessionId?: string;
  projectId?: string;
  taskId?: string;
  agentId?: string;
  runId?: string;
  provider?: string;
  model?: string;
  from?: string | number;
  to?: string | number;
}

/**
 * @description A range of local days of the server, both included.
 * @summary Days as `YYYY-MM-DD`, the way the cost routes take them.
 * @interface HarnessCostRange
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostRange {
  from: string;
  to: string;
}

/**
 * @description One page of calls and how many calls the range has.
 * @summary `rows` are the calls of the page; `total` counts every call of the
 * range, not only the page.
 * @interface HarnessCostPage
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostPage {
  rows: HarnessCostRow[];
  total: number;
}

/**
 * @description One project named in the cost readings
 * @interface HarnessCostProjectName
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostProjectName {
  name: string;
  billingCode?: string;
}

/**
 * @description Names of the projects, tasks and agents that have calls in a range of days
 * @summary An id with no row has no entry; the screens show the id instead.
 * @interface HarnessCostNames
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostNames {
  projects: Record<string, HarnessCostProjectName>;
  tasks: Record<string, string>;
  agents: Record<string, string>;
}

/**
 * @description Amount of money in one currency
 * @interface HarnessCostSpend
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostSpend {
  amount: number;
  currency: string;
}

/**
 * @description One conversation of a range with what it cost
 * @summary `deleted` is true when the conversation row is gone; `title` and
 * `workspaceId` are absent then. `spend` has one entry for each currency.
 * @interface HarnessCostSessionLine
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostSessionLine {
  sessionId: string;
  title?: string;
  deleted: boolean;
  workspaceId?: string;
  projectId?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: HarnessCostSpend[];
  priceUnknown: boolean;
  lastAt: number;
}

/**
 * @description One page of conversations and how many the range has
 * @interface HarnessCostSessionsPage
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostSessionsPage {
  rows: HarnessCostSessionLine[];
  total: number;
}

/**
 * @description One agent of a range with what it cost and what trying again cost
 * @summary `agentId` is absent for the calls with no agent. `finishedTasks`
 * counts the tasks `done` that have a call of the agent; `costPerFinished` is
 * there only with one currency and one finished task or more; `retries` counts
 * different pairs of task and try above 1.
 * @interface HarnessCostAgentLine
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostAgentLine {
  agentId?: string;
  name?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: HarnessCostSpend[];
  priceUnknown: boolean;
  finishedTasks: number;
  costPerFinished?: HarnessCostSpend;
  retries: number;
  retrySpend: HarnessCostSpend[];
}

/**
 * @description One project and currency of the statement of a month
 * @summary `projectId`, `name` and `billingCode` are absent for the calls of no project;
 * `callsWithoutPrice` counts the calls of the line with no known price.
 * @interface HarnessCostStatementLine
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostStatementLine {
  projectId?: string;
  name?: string;
  billingCode?: string;
  currency: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  callsWithoutPrice: number;
}

/**
 * @description Total of one currency in the statement of a month
 * @interface HarnessCostStatementTotal
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostStatementTotal {
  currency: string;
  calls: number;
  cost: number;
  callsWithoutPrice: number;
}

/**
 * @description Statement of a month: the lines by project and currency, and the totals by currency
 * @interface HarnessCostStatement
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostStatement {
  month: string;
  lines: HarnessCostStatementLine[];
  totals: HarnessCostStatementTotal[];
}

/**
 * @description Minimal cost-read client contract.
 * @summary `groups` gives the calls equal where the screens group them, added
 * up by the server into rows with a `calls` count; `page` gives one page of the
 * calls, the most recent first, with the total, and only one conversation when
 * `sessionId` is given; `list` gives every call of the range, for the export;
 * `names` gives the names of the ids the calls hold; `sessions` gives one page
 * of conversations with what each cost, the most expensive first; `agents`
 * gives one line for each agent with what it cost and what trying again cost;
 * `statement` gives the statement of a month: one line for each project and
 * currency and the total of each currency.
 * Implemented by {@link createHarnessCostClient} and easy to fake in tests.
 * @interface HarnessCostClient
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostClient {
  list(query?: HarnessCostQuery): Promise<HarnessCostRow[]>;
  groups(range: HarnessCostRange): Promise<HarnessCostRow[]>;
  page(range: HarnessCostRange, page: number, limit: number, sessionId?: string): Promise<HarnessCostPage>;
  names(range: HarnessCostRange): Promise<HarnessCostNames>;
  sessions(range: HarnessCostRange, projectId: string | null | undefined, page: number, limit: number): Promise<HarnessCostSessionsPage>;
  agents(range: HarnessCostRange): Promise<HarnessCostAgentLine[]>;
  statement(month: string): Promise<HarnessCostStatement>;
}

/**
 * @description Construction options for {@link createHarnessCostClient}.
 * @summary Supplies the endpoint `baseUrl`, an optional `fetchImpl` override
 * (defaults to the global `fetch`), extra request `headers`, and the `path`
 * appended to the base URL (defaults to `/ai/cost`).
 * @interface HarnessCostClientOptions
 * @memberOf module:for-angular/harness-ui/ai
 */
export interface HarnessCostClientOptions {
  baseUrl: string;
  fetchImpl?: typeof fetch;
  headers?: Record<string, string>;
  path?: string;
}

function appendQuery(url: string, query: object | undefined): string {
  if (!query) return url;
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    search.set(key, String(value));
  }
  const suffix = search.toString();
  return suffix.length ? `${url}?${suffix}` : url;
}

function normalizedRows(payload: unknown, message: string): HarnessCostRow[] {
  if (!Array.isArray(payload)) throw new HarnessCostClientError(message);
  return payload.map((entry) => normalizeCostRow(entry)).filter((row): row is HarnessCostRow => row !== undefined);
}

function recordOf(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function numberOf(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function spendOf(value: unknown): HarnessCostSpend[] {
  if (!Array.isArray(value)) return [];
  const entries: HarnessCostSpend[] = [];
  for (const entry of value) {
    if (!recordOf(entry)) continue;
    const amount = numberOf(entry['amount']);
    const currency = typeof entry['currency'] === 'string' && entry['currency'] ? entry['currency'] : undefined;
    if (amount === undefined || !currency) continue;
    entries.push({ amount, currency });
  }
  return entries;
}

function sessionLineOf(value: unknown): HarnessCostSessionLine | undefined {
  if (!recordOf(value)) return undefined;
  const sessionId = typeof value['sessionId'] === 'string' && value['sessionId'] ? value['sessionId'] : undefined;
  const lastAt = numberOf(value['lastAt']);
  if (!sessionId || lastAt === undefined) return undefined;
  const title = typeof value['title'] === 'string' && value['title'] ? value['title'] : undefined;
  const workspaceId =
    typeof value['workspaceId'] === 'string' && value['workspaceId'] ? value['workspaceId'] : undefined;
  const projectId = typeof value['projectId'] === 'string' && value['projectId'] ? value['projectId'] : undefined;
  return {
    sessionId,
    ...(title ? { title } : {}),
    deleted: value['deleted'] === true,
    ...(workspaceId ? { workspaceId } : {}),
    ...(projectId ? { projectId } : {}),
    calls: numberOf(value['calls']) ?? 0,
    inputTokens: numberOf(value['inputTokens']) ?? 0,
    outputTokens: numberOf(value['outputTokens']) ?? 0,
    spend: spendOf(value['spend']),
    priceUnknown: value['priceUnknown'] === true,
    lastAt,
  };
}

function agentLineOf(value: unknown): HarnessCostAgentLine | undefined {
  if (!recordOf(value)) return undefined;
  const agentId = typeof value['agentId'] === 'string' && value['agentId'] ? value['agentId'] : undefined;
  const name = typeof value['name'] === 'string' && value['name'] ? value['name'] : undefined;
  const cost = recordOf(value['costPerFinished']) ? value['costPerFinished'] : undefined;
  const costAmount = cost ? numberOf(cost['amount']) : undefined;
  const costCurrency = cost && typeof cost['currency'] === 'string' && cost['currency'] ? cost['currency'] : undefined;
  return {
    ...(agentId ? { agentId } : {}),
    ...(name ? { name } : {}),
    calls: numberOf(value['calls']) ?? 0,
    inputTokens: numberOf(value['inputTokens']) ?? 0,
    outputTokens: numberOf(value['outputTokens']) ?? 0,
    spend: spendOf(value['spend']),
    priceUnknown: value['priceUnknown'] === true,
    finishedTasks: numberOf(value['finishedTasks']) ?? 0,
    ...(costAmount !== undefined && costCurrency
      ? { costPerFinished: { amount: costAmount, currency: costCurrency } }
      : {}),
    retries: numberOf(value['retries']) ?? 0,
    retrySpend: spendOf(value['retrySpend']),
  };
}

function statementLineOf(value: unknown): HarnessCostStatementLine | undefined {
  if (!recordOf(value)) return undefined;
  const currency = typeof value['currency'] === 'string' && value['currency'] ? value['currency'] : undefined;
  if (!currency) return undefined;
  const projectId = typeof value['projectId'] === 'string' && value['projectId'] ? value['projectId'] : undefined;
  const name = typeof value['name'] === 'string' && value['name'] ? value['name'] : undefined;
  const billingCode = typeof value['billingCode'] === 'string' && value['billingCode'] ? value['billingCode'] : undefined;
  return {
    ...(projectId ? { projectId } : {}),
    ...(name ? { name } : {}),
    ...(billingCode ? { billingCode } : {}),
    currency,
    calls: numberOf(value['calls']) ?? 0,
    inputTokens: numberOf(value['inputTokens']) ?? 0,
    outputTokens: numberOf(value['outputTokens']) ?? 0,
    cost: numberOf(value['cost']) ?? 0,
    callsWithoutPrice: numberOf(value['callsWithoutPrice']) ?? 0,
  };
}

function statementTotalOf(value: unknown): HarnessCostStatementTotal | undefined {
  if (!recordOf(value)) return undefined;
  const currency = typeof value['currency'] === 'string' && value['currency'] ? value['currency'] : undefined;
  if (!currency) return undefined;
  return {
    currency,
    calls: numberOf(value['calls']) ?? 0,
    cost: numberOf(value['cost']) ?? 0,
    callsWithoutPrice: numberOf(value['callsWithoutPrice']) ?? 0,
  };
}

/**
 * @description Build a cost client backed by a REST cost endpoint.
 * @summary Creates a {@link HarnessCostClient} that issues `GET` requests to the
 * cost endpoint: `${baseUrl}${path}` for every call, `/groups` for the calls the
 * server added up and `/page` for one page of calls (with the query serialized
 * as URL parameters). Each response row is mapped through
 * {@link normalizeCostRow}, and returns the valid cost rows, dropping malformed
 * entries. A missing fetch implementation, a non-OK response, a malformed JSON
 * payload, or a payload without the expected shape raises
 * {@link HarnessCostClientError}.
 * @param {HarnessCostClientOptions} options - endpoint and transport options.
 * @returns {HarnessCostClient} the configured cost client.
 * @throws {HarnessCostClientError} when no fetch implementation is available,
 * the endpoint rejects the request, the payload is malformed JSON, the payload
 * is not an array, or the page has no `rows` array and finite `total`.
 * @function createHarnessCostClient
 * @memberOf module:for-angular/harness-ui/ai
 */
export function createHarnessCostClient(options: HarnessCostClientOptions): HarnessCostClient {
  const baseUrl = options.baseUrl.replace(/\/+$/, '');
  const path = options.path ?? '/ai/cost';
  const fetchImpl = options.fetchImpl ?? (globalThis as unknown as { fetch?: typeof fetch }).fetch?.bind(globalThis);

  async function getJson(url: string): Promise<unknown> {
    if (!fetchImpl) {
      throw new HarnessCostClientError('The cost client requires a fetch implementation');
    }
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.headers ?? {}),
      },
      cache: 'no-store',
    });
    if (!response.ok) {
      throw new HarnessCostClientError(`Cost endpoint rejected the request with status ${response.status}`);
    }
    return response.json().catch(() => {
      throw new HarnessCostClientError('Cost endpoint returned a malformed JSON payload');
    });
  }

  return {
    async list(query?: HarnessCostQuery): Promise<HarnessCostRow[]> {
      return normalizedRows(await getJson(appendQuery(`${baseUrl}${path}`, query)), 'Cost endpoint did not return a cost row array');
    },
    async groups(range: HarnessCostRange): Promise<HarnessCostRow[]> {
      const payload = await getJson(appendQuery(`${baseUrl}${path}/groups`, range));
      if (!payload || typeof payload !== 'object' || !Array.isArray((payload as { groups?: unknown }).groups)) {
        throw new HarnessCostClientError('Cost groups endpoint did not return a groups array');
      }
      return normalizedRows((payload as { groups: unknown[] }).groups, 'Cost groups endpoint did not return a groups array');
    },
    async names(range: HarnessCostRange): Promise<HarnessCostNames> {
      const payload = await getJson(appendQuery(`${baseUrl}${path}/names`, range));
      const answer = payload as { projects?: unknown; tasks?: unknown; agents?: unknown } | null;
      const recordOf = (value: unknown): value is Record<string, unknown> =>
        !!value && typeof value === 'object' && !Array.isArray(value);
      if (
        !answer ||
        typeof answer !== 'object' ||
        !recordOf(answer.projects) ||
        !recordOf(answer.tasks) ||
        !recordOf(answer.agents)
      ) {
        throw new HarnessCostClientError('Cost names endpoint did not return the name maps');
      }
      const projects: Record<string, HarnessCostProjectName> = {};
      for (const [id, value] of Object.entries(answer.projects)) {
        if (!recordOf(value) || typeof value['name'] !== 'string') continue;
        projects[id] = {
          name: value['name'],
          ...(typeof value['billingCode'] === 'string' && value['billingCode'] ? { billingCode: value['billingCode'] } : {}),
        };
      }
      const texts = (value: Record<string, unknown>): Record<string, string> => {
        const out: Record<string, string> = {};
        for (const [id, text] of Object.entries(value)) if (typeof text === 'string') out[id] = text;
        return out;
      };
      return { projects, tasks: texts(answer.tasks), agents: texts(answer.agents) };
    },
    async page(range: HarnessCostRange, page: number, limit: number, sessionId?: string): Promise<HarnessCostPage> {
      const payload = await getJson(appendQuery(`${baseUrl}${path}/page`, { ...range, page, limit, sessionId }));
      const answer = payload as { rows?: unknown; total?: unknown } | null;
      if (
        !answer ||
        typeof answer !== 'object' ||
        !Array.isArray(answer.rows) ||
        typeof answer.total !== 'number' ||
        !Number.isFinite(answer.total)
      ) {
        throw new HarnessCostClientError('Cost page endpoint did not return rows and a total');
      }
      return {
        rows: normalizedRows(answer.rows, 'Cost page endpoint did not return a cost row array'),
        total: answer.total,
      };
    },
    async sessions(
      range: HarnessCostRange,
      projectId: string | null | undefined,
      page: number,
      limit: number
    ): Promise<HarnessCostSessionsPage> {
      const payload = await getJson(
        appendQuery(`${baseUrl}${path}/sessions`, { ...range, projectId: projectId ?? undefined, page, limit })
      );
      const answer = payload as { rows?: unknown; total?: unknown } | null;
      if (
        !answer ||
        typeof answer !== 'object' ||
        !Array.isArray(answer.rows) ||
        typeof answer.total !== 'number' ||
        !Number.isFinite(answer.total)
      ) {
        throw new HarnessCostClientError('Cost sessions endpoint did not return rows and a total');
      }
      return {
        rows: answer.rows
          .map((entry) => sessionLineOf(entry))
          .filter((line): line is HarnessCostSessionLine => line !== undefined),
        total: answer.total,
      };
    },
    async agents(range: HarnessCostRange): Promise<HarnessCostAgentLine[]> {
      const payload = await getJson(appendQuery(`${baseUrl}${path}/agents`, range));
      const answer = payload as { agents?: unknown } | null;
      if (!answer || typeof answer !== 'object' || !Array.isArray(answer.agents)) {
        throw new HarnessCostClientError('Cost agents endpoint did not return an agents array');
      }
      return answer.agents
        .map((entry) => agentLineOf(entry))
        .filter((line): line is HarnessCostAgentLine => line !== undefined);
    },
    async statement(month: string): Promise<HarnessCostStatement> {
      const payload = await getJson(appendQuery(`${baseUrl}${path}/statement`, { month }));
      const answer = payload as { month?: unknown; lines?: unknown; totals?: unknown } | null;
      if (
        !answer ||
        typeof answer !== 'object' ||
        typeof answer.month !== 'string' ||
        !Array.isArray(answer.lines) ||
        !Array.isArray(answer.totals)
      ) {
        throw new HarnessCostClientError('Cost statement endpoint did not return a statement');
      }
      return {
        month: answer.month,
        lines: answer.lines
          .map((entry) => statementLineOf(entry))
          .filter((line): line is HarnessCostStatementLine => line !== undefined),
        totals: answer.totals
          .map((entry) => statementTotalOf(entry))
          .filter((total): total is HarnessCostStatementTotal => total !== undefined),
      };
    },
  };
}
