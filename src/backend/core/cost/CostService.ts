import "reflect-metadata";
import {
  Condition,
  OrderDirection,
  PagingError,
  Repository,
  Service,
  service,
  type MaybeContextualArg,
  type Repo,
} from "@decaf-ts/core";
import { ConflictError, NotFoundError } from "@decaf-ts/db-decorators";
import { withHarnessContext } from "../context";
import { HarnessError } from "../../../shared/errors";
import { EventBus, SESSION_EVENT_CHANNEL } from "../events/EventBus";
import {
  sessionEventTypes,
  type SessionEvent,
} from "../../../shared/session/models";
import { SessionLogService } from "../session/SessionLogService";
import type { ProjectService } from "../project/ProjectService";
import { computeCost, priceKey, priceTierOf } from "../ai/pricing";
import type {
  CostComputation,
  LlmCostRowInput,
  LlmModelProviderDescriptor,
  LlmTokenPrice,
} from "../ai/models";
import { CostRow } from "./CostRow";
import { dayRange, foldDays, foldGroups, type CostDay, type CostGroup } from "./days";

/** Most calls one page of `page` may hold. */
const COST_PAGE_MAX = 600;

/** Calls one page holds when `limit` is absent. */
const COST_PAGE_SIZE = 50;

/** A whole number from a query value, between 1 and `max`. */
function pageNumber(value: unknown, name: string, max: number, absent: number): number {
  if (value === undefined || value === "") return absent;
  const number = Number(value);
  if (Number.isInteger(number) && number >= 1 && number <= max) return number;
  throw new HarnessError(`"${name}" must be a whole number from 1 to ${max}`, "ValidationError", 400);
}

/**
 * @description Event-bus channel and session event type for a recorded cost row
 * @summary Published with the {@link CostRow} as payload whenever the service
 * records a call, and registered with `sessionEventTypes` so the type is valid.
 * @const COST_ROW_EVENT_TYPE
 * @category Cost
 */
export const COST_ROW_EVENT_TYPE = "cost/row";

function snapshotPrice(price: LlmTokenPrice): Record<string, number | string> {
  const snapshot: Record<string, number | string> = {
    inputPerMillion: price.inputPerMillion,
    outputPerMillion: price.outputPerMillion,
    currency: price.currency,
  };
  if (typeof price.cacheReadPerMillion === "number") {
    snapshot.cacheReadPerMillion = price.cacheReadPerMillion;
  }
  if (typeof price.cacheWritePerMillion === "number") {
    snapshot.cacheWritePerMillion = price.cacheWritePerMillion;
  }
  if (typeof price.reasoningPerMillion === "number") {
    snapshot.reasoningPerMillion = price.reasoningPerMillion;
  }
  return snapshot;
}

/**
 * @description Optional collaborators and limits for the cost service
 * @summary `bus` and `sessions` override the injected event bus and session log
 * (useful for isolated tests); `maxRows` caps the retained in-memory rows;
 * `providers` pre-registers provider models and their pricing; `alias` is the
 * persistence adapter that saves the rows, which stay only in memory without it.
 * @interface CostServiceDependencies
 * @category Cost
 */
export interface CostServiceDependencies {
  bus?: EventBus;
  sessions?: SessionLogService;
  maxRows?: number;
  providers?: LlmModelProviderDescriptor[];
  alias?: string;
}

/**
 * @description Aggregate totals over a set of {@link CostRow} records
 * @summary Sums cost and token counts and counts the model calls; `currency`
 * is the label reported for the aggregate.
 * @interface CostTotals
 * @category Cost
 */
export interface CostTotals {
  totalCost: number;
  currency: string;
  inputTokens: number;
  outputTokens: number;
  calls: number;
}

/**
 * @description Cost of one model call priced without recording a row
 * @summary `priceKnown` is false when the provider/model has no usable price;
 * `totalCost` and `currency` are absent then.
 * @interface CostQuote
 * @category Cost
 */
export interface CostQuote {
  priceKnown: boolean;
  totalCost?: number;
  currency?: string;
}

