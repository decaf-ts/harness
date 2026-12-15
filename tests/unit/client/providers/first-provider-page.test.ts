import "@angular/compiler";
import { of, throwError } from "rxjs";
import { signal } from "@angular/core";

const globalRecord = globalThis as unknown as Record<string, unknown>;
if (!globalRecord["window"]) globalRecord["window"] = globalThis;

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { FirstProviderPage } = require(
  "../../../../src/client/app/pages/providers/first-provider.page"
) as {
  FirstProviderPage: typeof import("../../../../src/client/app/pages/providers/first-provider.page").FirstProviderPage;
};

interface ConfigureOptions {
  createProvider?: jest.Mock;
  setProviderDefault?: jest.Mock;
  enabled?: boolean;
  isPluginEnabled?: jest.Mock;
  providerRecords?: jest.Mock;
}

function createPage(options: ConfigureOptions = {}) {
  const createProvider = options.createProvider ?? jest.fn();
  const setProviderDefault = options.setProviderDefault ?? jest.fn();
  const api = {
    isPluginEnabled:
      options.isPluginEnabled ??
      jest.fn(async () => options.enabled ?? true),
  };
  const providers = {
    providerRecords: options.providerRecords ?? jest.fn(() => of([])),
    createProvider,
    setProviderDefault,
  };
  const router = {
    navigate: jest.fn(async () => true),
    navigateByUrl: jest.fn(async () => true),
  };
  const host = {
    nativeElement: {
      querySelector: jest.fn(() => null),
    },
  };
  const log = { warn: jest.fn(), info: jest.fn(), debug: jest.fn() };

  const page = Object.create(FirstProviderPage.prototype) as any;
  page.api = api;
  page.providers = providers;
  page.router = router;
  page.host = host;
  page.log = log;
  page.state = signal("checking");
  page.loadError = signal<string | null>(null);
  page.submitError = signal<string | null>(null);
  page.success = signal<string | null>(null);
  page.busyId = signal<string | null>(null);
  page.preset = {
    id: "pdm.ai",
    label: "pdm.ai",
    baseUrl: "https://router.ai.pdmfc.com/v1",
    enabled: true,
  };
  return { page, api, providers, router, host, log };
}

async function flush(turns = 10): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

const createdProvider = {
  id: "pdm.ai",
  label: "pdm.ai",
  baseUrl: "https://router.ai.pdmfc.com/v1",
  models: ["pdm-model"],
  defaultModel: "pdm-model",
  enabled: true,
  hasCredential: true,
};

describe("FirstProviderPage.check() gate branches", () => {
  it("redirects to /chat when the providers plugin is disabled", async () => {
    const { page, providers, router } = createPage({ enabled: false });

    await page.check();

    expect(page.state()).toBe("redirecting");
    expect(page.loadError()).toBeNull();
    expect(providers.providerRecords).not.toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/chat", {
      replaceUrl: true,
    });
  });

  it("redirects to /chat when the provider endpoint returns 404", async () => {
    const { page, router } = createPage({
      providerRecords: jest.fn(() =>
        throwError(() => new Error("HTTP 404: providers plugin unavailable"))
      ),
    });

    await page.check();

    expect(page.state()).toBe("redirecting");
    expect(page.loadError()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/chat", {
      replaceUrl: true,
    });
  });

  it("redirects to /chat when at least one provider record exists", async () => {
    const { page, router } = createPage({
      providerRecords: jest.fn(() => of([createdProvider])),
    });

    await page.check();

    expect(page.state()).toBe("redirecting");
    expect(page.loadError()).toBeNull();
    expect(router.navigateByUrl).toHaveBeenCalledWith("/chat", {
      replaceUrl: true,
    });
  });

  it("shows the provider setup gate when no providers exist", async () => {
    const { page, router } = createPage({
      providerRecords: jest.fn(() => of([])),
    });

    await page.check();

    expect(page.state()).toBe("needs-provider");
    expect(page.loadError()).toBeNull();
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });

  it("shows the retryable error state for non-404 load failures", async () => {
    const { page, router } = createPage({
      providerRecords: jest.fn(() =>
        throwError(() => new Error("HTTP 500: provider endpoint down"))
      ),
    });

    await page.check();

    expect(page.state()).toBe("error");
    expect(page.loadError()).toBe("HTTP 500: provider endpoint down");
    expect(router.navigateByUrl).not.toHaveBeenCalled();
  });
});

