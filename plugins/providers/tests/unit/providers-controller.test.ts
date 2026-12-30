import { afterEach, beforeEach, describe, expect, vi } from "vitest";
vi.mock("@nestjs/common", () => {
  const methodDecorator = () => (
    _target: unknown,
    _property: string,
    descriptor: PropertyDescriptor
  ) => descriptor;
  return {
    Controller: () => (target: unknown) => target,
    Get: () => methodDecorator(),
    Post: () => methodDecorator(),
    HttpCode: () => methodDecorator(),
    Put: () => methodDecorator(),
    Delete: () => methodDecorator(),
    Param: () => () => undefined,
    Body: () => () => undefined,
  };
});

vi.mock("@decaf-ts/for-nest", () => ({
  DecafRequestContext: class DecafRequestContext {},
}));

import "reflect-metadata";
import { Adapter, Context, ModelService, Service } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { ProvidersController } from "../../src/backend/http/ProvidersController";
import "../../src/backend/services/ProvidersService";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import { CustomProviderModel } from "../../src/shared/models/CustomProviderModel";
import {
  ProviderEgressError,
  ProviderNotFoundError,
  ProviderValidationError,
} from "../../src/shared/errors";
import { PROVIDER_TEST_ALLOWLIST_ENV } from "../../src/backend/services/connection-test";
import {
  FakeBus,
  FakeSessions,
  bootRam,
  newSelector,
  resetProviderPersistenceCaches,
} from "./support";

const BASE_URL = "https://api.example.com/v1";

function request(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: "custom-openai",
    label: "Custom OpenAI",
    baseUrl: BASE_URL,
    models: ["model-a", "model-b"],
    defaultModel: "model-a",
    ...overrides,
  };
}

async function seedRow(
  overrides: Record<string, unknown>
): Promise<CustomProvider> {
  return ModelService.forModel(CustomProvider).create(
    new CustomProvider({
      label: "Seeded",
      baseUrl: BASE_URL,
      protocol: "openai-completions",
      models: [new CustomProviderModel({ id: "model-a" })],
      defaultModel: "model-a",
      enabled: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...overrides,
    } as any)
  ) as Promise<CustomProvider>;
}

describe("ProvidersController route surface", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let bus: FakeBus;
  let sessions: FakeSessions;
  let controller: ProvidersController;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    delete process.env[PROVIDER_TEST_ALLOWLIST_ENV];
    bus = new FakeBus();
    sessions = new FakeSessions([
      { sessionId: "s-pinned", title: "Pinned", model: "model-b" },
      { sessionId: "s-other", title: "Other", model: "model-z" },
    ]);
    service = Service.get<ProvidersService>("harness-providers");
    await service.attach({ llm: newSelector(), bus, sessions });
    bus.reset();
    controller = new ProvidersController(
      new Context().accumulate({ operation: "providers-controller-test" }) as any
    );
  });

  afterEach(async () => {
    service?.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it("serves create, list, read, update, and settings routes", async () => {
    expect(await controller.list()).toEqual([]);

    const created = await controller.create(request() as any);
    expect(created).toMatchObject({ id: "custom-openai", enabled: true });
    expect((await controller.list()).map((entry) => entry.id)).toEqual([
      "custom-openai",
    ]);
    expect((await controller.get("custom-openai")).label).toBe("Custom OpenAI");

    const updated = await controller.update("custom-openai", { label: "Edited" });
    expect(updated.label).toBe("Edited");

    const saved = await controller.saveSettings("custom-openai", {
      providerId: "ignored",
      values: { model: "model-b", apiKey: "${credential:FORM_KEY}" },
    });
    expect(saved.defaultModel).toBe("model-a");
    expect(saved.credentialRef).toBe("${credential:FORM_KEY}");

    await expect(
      controller.saveSettings("custom-openai", {
        providerId: "custom-openai",
        values: { apiKey: "sk-live-raw" },
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("round-trips the default selection route", async () => {
    await controller.create(request() as any);

    const set = await controller.setDefault({
      provider: "custom-openai",
      model: "model-b",
    });
    expect(set).toMatchObject({ provider: "custom-openai", model: "model-b" });
    expect(await controller.getDefault()).toMatchObject({
      provider: "custom-openai",
      model: "model-b",
    });
  });

  it("rejects an empty default body before hitting the service", () => {
    expect(() => controller.setDefault({} as any)).toThrow(
      ProviderValidationError
    );
    expect(() => controller.setDefault(undefined as any)).toThrow(
      ProviderValidationError
    );
  });

  it("maps an unknown provider to a 404-style error", async () => {
    await expect(controller.get("missing")).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
    await expect(controller.update("missing", { label: "x" })).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
    await expect(controller.remove("missing")).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
  });

  it("returns pinned sessions from the delete route", async () => {
    await controller.create(request() as any);

    const removed = await controller.remove("custom-openai");

    expect(removed.deleted).toBe(true);
    expect(removed.sessionsPinned).toEqual([
      { sessionId: "s-pinned", title: "Pinned", model: "model-b" },
    ]);
    expect(await controller.list()).toEqual([]);
  });

  it("refuses a connection test against a stored base URL of another scheme", async () => {
    await seedRow({
      id: "ftp-provider",
      baseUrl: "ftp://127.0.0.1:9999/v1",
    });

    await expect(controller.test("ftp-provider")).rejects.toBeInstanceOf(
      ProviderValidationError
    );
  });

  it("refuses a connection test against a link-local target", async () => {
    await seedRow({
      id: "link-local-provider",
      baseUrl: "http://169.254.169.254/v1",
    });

    await expect(controller.test("link-local-provider")).rejects.toBeInstanceOf(
      ProviderEgressError
    );
  });
});