/**
 * @description Tracks model-call cost rows and their aggregate totals
 * @summary Registers provider pricing, prices each call through
 * {@link computeCost}, and keeps a bounded in-memory list of {@link CostRow}
 * records. It observes `assistant/message` session events and records a row for
 * every message that carries usage; observation failures are captured rather
 * than propagated so cost tracking never breaks a run. Each row is also saved,
 * for {@link CostService.saved}, {@link CostService.groups}, {@link CostService.page}
 * and {@link CostService.days}; `rows` and `totals` answer only what is in
 * memory, while {@link CostService.all} combines the stored rows with the ones
 * of this process, once each.
 * @class CostService
 * @extends Service
 * @category Cost
 */
@service("harness-cost")
export class CostService extends Service {
  @service("harness-event-bus")
  protected injectedBus!: EventBus;

  @service("harness-sessions")
  protected injectedSessions!: SessionLogService;

  private busRef?: EventBus;
  private sessionsRef?: SessionLogService;
  private readonly records: CostRow[] = [];
  /** Every row of the process and of the store, by id, once read by `all`. */
  private allRows?: Map<string, CostRow>;
  /** The one reading of the store a first `all` call started, shared by its callers. */
  private allLoading?: Promise<void>;
  /** Whether the store was already read into `allRows`. */
  private allRead = false;
  private readonly prices = new Map<string, LlmTokenPrice>();
  private readonly modelProvider = new Map<string, string>();
  /** Prices a person typed and prices of a public catalog, by {@link priceKey}; see `setModelPrices`. */
  private readonly typedPrices = new Map<string, LlmTokenPrice>();
  private readonly catalogPrices = new Map<string, LlmTokenPrice>();
  private readonly errors: Array<{ at: number; message: string }> = [];
  private maxRows = 10_000;
  private collectingEnabled = false;
  private repository?: Repo<CostRow>;
  private readonly saving = new Set<Promise<void>>();
  private disposer?: () => void;
  private typeDisposer?: () => void;

  constructor() {
    super();
  }

  /**
   * @description Whether cost collection is initialized (the AI bundle registered it)
   * @return {boolean} true after {@link initialize} and until {@link dispose}.
   */
  get collecting(): boolean {
    return this.collectingEnabled;
  }

  private get bus(): EventBus {
    return this.busRef ?? this.injectedBus;
  }

  private get sessionLog(): SessionLogService {
    return this.sessionsRef ?? this.injectedSessions;
  }

  /**
   * @description Wire collaborators and pricing, then subscribe to session events
   * @summary Disposes any previous subscription first, records the optional
   * collaborators and `maxRows`, registers provider pricing, registers
   * {@link COST_ROW_EVENT_TYPE}, and subscribes to `session/event` to ingest
   * `assistant/message` usage.
   * @param {CostServiceDependencies} [deps] - optional collaborators, row cap,
   * providers and persistence alias.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {function(): Promise<void>} a disposer that unsubscribes at once and
   * resolves when the rows being saved are written.
   */
  initialize(
    deps: CostServiceDependencies = {},
    ...args: MaybeContextualArg<any>
  ): () => Promise<void> {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    void this.dispose();
    if (deps.alias) {
      this.repository = Repository.forModel<CostRow, Repo<CostRow>>(CostRow, deps.alias);
    }
    if (deps.bus) this.busRef = deps.bus;
    if (deps.sessions) this.sessionsRef = deps.sessions;
    if (typeof deps.maxRows === "number" && deps.maxRows > 0) {
      this.maxRows = deps.maxRows;
    }
    if (deps.providers) {
      for (const provider of deps.providers) this.registerProvider(provider);
    }
    this.typeDisposer = sessionEventTypes.register({
      type: COST_ROW_EVENT_TYPE,
      description: "A model-call cost row was recorded",
    });
    this.disposer = this.bus.register(
      SESSION_EVENT_CHANNEL,
      "emit",
      (event: SessionEvent) => this.ingest(event),
      ...args
    );
    this.collectingEnabled = true;
    log.info("Cost service subscribed to session/event");
    return () => this.dispose();
  }

