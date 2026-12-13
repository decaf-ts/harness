import "@angular/compiler";
import "reflect-metadata";
import { HttpClient } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { of } from "rxjs";
import { HarnessRunnersApi } from "../../../../src/client/app/services/harness-runners.client";
import type {
  HarnessRunnerCatalogView,
  HarnessRunnerView,
} from "../../../../src/client/app/services/harness-runners.types";

const BASE = "http://harness.test";

function runner(id: string, assigned = false): HarnessRunnerView {
  return {
    id,
    label: `Runner ${id}`,
    description: null,
    capabilities: [],
    order: null,
    pluginId: null,
    plugin: {
      installed: true,
      id: null,
      name: null,
      enabled: true,
      error: null,
    },
    health: { state: "healthy", reasons: [] },
    auth: {
      state: "authenticated",
      required: [],
      present: [],
      missing: [],
    },
    registration: { registered: false, registeredAt: null },
    assignment: { assigned, assignedAt: null },
  };
}

function catalog(): HarnessRunnerCatalogView {
  return {
    catalogRevision: 7,
    assignedRunnerId: null,
    runners: [runner("runner-1")],
  };
}

function createApi() {
  const http = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
  };
  const injector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  const api = runInInjectionContext(injector, () => new HarnessRunnersApi());
  return { api, http };
}

describe("HarnessRunnersApi", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
  });

  describe("catalog", () => {
    it("issues GET /runners and returns the parsed catalog", async () => {
      const { api, http } = createApi();
      const body = catalog();
      http.get.mockReturnValue(of(body));

      await expect(api.catalog()).resolves.toBe(body);
      expect(http.get).toHaveBeenCalledTimes(1);
      expect(http.get).toHaveBeenCalledWith(`${BASE}/runners`);
      expect(http.post).not.toHaveBeenCalled();
      expect(http.put).not.toHaveBeenCalled();
    });

    it("appends and encodes the organizationId query", async () => {
      const { api, http } = createApi();
      http.get.mockReturnValue(of(catalog()));

      await api.catalog("org 1/2");

      expect(http.get).toHaveBeenCalledWith(
        `${BASE}/runners?organizationId=org%201%2F2`,
      );
    });
  });

  describe("register", () => {
    it("issues POST /runners/:id/register with an empty body", async () => {
      const { api, http } = createApi();
      const updated = runner("runner-1");
      http.post.mockReturnValue(of(updated));

      await expect(api.register("runner-1")).resolves.toBe(updated);
      expect(http.post).toHaveBeenCalledTimes(1);
      expect(http.post).toHaveBeenCalledWith(
        `${BASE}/runners/runner-1/register`,
        {},
      );
      expect(http.get).not.toHaveBeenCalled();
      expect(http.put).not.toHaveBeenCalled();
    });

    it("carries the organizationId in the body when supplied", async () => {
      const { api, http } = createApi();
      http.post.mockReturnValue(of(runner("runner-1")));

      await api.register("runner-1", "org-9");

      expect(http.post).toHaveBeenCalledWith(
        `${BASE}/runners/runner-1/register`,
        { organizationId: "org-9" },
      );
    });

    it("encodes the runner id in the path", async () => {
      const { api, http } = createApi();
      http.post.mockReturnValue(of(runner("a/b c")));

      await api.register("a/b c");

      expect(http.post).toHaveBeenCalledWith(
        `${BASE}/runners/a%2Fb%20c/register`,
        {},
      );
    });
  });

  describe("assign", () => {
    it("issues PUT /runners/:id/assignment with the assigned flag", async () => {
      const { api, http } = createApi();
      const updated = runner("runner-1", true);
      http.put.mockReturnValue(of(updated));

      await expect(api.assign("runner-1", true)).resolves.toBe(updated);
      expect(http.put).toHaveBeenCalledTimes(1);
      expect(http.put).toHaveBeenCalledWith(
        `${BASE}/runners/runner-1/assignment`,
        { assigned: true },
      );
      expect(http.get).not.toHaveBeenCalled();
      expect(http.post).not.toHaveBeenCalled();
    });

    it("sends an explicit false flag when unassigning", async () => {
      const { api, http } = createApi();
      http.put.mockReturnValue(of(runner("runner-1", false)));

      await api.assign("runner-1", false);

      expect(http.put).toHaveBeenCalledWith(
        `${BASE}/runners/runner-1/assignment`,
        { assigned: false },
      );
    });

    it("carries the organizationId in the body when supplied", async () => {
      const { api, http } = createApi();
      http.put.mockReturnValue(of(runner("runner-1", true)));

      await api.assign("runner-1", true, "org-9");

      expect(http.put).toHaveBeenCalledWith(
        `${BASE}/runners/runner-1/assignment`,
        { assigned: true, organizationId: "org-9" },
      );
    });

    it("encodes the runner id in the path", async () => {
      const { api, http } = createApi();
      http.put.mockReturnValue(of(runner("a/b c", true)));

      await api.assign("a/b c", true);

      expect(http.put).toHaveBeenCalledWith(
        `${BASE}/runners/a%2Fb%20c/assignment`,
        { assigned: true },
      );
    });
  });
});
