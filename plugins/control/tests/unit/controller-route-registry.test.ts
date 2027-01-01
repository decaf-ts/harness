import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  Sse,
} from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import type { Observable } from "rxjs";
import { ControllerRouteRegistry } from "../../../../src/backend/server/ControllerRouteRegistry.js";
import {
  assertRouteMutationAllowed,
  invokeControllerRoute,
  pluginControllerRoutes,
  routeIsExposed,
  routeIsHumanOnly,
  routeIsRead,
  routeIsSettingsLike,
  routeOpName,
  type HostControllerRoute,
  type HostControllerRoutesService,
} from "../../src/backend/providers/controllers/routes.js";
import { captureRejection } from "./support.js";

@Controller("probe")
class ProbeController {
  @Get("items")
  list(
    @Query() query: Record<string, unknown>,
    @Headers() headers: Record<string, unknown>
  ) {
    return { op: "list", query, headers };
  }

  @Get("items/:id")
  get(@Param("id") id: string, @Query("expand") expand?: string) {
    return { op: "get", id, expand };
  }

  @Post("items")
  create(@Body() body: Record<string, unknown>, @Headers() headers: Record<string, unknown>) {
    return { op: "create", body, headers };
  }

  @Post("items/:id/action")
  @HttpCode(200)
  act(@Param("id") id: string) {
    return { op: "act", id };
  }

  @Get("sse")
  @Sse()
  stream(): Observable<never> {
    throw new Error("SSE handlers are never invoked through control");
  }

  @Get("written")
  written(@Res() response: any) {
    response.json({ wrote: true });
  }
}

function route(
  overrides: Partial<HostControllerRoute> = {}
): HostControllerRoute {
  return {
    routeId: "harness:ProbeController:list:GET:/probe/items",
    owner: "harness",
    controller: "ProbeController",
    handler: "list",
    method: "GET",
    path: "/probe/items",
    params: [],
    query: true,
    body: false,
    headers: false,
    sse: false,
    invokable: true,
    status: 200,
    ...overrides,
  };
}