describe("FirstProviderPage provider setup flow (D4/N2)", () => {
  it("opens the preset provider form without resetting an in-progress form", async () => {
    const { page, host } = createPage();
    const manager = {
      formOpen: signal(false),
      startAdd: jest.fn(),
    };
    page.manager = () => manager;

    page.startProviderSetup();
    await new Promise((resolveWait) => setTimeout(resolveWait, 10));

    expect(manager.startAdd).toHaveBeenCalledWith(page.preset);
    expect(host.nativeElement.querySelector).toHaveBeenCalledWith(
      '[data-testid="provider-form-id"]',
    );

    manager.startAdd.mockClear();
    manager.formOpen.set(true);
    page.startProviderSetup();
    expect(manager.startAdd).not.toHaveBeenCalled();
  });

  it("creates the provider and its default, then redirects to chat", async () => {
    const createProvider = jest.fn(() => of(createdProvider));
    const setProviderDefault = jest.fn(() =>
      of({ provider: "pdm.ai", model: "pdm-model" }),
    );
    const { page, router } = createPage({
      createProvider,
      setProviderDefault,
    });
    const request = {
      id: "pdm.ai",
      label: "pdm.ai",
      baseUrl: "https://router.ai.pdmfc.com/v1",
      models: ["pdm-model"],
      defaultModel: "pdm-model",
      apiKey: "raw-key",
    };

    page.configure(request);
    expect(page.busyId()).toBe("pdm.ai");
    await flush();

    expect(createProvider).toHaveBeenCalledWith(request);
    expect(setProviderDefault).toHaveBeenCalledWith({
      provider: "pdm.ai",
      model: "pdm-model",
    });
    expect(page.submitError()).toBeNull();
    expect(page.success()).toContain("pdm.ai");
    expect(page.busyId()).toBeNull();
    expect(router.navigate).toHaveBeenCalledWith(["/chat"], {
      queryParams: { providerConfigured: "pdm.ai" },
      replaceUrl: true,
    });
  });

  it("surfaces an inline error and keeps the form when provider creation fails", async () => {
    const createProvider = jest.fn(() =>
      throwError(() => new Error("HTTP 502: provider save failed")),
    );
    const { page, router } = createPage({ createProvider });

    page.configure({
      id: "pdm.ai",
      label: "pdm.ai",
      baseUrl: "https://router.ai.pdmfc.com/v1",
      models: ["pdm-model"],
      apiKey: "raw-key",
    });
    await flush();

    expect(page.submitError()).toContain("provider save failed");
    expect(page.success()).toBeNull();
    expect(page.busyId()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it("reports a default-selection failure without claiming the provider save failed", async () => {
    const createProvider = jest.fn(() => of(createdProvider));
    const setProviderDefault = jest.fn(() =>
      throwError(() => new Error("HTTP 500: default endpoint down")),
    );
    const { page, router } = createPage({
      createProvider,
      setProviderDefault,
    });

    page.configure({
      id: "pdm.ai",
      label: "pdm.ai",
      baseUrl: "https://router.ai.pdmfc.com/v1",
      models: ["pdm-model"],
      defaultModel: "pdm-model",
      apiKey: "raw-key",
    });
    await flush();

    expect(page.success()).toContain("pdm.ai");
    expect(page.submitError()).toContain(
      "Provider saved, but the default model could not be set",
    );
    expect(page.busyId()).toBeNull();
    expect(router.navigate).not.toHaveBeenCalled();
  });
});
