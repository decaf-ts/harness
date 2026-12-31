/**
 * @module harness-providers/backend/services/price-catalog
 * @description Model prices of the public models.dev catalog (MIT), for the providers whose
 * registered address it knows.
 * @summary A provider is matched by its address alone, never by its id or by a model id: the user
 * chooses the id, and one model id has a price at each host that serves it. The catalog is kept in
 * memory only: with none, a price is unknown.
 */
import { isIP } from "node:net";
import { egressFetch, type EgressPolicy } from "@decaf-ts/integrations/web";
import { Logging } from "@decaf-ts/logging";
import { boundedText } from "./connection-test";

/** Where the catalog is read from. */
export const PRICE_CATALOG_URL = "https://models.dev/api.json";
/** `false`, `0` or `off` stops the download, for a server with no way out. */
export const PRICE_CATALOG_ENV = "HARNESS__PROVIDERS__PRICE_CATALOG";
/** Largest catalog that is read: 32 MiB (it was 7.5 MB in December 2026). */
export const PRICE_CATALOG_MAX_BYTES = 33_554_432;

const TIMEOUT_MS = 60_000;
const REFRESH_MS = 24 * 3_600_000;
const RETRY_MS = 3_600_000;

/** A rate card in the shape of the `LlmTokenPrice` of the core. */
export interface ModelPrice {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion: number;
  cacheWritePerMillion: number;
  currency: string;
}

/** The part of the cost service of the host that takes these prices. */
export interface CostPrices {
  setModelPrices(
    source: "typed" | "catalog",
    provider: string,
    prices?: Record<string, ModelPrice>
  ): void;
}

/**
 * Official addresses of the catalog providers that name none (`api`), from the default `baseURL`
 * of their AI SDK package. Azure, Bedrock and Vertex have one per account and stay unknown.
 */
const OFFICIAL_ADDRESSES: Readonly<Record<string, readonly string[]>> = {
  openai: ["https://api.openai.com/v1"],
  anthropic: ["https://api.anthropic.com"],
  google: [
    "https://generativelanguage.googleapis.com/v1beta",
    "https://generativelanguage.googleapis.com/v1beta/openai",
  ],
  groq: ["https://api.groq.com/openai/v1"],
  mistral: ["https://api.mistral.ai/v1"],
  xai: ["https://api.x.ai/v1"],
  togetherai: ["https://api.together.xyz/v1"],
  cerebras: ["https://api.cerebras.ai/v1"],
  deepinfra: ["https://api.deepinfra.com/v1/openai"],
  perplexity: ["https://api.perplexity.ai"],
};

/**
 * @description The rate card of a model: cache rates that are not named are the input rate
 * @summary A missing cache rate would price cached tokens at 0 while the price reads as known.
 * @param {number} input - price of 1M input tokens.
 * @param {number} output - price of 1M output tokens.
 * @param {string} currency - ISO 4217 code.
 * @param {number} [cacheRead] - price of 1M tokens read from the cache.
 * @param {number} [cacheWrite] - price of 1M tokens written to the cache.
 * @return {ModelPrice} the rate card.
 */
export function modelPrice(
  input: number,
  output: number,
  currency: string,
  cacheRead: number = input,
  cacheWrite: number = input
): ModelPrice {
  return {
    inputPerMillion: input,
    outputPerMillion: output,
    cacheReadPerMillion: cacheRead,
    cacheWritePerMillion: cacheWrite,
    currency,
  };
}

/** The typed prices of the model records of a provider, by model. */
export function typedPrices(
  models: ReadonlyArray<{
    id: string;
    inputPerMillion?: number;
    outputPerMillion?: number;
    currency?: string;
  }>
): Record<string, ModelPrice> {
  return Object.fromEntries(
    models.flatMap(({ id, inputPerMillion, outputPerMillion, currency }) =>
      typeof inputPerMillion === "number" && typeof outputPerMillion === "number"
        ? [[id, modelPrice(inputPerMillion, outputPerMillion, currency || "USD")]]
        : []
    )
  );
}

/**
 * Host and path of an `https` address, without a trailing `/v1` or `/v1beta`; nothing for an
 * address the catalog cannot be about: another scheme, this computer, an IP or a template.
 */
function addressKey(value: unknown): string | undefined {
  if (typeof value !== "string" || value.includes("${") || !URL.canParse(value)) return undefined;
  const { protocol, hostname, host, pathname } = new URL(value);
  if (protocol !== "https:" || hostname === "localhost" || isIP(hostname.replace(/^\[|\]$/g, ""))) {
    return undefined;
  }
  return `${host}${pathname.replace(/\/+$/, "").replace(/\/v1(beta)?$/, "")}`;
}

const isRate = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0;