describe("ControllerRouteRegistry", () => {
  it("derives route metadata from Nest decorators, including params, query, body, headers and SSE", () => {
    const registry = new ControllerRouteRegistry();
    const dispose = registry.register("harness", ProbeController);
    const routes = registry.list("harness");
    const byHandler = new Map(routes.map((entry) => [entry.handler, entry]));

    expect(byHandler.get("list")).toMatchObject({
      owner: "harness",
      controller: "ProbeController",
      handler: "list",
      method: "GET",
      path: "/probe/items",
      params: [],
      query: true,
      body: false,
      headers: true,
      sse: false,
      invokable: true,
      status: 200,
    });
    expect(byHandler.get("get")).toMatchObject({
      method: "GET",
      path: "/probe/items/:id",
      params: ["id"],
      query: true,
      body: false,
    });
    expect(byHandler.get("create")).toMatchObject({
      method: "POST",
      path: "/probe/items",
      params: [],
      body: true,
      headers: true,
      status: 201,
    });
    expect(byHandler.get("act")).toMatchObject({
      path: "/probe/items/:id/action",
      params: ["id"],
      status: 200,
    });
    expect(byHandler.get("stream")).toMatchObject({
      method: "GET",
      path: "/probe/sse",
      sse: true,
      invokable: false,
    });
    expect(byHandler.get("written")).toMatchObject({
      path: "/probe/written",
      invokable: true,
    });

    const routeId = byHandler.get("list")!.routeId;
    expect(routeId).toBe(
      "harness:ProbeController:list:GET:/probe/items"
    );
    expect(registry.list("other")).toEqual([]);
    dispose();
    expect(registry.list("harness")).toEqual([]);
  });

  it("notifies listeners on registration and on each idempotent disposal", () => {
    const registry = new ControllerRouteRegistry();
    const changes: Array<string | undefined> = [];
    const unsubscribe = registry.onChange((owner) => changes.push(owner));
    const dispose = registry.register("terminal", ProbeController);
    expect(changes).toEqual(["terminal"]);
    dispose();
    dispose();
    expect(changes).toEqual(["terminal", "terminal"]);
    unsubscribe();
    registry.register("terminal", ProbeController)();
    expect(changes).toEqual(["terminal", "terminal"]);
  });

  it("invokes a route with path params, query string and forwarded headers", async () => {
    const registry = new ControllerRouteRegistry();
    registry.register("harness", ProbeController);
    const routes = registry.list("harness");
    const listId = routes.find((entry) => entry.handler === "list")!.routeId;
    const getRoute = routes.find((entry) => entry.handler === "get")!;
    const createRoute = routes.find((entry) => entry.handler === "create")!;

    await expect(
      registry.invoke(listId, {
        query: { q: "a b", tags: ["one", "two"] },
        headers: { Authorization: "Bearer abc", "X-Custom": "v" },
      })
    ).resolves.toMatchObject({
      op: "list",
      query: { q: "a b", tags: ["one", "two"] },
      headers: { authorization: "Bearer abc", "x-custom": "v" },
    });

    await expect(
      registry.invoke(listId)
    ).resolves.toMatchObject({ op: "list", query: {}, headers: {} });

    await expect(
      registry.invoke(getRoute.routeId, {
        params: { id: "a/b" },
        query: { expand: "details" },
      })
    ).resolves.toEqual({ op: "get", id: "a/b", expand: "details" });

    await expect(
      registry.invoke(createRoute.routeId, {
        body: { name: "demo" },
        headers: { Authorization: "Bearer xyz" },
      })
    ).resolves.toMatchObject({
      op: "create",
      body: { name: "demo" },
      headers: { authorization: "Bearer xyz" },
    });
  });

  it("returns a response-writing handler's body and rejects unknown, SSE and missing-param routes", async () => {
    const registry = new ControllerRouteRegistry();
    registry.register("harness", ProbeController);
    const routes = registry.list("harness");
    const written = routes.find((entry) => entry.handler === "written")!;
    const sse = routes.find((entry) => entry.handler === "stream")!;
    const get = routes.find((entry) => entry.handler === "get")!;

    await expect(registry.invoke(written.routeId)).resolves.toEqual({
      wrote: true,
    });

    const missing = await captureRejection(() =>
      registry.invoke("harness:Missing:get:GET:/missing")
    );
    expect(missing.code).toBe(404);

    const notInvokable = await captureRejection(() =>
      registry.invoke(sse.routeId)
    );
    expect(notInvokable.code).toBe(400);

    const missingParam = await captureRejection(() =>
      registry.invoke(get.routeId)
    );
    expect(missingParam.code).toBe(400);
  });

  it("uses the injected resolver and falls back to Service for dependencies", async () => {
    const registry = new ControllerRouteRegistry();
    registry.register("harness", ProbeController);
    const listId = registry
      .list("harness")
      .find((entry) => entry.handler === "list")!.routeId;
    const resolveDependency = vi.fn((token: unknown) =>
      token === "probe-token" ? { resolved: true } : undefined
    );
    registry.setResolver(resolveDependency);
    await expect(registry.invoke(listId)).resolves.toMatchObject({ op: "list" });
  });
});