  /**
   * @description Register a provider's models and any pricing they declare
   * @summary Maps each model back to its provider (used when an event omits the
   * provider) and registers pricing for every model that declares it.
   * @param {LlmModelProviderDescriptor} provider - the provider descriptor to register.
   * @return {void}
   * @throws {HarnessError} when `provider` lacks an `id` or a `models` array.
   */
  registerProvider(provider: LlmModelProviderDescriptor): void {
    if (!provider?.id || !Array.isArray(provider.models)) {
      throw new HarnessError(
        "A cost provider requires an id and a models array"
      );
    }
    for (const entry of provider.models) {
      this.modelProvider.set(entry.model, provider.id);
      if (entry.pricing) {
        this.registerPrice(provider.id, entry.model, entry.pricing);
      }
    }
  }

  /**
   * @description Store the rate card used to price a provider/model
   * @summary Overwrites any previously registered price for the same key.
   * @param {string} provider - the provider identifier.
   * @param {string} model - the model identifier within `provider`.
   * @param {LlmTokenPrice} price - the rates to store (copied by value).
   * @return {void}
   * @throws {HarnessError} when `provider` or `model` is empty.
   */
  registerPrice(provider: string, model: string, price: LlmTokenPrice): void {
    if (!provider || !model) {
      throw new HarnessError("A cost price requires a provider and a model");
    }
    this.prices.set(priceKey(provider, model), { ...price });
  }

  /**
   * @description Replace every price one source holds for a provider
   * @summary A `typed` price wins over the registered (built-in) one, which wins over a `catalog`
   * one. Replacing the whole set is how a cleared price falls back. These layers hold standard
   * rates only: a fast or priority call never takes them.
   * @param {"typed" | "catalog"} source - whose prices these are.
   * @param {string} provider - the provider identifier.
   * @param {Record<string, LlmTokenPrice>} [prices] - price by model; none removes the set.
   * @return {void}
   * @throws {HarnessError} when `provider` is empty.
   */
  setModelPrices(
    source: "typed" | "catalog",
    provider: string,
    prices: Record<string, LlmTokenPrice> = {}
  ): void {
    if (!provider) throw new HarnessError("A cost price requires a provider");
    const layer = source === "typed" ? this.typedPrices : this.catalogPrices;
    const prefix = priceKey(provider, "");
    for (const key of [...layer.keys()]) {
      if (key.startsWith(prefix)) layer.delete(key);
    }
    for (const [model, price] of Object.entries(prices)) {
      layer.set(priceKey(provider, model), { ...price });
    }
  }

  /**
   * @description The price registered with `registerPrice` or `registerProvider`, without the
   * typed and catalog layers
   * @param {string} provider - the provider identifier.
   * @param {string} model - the model identifier within `provider`.
   * @return {LlmTokenPrice | undefined} the registered price, if any.
   */
  registeredPrice(provider: string, model: string): LlmTokenPrice | undefined {
    return this.prices.get(priceKey(provider, model));
  }

  /** The one price arithmetic and tier rule of {@link record} and {@link quote}. */
  private priced(input: Pick<LlmCostRowInput, "provider" | "model" | "usage" | "pricing">): {
    computed: CostComputation;
    priceKnown: boolean;
    price?: LlmTokenPrice;
  } {
    const tier = priceTierOf(input.usage.serviceTier);
    const price =
      input.pricing ?? this.priceFor(input.provider, input.model, tier);
    const computed = price
      ? computeCost(input.usage, price)
      : {
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: 0,
          currency: "USD",
        };
    const priceKnown =
      Boolean(price) &&
      !(
        tier === "fast" &&
        (input.usage.cacheReadTokens ?? 0) > 0 &&
        typeof price?.cacheReadPerMillion !== "number"
      );
    return { computed, priceKnown, ...(price ? { price } : {}) };
  }

  /**
   * @description Price one model call without recording a row
   * @summary The same rate lookup (typed, built-in, catalog), tier rule and
   * arithmetic as {@link record}. A call with no known price answers
   * `priceKnown: false` and no amount, never a zero cost.
   * @param {Pick<LlmCostRowInput, "provider" | "model" | "usage" | "pricing">} input - the call's provider, model, usage and optional explicit pricing.
   * @return {CostQuote} whether the price is known, and the total and currency when it is.
   * @throws {HarnessError} when `input` lacks a provider, model, or usage.
   */
  quote(
    input: Pick<LlmCostRowInput, "provider" | "model" | "usage" | "pricing">
  ): CostQuote {
    if (!input?.provider || !input?.model) {
      throw new HarnessError("A cost quote requires a provider and a model");
    }
    if (!input.usage || typeof input.usage !== "object") {
      throw new HarnessError("A cost quote requires usage data");
    }
    const { computed, priceKnown } = this.priced(input);
    return priceKnown
      ? {
          priceKnown: true,
          totalCost: computed.totalCost,
          currency: computed.currency,
        }
      : { priceKnown: false };
  }

