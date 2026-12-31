import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Adapter, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { deviceRouteRuleFor } from "../../../../src/shared/remote/device-routes";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import "../../src/backend/services/ProvidersService";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import { PriceCatalog, modelPrice } from "../../src/backend/services/price-catalog";
import { bootRam, newSelector, resetProviderPersistenceCaches } from "./support";

const ADDRESS = "https://api.openai.com/v1";
const catalogPrice = modelPrice(1, 4, "USD");
const save = (model: Record<string, unknown>) => ({
  id: "mine",
  label: "Mine",
  baseUrl: ADDRESS,
  models: [{ id: "gpt-x", ...model }],
});

describe("prices of the registered models", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let cost: CostService;
  let catalog: PriceCatalog;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    cost = new CostService();
    catalog = new PriceCatalog({
      env: {},
      resolveHost: async () => [{ address: "104.16.0.1", family: 4 }],
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({ openai: { models: { "gpt-x": { cost: { input: 1, output: 4 } } } } })
        )) as unknown as typeof fetch,
    });
    service = Service.get<ProvidersService>("harness-providers");
    await service.attach({ llm: newSelector(), cost, priceCatalog: catalog });
  });

  afterEach(async () => {
    service.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it("prices from the catalog, then the typed price, and back when it is cleared", async () => {
    const created = await service.create(save({}));
    expect(created.models[0]).not.toHaveProperty("inputPerMillion");
    await vi.waitFor(() => expect(cost.priceFor("mine", "gpt-x")).toEqual(catalogPrice));

    const typed = await service.update("mine", { models: save({ inputPerMillion: "2", outputPerMillion: 8 }).models });
    expect(typed.models[0]).toMatchObject({ inputPerMillion: 2, outputPerMillion: 8, currency: "USD" });
    expect(cost.priceFor("mine", "gpt-x")).toEqual(modelPrice(2, 8, "USD"));

    await service.update("mine", { models: save({ inputPerMillion: 0, outputPerMillion: 0, currency: "brl" }).models });
    expect(cost.priceFor("mine", "gpt-x")).toEqual(modelPrice(0, 0, "BRL"));

    await service.update("mine", { models: save({ inputPerMillion: "", outputPerMillion: null }).models });
    expect(cost.priceFor("mine", "gpt-x")).toEqual(catalogPrice);
  });

  it("prices cache tokens at the input rate when the typed or catalog price names no cache rate", async () => {
    await service.create(save({ inputPerMillion: 2, outputPerMillion: 8 }));
    await service.create({ ...save({}), id: "catalog" });
    expect(cost.priceFor("mine", "gpt-x")).toEqual(modelPrice(2, 8, "USD"));
    await vi.waitFor(() => expect(cost.priceFor("catalog", "gpt-x")).toEqual(catalogPrice));
    const usage = { inputTokens: 0, outputTokens: 0, cacheReadTokens: 1_000_000, cacheWriteTokens: 500_000 };
    expect(cost.record({ provider: "mine", model: "gpt-x", usage })).toMatchObject({ totalCost: 3, priceKnown: true });
    expect(cost.record({ provider: "catalog", model: "gpt-x", usage })).toMatchObject({ totalCost: 1.5, priceKnown: true });
  });

  it("is not saved by a limited device", () => {
    expect(deviceRouteRuleFor("POST", "/providers")).toBeUndefined();
    expect(deviceRouteRuleFor("PUT", "/providers/mine")).toBeUndefined();
  });

  it("answers no price while the provider or the plugin is off", async () => {
    await service.create(save({ inputPerMillion: 2, outputPerMillion: 8 }));
    await service.update("mine", { enabled: false });
    expect(cost.priceFor("mine", "gpt-x")).toBeUndefined();
    await service.update("mine", { enabled: true });
    expect(cost.priceFor("mine", "gpt-x")).toEqual(modelPrice(2, 8, "USD"));
    service.dispose();
    expect(cost.priceFor("mine", "gpt-x")).toBeUndefined();
  });

  it("refuses half a price, a bad rate and a bad currency, and stores nothing", async () => {
    for (const model of [
      { inputPerMillion: 2 },
      { outputPerMillion: 2 },
      { inputPerMillion: -1, outputPerMillion: 2 },
      { inputPerMillion: "a lot", outputPerMillion: 2 },
      { inputPerMillion: true, outputPerMillion: 2 },
      { inputPerMillion: 1, outputPerMillion: 2, currency: "dollars" },
    ]) {
      await expect(service.create(save(model))).rejects.toMatchObject({ code: 400 });
    }
    expect(await service.list()).toEqual([]);
  });
});