/** The price of a catalog row, or `null` when it has none that can be used. */
function rowPrice(cost: any): ModelPrice | null {
  const { input, output, cache_read: read, cache_write: write } = cost ?? {};
  // Input and output both 0 is how the catalog writes a plan or an unknown price.
  if (!isRate(input) || !isRate(output) || (!input && !output)) return null;
  return modelPrice(input, output, "USD", isRate(read) ? read : input, isRate(write) ? write : input);
}

/** The models of one catalog provider. */
type Offer = ReadonlyMap<string, ModelPrice | null>;

/** The catalog by address, with only what is priced from. */
function indexOf(catalog: unknown): Map<string, Offer[]> {
  const index = new Map<string, Offer[]>();
  for (const [id, entry] of Object.entries((catalog ?? {}) as Record<string, any>)) {
    const offer = new Map(
      Object.entries((entry?.models ?? {}) as Record<string, any>).map(
        ([model, row]) => [model, rowPrice(row?.cost)] as const
      )
    );
    const addresses = typeof entry?.api === "string" ? [entry.api] : (OFFICIAL_ADDRESSES[id] ?? []);
    for (const key of new Set(addresses.map(addressKey))) {
      if (key) index.set(key, [...(index.get(key) ?? []), offer]);
    }
  }
  return index;
}

/** Collaborators of {@link PriceCatalog}, replaced only by tests. */
export interface PriceCatalogOptions {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  resolveHost?: EgressPolicy["resolveHost"];
}

/**
 * @description The downloaded catalog of the public prices
 * @summary Nothing is asked until a provider with an address the catalog could know is wanted.
 * The download runs in the background, again every 24 hours; a failed one keeps the last good copy
 * and is tried again after 1 hour.
 * @class PriceCatalog
 * @category Providers
 */
export class PriceCatalog {
  private index = new Map<string, Offer[]>();
  private changed: () => void = () => undefined;
  private timer?: ReturnType<typeof setTimeout>;
  private running?: AbortController;
  private started = false;

  constructor(private readonly options: PriceCatalogOptions = {}) {}

  /** Who is told that a new copy arrived. */
  onChange(listener: () => void): void {
    this.changed = listener;
  }

  /** Starts the downloads, once, for an address the catalog could know. */
  want(address: string): void {
    const off = (this.options.env ?? process.env)[PRICE_CATALOG_ENV]?.trim().toLowerCase();
    if (this.started || ["false", "0", "off"].includes(off ?? "") || !addressKey(address)) return;
    this.started = true;
    void this.refresh();
  }

  /**
   * @description Downloads the catalog now and sets the next download
   * @return {Promise<void>} never rejects: a failure keeps the last good copy.
   */
  async refresh(): Promise<void> {
    const running = (this.running = new AbortController());
    let next = REFRESH_MS;
    try {
      const { fetchImpl, resolveHost } = this.options;
      const { response } = await egressFetch(
        PRICE_CATALOG_URL,
        {
          headers: { accept: "application/json" },
          signal: AbortSignal.any([running.signal, AbortSignal.timeout(TIMEOUT_MS)]),
        },
        { maxRedirects: 3, ...(fetchImpl ? { fetchImpl } : {}), ...(resolveHost ? { resolveHost } : {}) }
      );
      const text = response.ok ? await boundedText(response, PRICE_CATALOG_MAX_BYTES) : undefined;
      const index = text === undefined ? undefined : indexOf(JSON.parse(text));
      if (!index?.size) throw new Error(`status ${response.status}, no usable catalog`);
      if (running.signal.aborted) return;
      this.index = index;
      this.changed();
    } catch (error: unknown) {
      if (running.signal.aborted) return;
      next = RETRY_MS;
      Logging.for("harness-providers").info(
        `The model price catalog was not read: ${error instanceof Error ? error.message : String(error)}`
      );
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.refresh(), next);
    this.timer.unref?.();
  }

  /**
   * @description The catalog prices of the models of a provider
   * @summary When several catalog providers share the address, a model is priced only if every
   * one that lists it gives the same rates.
   * @param {string} address - the registered address of the provider.
   * @param {readonly string[]} models - its model ids, matched exactly.
   * @return {Record<string, ModelPrice>} the known prices, by model.
   */
  pricesFor(address: string, models: readonly string[]): Record<string, ModelPrice> {
    const offers = this.index.get(addressKey(address) ?? "") ?? [];
    return Object.fromEntries(
      models.flatMap((model) => {
        const listed = offers.filter((offer) => offer.has(model)).map((offer) => offer.get(model));
        const [first] = listed;
        const same = listed.every((price) => JSON.stringify(price) === JSON.stringify(first));
        return first && same ? [[model, first]] : [];
      })
    );
  }

  /** Ends the downloads; the copy stays. */
  stop(): void {
    this.running?.abort();
    clearTimeout(this.timer);
    this.started = false;
  }
}