  /**
   * @description Look up the registered rate card for a provider/model
   * @param {string} provider - the provider identifier.
   * @param {string} model - the model identifier within `provider`.
   * @param {string} [tier] - normalized price tier (for example `fast`); absent for standard pricing.
   * @return {LlmTokenPrice | undefined} the registered price, if any.
   */
  priceFor(
    provider: string,
    model: string,
    tier?: string
  ): LlmTokenPrice | undefined {
    const key = priceKey(provider, model, tier);
    return this.typedPrices.get(key) ?? this.prices.get(key) ?? this.catalogPrices.get(key);
  }

  /**
   * @description Price and store one model call as a cost row
   * @summary Uses `input.pricing` when supplied, otherwise the registered price
   * for the provider/model and the served service tier (`#fast` for fast or
   * priority). A fast or priority tier with no registered fast row has no price:
   * costs stay zero and `priceKnown` is `false`, never the standard rate. A fast
   * row without a `cacheReadPerMillion` rate and a call that reports cached
   * tokens also sets `priceKnown` to `false` while keeping the known input and
   * output cost. Every other served tier uses the model's base price. The row is appended (evicting the oldest rows past `maxRows`) and
   * saved, and a {@link COST_ROW_EVENT_TYPE} event is dispatched, both without
   * waiting; their failures are captured, not thrown.
   * @param {LlmCostRowInput} input - the call's provider, model, usage, and
   * optional identity/pricing fields.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {CostRow} the recorded row.
   * @throws {HarnessError} when `input` lacks a provider, model, or usage.
   */
  record(input: LlmCostRowInput, ...args: MaybeContextualArg<any>): CostRow {
    if (!input?.provider || !input?.model) {
      throw new HarnessError("A cost row requires a provider and a model");
    }
    if (!input.usage || typeof input.usage !== "object") {
      throw new HarnessError("A cost row requires usage data");
    }
    const { computed, priceKnown, price } = this.priced(input);
    const row = new CostRow({
      id: input.id ?? this.generateId(),
      projectId: input.projectId,
      taskId: input.taskId,
      agentId: input.agentId,
      runId: input.runId,
      sessionId: input.sessionId,
      stepId: input.stepId,
      blockId: input.blockId,
      ...(typeof input.attempt === "number" && input.attempt > 1 ? { attempt: input.attempt } : {}),
      provider: input.provider,
      model: input.model,
      inputTokens: input.usage.inputTokens ?? 0,
      outputTokens: input.usage.outputTokens ?? 0,
      totalTokens: input.usage.totalTokens,
      cacheReadTokens: input.usage.cacheReadTokens,
      cacheWriteTokens: input.usage.cacheWriteTokens,
      reasoningTokens: input.usage.reasoningTokens,
      ...(input.usage.serviceTier ? { serviceTier: input.usage.serviceTier } : {}),
      inputCost: computed.inputCost,
      outputCost: computed.outputCost,
      cacheReadCost: computed.cacheReadCost,
      cacheWriteCost: computed.cacheWriteCost,
      reasoningCost: computed.reasoningCost,
      totalCost: computed.totalCost,
      currency: computed.currency,
      priceKnown,
      priceSnapshot: price ? snapshotPrice(price) : undefined,
      createdAt: input.createdAt ?? Date.now(),
    });
    this.push(row);
    this.save(row);
    void this.bus
      .dispatch(COST_ROW_EVENT_TYPE, row, ...args)
      .catch((error) => this.captureError(error));
    return row;
  }

  /**
   * @description Read the retained cost rows
   * @param {string} [sessionId] - when set, only rows recorded for this session.
   * @return {CostRow[]} a fresh array of the matching rows.
   */
  rows(sessionId?: string): CostRow[] {
    return sessionId
      ? this.records.filter((row) => row.sessionId === sessionId)
      : [...this.records];
  }