describe("controller route derivation helpers and safety guards", () => {
  it("derives read and exposure decisions from the route shape", () => {
    expect(routeIsRead(route({ method: "GET" }))).toBe(true);
    expect(routeIsRead(route({ method: "HEAD" }))).toBe(true);
    expect(routeIsRead(route({ method: "POST" }))).toBe(false);
    expect(routeIsExposed(route())).toBe(true);
    expect(routeIsExposed(route({ owner: "control" }))).toBe(false);
    expect(routeIsExposed(route({ sse: true }))).toBe(false);
    expect(routeIsExposed(route({ invokable: false }))).toBe(false);
    expect(routeIsExposed(route({ method: "OPTIONS" }))).toBe(false);
    expect(routeIsExposed(route({ method: "DELETE" }))).toBe(true);
    expect(routeIsExposed(undefined as never)).toBe(false);
  });

  it("normalizes handler names into documented kebab-case op segments", () => {
    expect(routeOpName("list")).toBe("list");
    expect(routeOpName("assignWorkspace")).toBe("assign-workspace");
    expect(routeOpName("clearWorkspace")).toBe("clear-workspace");
    expect(routeOpName("cancelTurn")).toBe("cancel-turn");
    expect(routeOpName("deleteSession")).toBe("delete-session");
    expect(routeOpName("updateConfig")).toBe("update-config");
    expect(routeOpName("PtyOpen")).toBe("pty-open");
  });

  it("never exposes human-only approval and security routes", () => {
    const humanOnly: Array<[string, string]> = [
      ["InteractionsController", "answer"],
      ["InteractionsController", "cancel"],
      ["ApprovalsController", "respond"],
      ["ApprovalsController", "createSession"],
      ["CreatorRequestsController", "approve"],
      ["CreatorRequestsController", "apply"],
      ["CreatorRequestsController", "rollback"],
      ["CreatorController", "unlock"],
      ["CreatorController", "lock"],
      ["TerminalController", "answer"],
      ["TerminalController", "cancel"],
      ["WorkspaceSettingsController", "check"],
      ["WorkspaceSettingsController", "setPin"],
      ["RemoteController", "decide"],
      ["RemoteController", "setPin"],
      ["RemoteController", "setTunnelToken"],
      ["SessionAutoResumeController", "decide"],
    ];
    for (const [controller, handler] of humanOnly) {
      const candidate = route({ controller, handler });
      expect(routeIsHumanOnly(candidate), `${controller}.${handler}`).toBe(true);
      expect(routeIsExposed(candidate), `${controller}.${handler}`).toBe(false);
    }
    expect(
      routeIsHumanOnly(route({ controller: "TerminalController", handler: "ptyOpen" }))
    ).toBe(false);
    expect(
      routeIsHumanOnly(route({ controller: "ApprovalsController", handler: "list" }))
    ).toBe(false);
    expect(
      routeIsHumanOnly(route({ controller: "RemoteController", handler: "state" }))
    ).toBe(false);
  });

  it("recognizes settings-like routes", () => {
    for (const path of [
      "/settings",
      "/settings/values",
      "/providers/:id/settings",
      "/workspace-settings",
      "/harness-home",
      "/plugins/:id/config",
    ]) {
      expect(routeIsSettingsLike(route({ path })), path).toBe(true);
    }
    expect(
      routeIsSettingsLike(
        route({ controller: "GeneralSettingsController", path: "/general" })
      )
    ).toBe(true);
    expect(routeIsSettingsLike(route({ path: "/projects" }))).toBe(false);
  });

  it("denies protected settings keys on settings-like mutations under any policy", () => {
    const settingsRoute = route({
      controller: "SettingsController",
      handler: "update",
      method: "PUT",
      path: "/settings",
    });
    const protectedBodies = [
      { security: { mode: "open" } },
      { approval: { required: false } },
      { policy: { mode: "allow-all" } },
      { auth: { token: "x" } },
      { tenant: "other" },
      { rls: { enabled: false } },
      { securityMode: "open" },
      { general: { approvalRequired: false } },
      { nested: { deep: { RLSConfig: true } } },
    ];
    for (const body of protectedBodies) {
      expect(() =>
        assertRouteMutationAllowed(settingsRoute, { body })
      ).toThrowError(/protected security or approval settings/);
    }
    // Write-only provider key material and credential references are allowed.
    expect(() =>
      assertRouteMutationAllowed(settingsRoute, {
        body: { values: { apiKey: "sk-live", credentialRef: "${credential:X}" } },
      })
    ).not.toThrow();
    expect(() =>
      assertRouteMutationAllowed(settingsRoute, {
        body: { values: { model: "m1", baseUrl: "https://example.com/v1" } },
      })
    ).not.toThrow();
    // Reads never reject the same body.
    expect(() =>
      assertRouteMutationAllowed(
        route({ method: "GET", path: "/settings" }),
        { body: { security: "x" } }
      )
    ).not.toThrow();
  });

  it("denies the control plugin's own enable, disable and config changes", () => {
    for (const handler of ["enable", "disable", "updateConfig"]) {
      const pluginRoute = route({
        controller: "PluginsController",
        handler,
        method: "POST",
        path: `/plugins/:id/${handler}`,
      });
      for (const id of [
        "control",
        "@decaf-ts/harness-control",
        "@scope/harness-control",
      ]) {
        expect(() =>
          assertRouteMutationAllowed(pluginRoute, { id })
        ).toThrowError(/control plugin configuration/);
      }
      expect(() =>
        assertRouteMutationAllowed(pluginRoute, { id: "other-plugin" })
      ).not.toThrow();
    }
  });

  it("invokes through the route service, forwards caller headers and redacts credential results", async () => {
    const invoke = vi.fn(async () => ({
      id: "cred-1",
      key: "OPENAI_API_KEY",
      secretRef: "secretRef:OPENAI_API_KEY",
      secretValue: "sk-live-secret",
      value: "sk-live-secret",
      secret: "sk-live-secret",
      plaintext: "sk-live-secret",
      password: "sk-live-secret",
      apiKey: "sk-live-secret",
      nested: {
        name: "kept",
        value: "dropped",
        continuation: { secret: "dropped-deep", label: "kept-deep" },
      },
    }));
    const router: HostControllerRoutesService = {
      list: () => [route({ handler: "get", path: "/credentials/:id" })],
      invoke,
    };
    const credentialRoute = route({
      routeId: "harness:CredentialsController:get:GET:/credentials/:id",
      controller: "CredentialsController",
      handler: "get",
      method: "GET",
      path: "/credentials/:id",
      params: ["id"],
    });

    const result = await invokeControllerRoute(
      router,
      credentialRoute,
      { id: "cred-1", query: { organizationId: "org-1" } },
      {
        requestHeaders: {
          Authorization: "Bearer caller-token",
          "x-harness-approval-token": "approval-token",
          "x-harness-approval-pin": "1234",
        },
      }
    );

    expect(invoke).toHaveBeenCalledWith(credentialRoute.routeId, {
      params: { id: "cred-1" },
      query: { organizationId: "org-1" },
      headers: {
        authorization: "Bearer caller-token",
        "x-harness-approval-token": "approval-token",
        "x-harness-approval-pin": "1234",
      },
    });
    expect(result).toEqual({
      id: "cred-1",
      key: "OPENAI_API_KEY",
      secretRef: "secretRef:OPENAI_API_KEY",
      nested: { name: "kept", continuation: { label: "kept-deep" } },
    });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("sk-live-secret");
    expect(serialized).not.toContain("caller-token");
    expect(serialized).not.toContain("approval-token");
  });

  it("keeps non-credential route results intact and maps host errors to control errors", async () => {
    const okRouter: HostControllerRoutesService = {
      list: () => [],
      invoke: async () => ({ value: "visible", secretValue: "also-visible" }),
    };
    const projectRoute = route({ path: "/projects/:id", params: ["id"] });
    await expect(
      invokeControllerRoute(okRouter, projectRoute, { id: "p1" }, {})
    ).resolves.toEqual({ value: "visible", secretValue: "also-visible" });

    const failing = async (error: unknown) => {
      const router: HostControllerRoutesService = {
        list: () => [],
        invoke: async () => {
          throw error;
        },
      };
      return captureRejection(() =>
        invokeControllerRoute(router, projectRoute, { id: "p1" }, {})
      );
    };

    expect((await failing({ statusCode: 404, message: "missing" })).controlCode).toBe(
      "NOT_FOUND"
    );
    expect(
      (await failing({ statusCode: 409, message: "conflict" })).controlCode
    ).toBe("CONFLICT");
    expect(
      (await failing({ statusCode: 403, message: "denied" })).controlCode
    ).toBe("POLICY_DENIED");
    expect(
      (await failing({ statusCode: 401, message: "unauthorized" })).controlCode
    ).toBe("POLICY_DENIED");
    expect(
      (await failing({ statusCode: 400, name: "ValidationError" })).controlCode
    ).toBe("VALIDATION");
    expect(
      (await failing({ statusCode: 503, name: "UnavailableError" })).controlCode
    ).toBe("CAPABILITY_UNAVAILABLE");
    expect((await failing(new Error("boom"))).controlCode).toBe("INTERNAL");
  });

  it("filters plugin controller routes by owner and exposure", () => {
    const routes: HostControllerRoute[] = [
      route({ owner: "terminal", controller: "TerminalController", handler: "ptyOpen" }),
      route({
        owner: "terminal",
        controller: "TerminalController",
        handler: "answer",
        method: "POST",
      }),
      route({
        owner: "terminal",
        controller: "TerminalController",
        handler: "stream",
        sse: true,
      }),
      route({ owner: "git", controller: "GitController", handler: "status" }),
    ];
    const router: HostControllerRoutesService = {
      list: (owner?: string) =>
        owner ? routes.filter((entry) => entry.owner === owner) : routes,
      invoke: async () => undefined,
    };
    expect(
      pluginControllerRoutes(router, "terminal").map((entry) => entry.handler)
    ).toEqual(["ptyOpen"]);
    expect(
      pluginControllerRoutes(router, "git").map((entry) => entry.handler)
    ).toEqual(["status"]);
    expect(pluginControllerRoutes(undefined, "terminal")).toEqual([]);
  });
});
