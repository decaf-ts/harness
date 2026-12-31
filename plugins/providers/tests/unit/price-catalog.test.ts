import { afterEach, describe, expect, it, vi } from "vitest";
import {
  PRICE_CATALOG_MAX_BYTES,
  PRICE_CATALOG_URL,
  PriceCatalog,
  modelPrice,
} from "../../src/backend/services/price-catalog";

const row = (cost?: Record<string, unknown>) => (cost ? { cost } : {});
const CATALOG = {
  openai: { models: { "gpt-x": row({ input: 1, output: 4, cache_read: 0.1, reasoning: 9 }) } },
  router: {
    api: "https://router.ai/api/v1",
    models: {
      "vendor/m": row({ input: 2, output: 6, cache_write: 3 }),
      free: row({ input: 0, output: 0 }),
      broken: row({ input: -1, output: 2 }),
      str: row({ input: "1", output: 2 }),
      bare: row(),
    },
  },
  "plan-a": { api: "https://twin.ai/v1", models: { same: row({ input: 1, output: 1 }), other: row({ input: 1, output: 1 }), diff: row({ input: 1, output: 2 }), solo: row({ input: 5, output: 5 }) } },
  "plan-b": { api: "https://twin.ai/v1", models: { same: row({ input: 1, output: 1 }), other: row({ input: 0, output: 0 }), diff: row({ input: 1, output: 3 }) } },
  local: { api: "http://localhost:1234/v1", models: { m: row({ input: 1, output: 1 }) } },
};

const PUBLIC = async () => [{ address: "104.16.0.1", family: 4 }];

function catalogOf(answer: () => Response, env: NodeJS.ProcessEnv = {}) {
  const fetchImpl = vi.fn(async () => answer());
  const changed = vi.fn();
  const catalog = new PriceCatalog({ env, fetchImpl: fetchImpl as unknown as typeof fetch, resolveHost: PUBLIC });
  catalog.onChange(changed);
  return { catalog, fetchImpl, changed };
}

const ok = () => new Response(JSON.stringify(CATALOG));

describe("PriceCatalog", () => {
  const open: PriceCatalog[] = [];
  const loaded = async (answer = ok) => {
    const made = catalogOf(answer);
    open.push(made.catalog);
    await made.catalog.refresh();
    return made;
  };

  afterEach(() => open.splice(0).forEach((catalog) => catalog.stop()));

  it("matches a provider by its address, not by any id", async () => {
    const { catalog, fetchImpl, changed } = await loaded();
    expect(String(fetchImpl.mock.calls[0][0])).toBe(PRICE_CATALOG_URL);
    expect(changed).toHaveBeenCalledOnce();
    expect(catalog.pricesFor("https://router.ai/api", ["vendor/m", "gpt-x"])).toEqual({
      "vendor/m": modelPrice(2, 6, "USD", 2, 3),
    });
    // An official host of a provider that names no address, with and without its version path.
    for (const address of ["https://api.openai.com/v1", "https://api.openai.com/"]) {
      expect(catalog.pricesFor(address, ["gpt-x"])).toEqual({ "gpt-x": modelPrice(1, 4, "USD", 0.1, 1) });
    }
    for (const address of ["http://api.openai.com/v1", "https://proxy.test/v1", "https://router.ai/other/v1", "http://localhost:1234/v1", ""]) {
      expect(catalog.pricesFor(address, ["gpt-x", "vendor/m", "m"])).toEqual({});
    }
  });

  it("maps no reasoning rate, and prices an unnamed cache rate as input", async () => {
    const { catalog } = await loaded();
    const price = catalog.pricesFor("https://api.openai.com/v1", ["gpt-x"])["gpt-x"];
    expect(price).not.toHaveProperty("reasoningPerMillion");
    expect(price.cacheWritePerMillion).toBe(1);
  });

  it("leaves unknown an all-zero row, a bad rate, no cost, and a disagreement at one address", async () => {
    const { catalog } = await loaded();
    expect(catalog.pricesFor("https://router.ai/api/v1", ["free", "broken", "str", "bare", "toString"])).toEqual({});
    expect(Object.keys(catalog.pricesFor("https://twin.ai/v1", ["same", "other", "diff", "solo"]))).toEqual(["same", "solo"]);
  });

  it("keeps the last good copy when a download fails, and has none before one", async () => {
    let answer = () => new Response("no", { status: 500 });
    const { catalog } = await loaded(() => answer());
    expect(catalog.pricesFor("https://api.openai.com/v1", ["gpt-x"])).toEqual({});
    answer = ok;
    await catalog.refresh();
    for (const bad of [() => new Response("not json"), () => new Response("{}"), () => new Response("x".repeat(PRICE_CATALOG_MAX_BYTES + 1))]) {
      answer = bad;
      await catalog.refresh();
      expect(Object.keys(catalog.pricesFor("https://api.openai.com/v1", ["gpt-x"]))).toEqual(["gpt-x"]);
    }
  });

  it("refreshes after 24 hours, and after 1 hour when a download fails", async () => {
    let answer = ok;
    const { catalog } = catalogOf(() => answer());
    open.push(catalog);
    const spy = vi.spyOn(globalThis, "setTimeout");
    try {
      await catalog.refresh();
      expect(spy).toHaveBeenCalledWith(expect.any(Function), 24 * 3_600_000);
      answer = () => new Response("no", { status: 500 });
      await catalog.refresh();
      expect(spy).toHaveBeenCalledWith(expect.any(Function), 3_600_000);
    } finally {
      spy.mockRestore();
    }
  });

  it("asks once, only for an address it could know, and not when turned off", async () => {
    const off = ["false", "0", "off"].map((value) => catalogOf(ok, { HARNESS__PROVIDERS__PRICE_CATALOG: value }));
    for (const { catalog, fetchImpl } of off) {
      catalog.want("https://api.openai.com/v1");
      expect(fetchImpl).not.toHaveBeenCalled();
    }
    const { catalog, fetchImpl, changed } = catalogOf(ok);
    open.push(catalog);
    catalog.want("http://127.0.0.1:11434/v1");
    catalog.want("https://10.0.0.5/v1");
    expect(fetchImpl).not.toHaveBeenCalled();
    catalog.want("https://api.openai.com/v1");
    catalog.want("https://router.ai/api/v1");
    await vi.waitFor(() => expect(changed).toHaveBeenCalled());
    expect(fetchImpl).toHaveBeenCalledOnce();
  });
});