  /**
   * @description Read every stored row and every row recorded by this process, once each
   * @summary The first call makes a map of rows by id from the calls in memory and fills it
   * with `saved("1970-01-01", "9999-12-31")`; a row recorded while the store is read is added
   * to the same map, so nothing is lost and no row is read twice. Two first calls at the same
   * time share one reading. With no persistence, answers the rows of the process. `clear` and
   * `dispose` forget it.
   * @param {...MaybeContextualArg<any>} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<readonly CostRow[]>} every row, once each.
   */
  async all(...args: MaybeContextualArg<any>): Promise<readonly CostRow[]> {
    await this.logCtx(args, "all", true);
    if (!this.repository) return [...this.records];
    if (!this.allRows) {
      const map = new Map<string, CostRow>();
      for (const row of this.records) map.set(row.id, row);
      this.allRows = map;
    }
    if (!this.allRead) {
      if (!this.allLoading) {
        const map = this.allRows;
        this.allLoading = (async () => {
          const stored = await this.saved(
            "1970-01-01",
            "9999-12-31",
            undefined,
            ...args
          );
          for (const row of stored) {
            if (!map.has(row.id)) map.set(row.id, row);
          }
          this.allRead = true;
        })();
      }
      try {
        await this.allLoading;
      } catch (error: unknown) {
        this.allLoading = undefined;
        throw error;
      }
    }
    return [...this.allRows.values()];
  }

  /**
   * @description Read the saved calls of a range of local days
   * @summary Includes the calls of earlier runs of the server. Answers nothing
   * while cost tracking is off or has no persistence.
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {string} [sessionId] - when set, only the calls of this session.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<CostRow[]>} the saved calls, the oldest first.
   * @throws {HarnessError} (400) when a day is not real or `from` is after `to`.
   */
  async saved(
    from: unknown,
    to: unknown,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CostRow[]> {
    const range = dayRange(from, to);
    if (!range) {
      throw new HarnessError(
        "`from` and `to` must be real days as YYYY-MM-DD, and `from` cannot be after `to`",
        "ValidationError",
        400
      );
    }
    const repository = this.repository;
    if (!repository) return [];
    const { ctxArgs } = await this.logCtx(args, "saved", true);
    await this.flush();
    const createdAt = () => Condition.attr<CostRow>("createdAt");
    const rows = (await repository
      .select()
      .where(createdAt().gte(range.start).and(createdAt().lt(range.end)))
      .execute(...ctxArgs)) as CostRow[];
    // One order, so that a sum of the same rows is always the same number.
    return rows
      .filter((row) => !sessionId || row.sessionId === sessionId)
      .sort((left, right) => left.createdAt - right.createdAt || (left.id < right.id ? -1 : 1));
  }

  /**
   * @description Add the saved calls of a range of local days that are equal where the screens group them
   * @summary Calls equal in day, project, task, agent, provider, model, currency and known price are
   * added up into one {@link CostGroup}. Answers nothing while cost tracking is off or has no persistence.
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<CostGroup[]>} the groups, each in the shape of one call with `calls`.
   * @throws {HarnessError} (400) when a day is not real or `from` is after `to`.
   */
  async groups(
    from: unknown,
    to: unknown,
    ...args: MaybeContextualArg<any>
  ): Promise<CostGroup[]> {
    return foldGroups(await this.saved(from, to, undefined, ...args));
  }

  /**
   * @description Read one page of the saved calls of a range of local days, the most recent first
   * @summary The order is `createdAt` descending, then `id` ascending, so a page never repeats or
   * skips a call, also two calls of the same moment. Answers no rows and a total of zero while cost
   * tracking is off or has no persistence.
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {unknown} [page] - page number from 1; 1 when absent.
   * @param {unknown} [limit] - calls per page from 1 to 600; 50 when absent.
   * @param {string} [sessionId] - when set, only the calls of this session.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<{ rows: CostRow[], total: number }>} this page's calls and how many the range has.
   * A page after the last one has no rows and the same total.
   * @throws {HarnessError} (400) when a day is not real, `from` is after `to`, or `page` or `limit` is not a whole number in range.
   */
  async page(
    from: unknown,
    to: unknown,
    page?: unknown,
    limit?: unknown,
    sessionId?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<{ rows: CostRow[]; total: number }> {
    const range = dayRange(from, to);
    if (!range) {
      throw new HarnessError(
        "`from` and `to` must be real days as YYYY-MM-DD, and `from` cannot be after `to`",
        "ValidationError",
        400
      );
    }
    const number = pageNumber(page, "page", Number.MAX_SAFE_INTEGER, 1);
    const size = pageNumber(limit, "limit", COST_PAGE_MAX, COST_PAGE_SIZE);
    const repository = this.repository;
    if (!repository) return { rows: [], total: 0 };
    const { log, ctxArgs } = await this.logCtx(args, "page", true);
    await this.flush();
    const createdAt = () => Condition.attr<CostRow>("createdAt");
    const inRange = createdAt().gte(range.start).and(createdAt().lt(range.end));
    const where = sessionId
      ? inRange.and(Condition.attr<CostRow>("sessionId").eq(sessionId))
      : inRange;
    const pager = await repository
      .select()
      .where(where)
      .orderBy("createdAt", OrderDirection.DSC)
      // Two calls of the same moment keep one order, or a page could repeat a row.
      .thenBy("id", OrderDirection.ASC)
      .paginate(size, ...ctxArgs);
    let rows: CostRow[] = [];
    try {
      rows = (await pager.page(number, ...ctxArgs)) as CostRow[];
    } catch (error: unknown) {
      if (!(error instanceof PagingError)) throw error;
    }
    log.debug(`Read ${rows.length} of ${pager.count} cost row(s)`);
    return { rows, total: pager.count ?? 0 };
  }

  /**
   * @description Add the saved calls of each local day
   * @param {unknown} from - first day, `YYYY-MM-DD`.
   * @param {unknown} to - last day, included, `YYYY-MM-DD`.
   * @param {string} [provider] - when set, only the calls of this provider.
   * @param {...MaybeContextualArg} [args] - trailing contextual arguments for `logCtx`.
   * @return {Promise<CostDay[]>} the days that have calls, the oldest first.
   * @throws {HarnessError} (400) when a day is not real or `from` is after `to`.
   */
  async days(
    from: unknown,
    to: unknown,
    provider?: string,
    ...args: MaybeContextualArg<any>
  ): Promise<CostDay[]> {
    const rows = await this.saved(from, to, undefined, ...args);
    return foldDays(provider ? rows.filter((row) => row.provider === provider) : rows);
  }

  /**
   * @description Aggregate cost and token totals over the retained rows
   * @param {string} [sessionId] - when set, only aggregate this session's rows.
   * @return {CostTotals} the summed cost, tokens, call count, and currency.
   */
  totals(sessionId?: string): CostTotals {
    return this.rows(sessionId).reduce<CostTotals>(
      (acc, row) => {
        acc.totalCost += row.totalCost;
        acc.inputTokens += row.inputTokens;
        acc.outputTokens += row.outputTokens;
        acc.calls += 1;
        return acc;
      },
      {
        totalCost: 0,
        currency: "USD",
        inputTokens: 0,
        outputTokens: 0,
        calls: 0,
      }
    );
  }

  /**
   * @description Read the failures captured while ingesting events and saving rows
   * @summary Cost tracking is best-effort; failures that occurred while reading,
   * recording or saving a call are returned here rather than thrown.
   * @return {Array<{at: number, message: string}>} the captured failures.
   */
  errorsSeen(): Array<{ at: number; message: string }> {
    return [...this.errors];
  }

  /**
   * @description Drop all retained cost rows, captured failures and the combined reading of `all`
   * @summary Registered prices, provider mappings and saved rows are preserved.
   * @return {void}
   */
  clear(): void {
    this.records.length = 0;
    this.errors.length = 0;
    this.allRows = undefined;
    this.allLoading = undefined;
    this.allRead = false;
  }

  /**
   * @description Fold one `assistant/message` session event into a cost row
   * @summary A call with no `payload.projectId` takes the project of its
   * conversation: the conversation is read and `ProjectService.projectOf` is
   * asked for `projectId` or `workspaceId`. Any failure of that reading, the
   * absence of the service included, is captured and the call is stored with
   * no project. The question comes after the repeated-event test, so an event
   * already stored asks nothing.
   * @param {SessionEvent} event - the session event received from the bus.
   * @return {Promise<void>} resolves when the row is recorded; never rejects.
   * @private
   */
  private async ingest(event: SessionEvent): Promise<void> {
    // Observer contract: cost must never break a run, so ingest swallows and
    // records its own failures instead of propagating through the event bus.
    try {
      if (!event || event.type !== "assistant/message") return;
      const payload = event.payload ?? {};
      const usage = payload.usage;
      if (!usage || typeof usage !== "object") return;
      const message = payload.message ?? {};
      const model =
        (typeof message.model === "string" && message.model) ||
        (typeof payload.model === "string" && payload.model) ||
        undefined;
      if (!model) return;
      // The same event can arrive twice; it is one call, also after its row left the memory window.
      if (event.id && this.records.some((row) => row.id === event.id)) return;
      if (event.id && (await this.savedContains(event.id))) return;
      let projectId =
        typeof payload.projectId === "string" ? payload.projectId : undefined;
      if (!projectId) {
        try {
          const session = await this.sessionLog.getSession(event.sessionId);
          projectId = await Service.get<ProjectService>(
            "harness-projects"
          ).projectOf({
            projectId: session.projectId,
            workspaceId: session.workspaceId,
          });
        } catch (error) {
          this.captureError(error);
        }
      }
      const provider =
        (typeof payload.provider === "string" && payload.provider) ||
        this.modelProvider.get(model) ||
        "unknown";
      const input: LlmCostRowInput = {
        id: event.id,
        createdAt: event.ts,
        provider,
        model,
        usage,
        sessionId: event.sessionId,
        stepId:
          typeof payload.stepId === "string" ? payload.stepId : undefined,
        agentId:
          typeof payload.agentId === "string" ? payload.agentId : undefined,
        runId: typeof payload.runId === "string" ? payload.runId : undefined,
        projectId,
        taskId:
          typeof payload.taskId === "string" ? payload.taskId : undefined,
        blockId:
          typeof payload.blockId === "string" ? payload.blockId : undefined,
        attempt:
          typeof payload.attempt === "number" ? payload.attempt : undefined,
      };
      this.record(input);
    } catch (error) {
      this.captureError(error);
    }
  }

  private async savedContains(id: string): Promise<boolean> {
    const repository = this.repository;
    if (!repository) return false;
    try {
      await repository.read(id);
      return true;
    } catch (error) {
      if (error instanceof NotFoundError) return false;
      this.captureError(error);
      return false;
    }
  }

  private push(row: CostRow): void {
    this.records.push(row);
    if (this.allRows) this.allRows.set(row.id, row);
    if (this.records.length > this.maxRows) {
      this.records.splice(0, this.records.length - this.maxRows);
    }
  }

  private save(row: CostRow): void {
    const repository = this.repository;
    if (!repository) return;
    const saving = (async () => {
      try {
        await repository.create(row);
      } catch (error) {
        // An event of an earlier run that arrives again is already saved.
        if (!(error instanceof ConflictError)) this.captureError(error);
      }
    })().finally(() => this.saving.delete(saving));
    this.saving.add(saving);
  }

  private async flush(): Promise<void> {
    while (this.saving.size) await Promise.all(this.saving);
  }

  private captureError(error: unknown): void {
    this.errors.push({
      at: Date.now(),
      message: error instanceof Error ? error.message : String(error),
    });
  }

  private generateId(): string {
    const cryptoImpl = globalThis.crypto as Crypto | undefined;
    if (cryptoImpl?.randomUUID) return cryptoImpl.randomUUID();
    return `cost_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  /**
   * @description Unsubscribe from session events and unregister the event type
   * @summary Idempotent; safe to call before re-initialization or on shutdown.
   * The unsubscription happens before it returns.
   * @return {Promise<void>} resolves when the rows being saved are written.
   */
  dispose(): Promise<void> {
    this.collectingEnabled = false;
    this.repository = undefined;
    this.allRows = undefined;
    this.allLoading = undefined;
    this.allRead = false;
    if (this.disposer) {
      this.disposer();
      this.disposer = undefined;
    }
    if (this.typeDisposer) {
      this.typeDisposer();
      this.typeDisposer = undefined;
    }
    return this.flush();
  }
}
