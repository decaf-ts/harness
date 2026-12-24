import "reflect-metadata";
import { Controller, Get } from "@nestjs/common";
import {
  PluginRouteConflictError as ErrorsPluginRouteConflictError,
} from "../../../src/shared/errors";
import {
  PluginHttpRegistry,
  PluginRouteConflictError,
  type MountedOwnerRoute,
} from "../../../src/backend/plugins/PluginHttpRegistry";
import { describe, it, expect, vi, type Mock } from "vitest";

interface FakeResponse {
  statusCode: number;
  headersSent: boolean;
  headers: Record<string, string>;
  body?: unknown;
  ended: boolean;
  status: Mock;
  setHeader: Mock;
  json: Mock;
  end: Mock;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    statusCode: 200,
    headersSent: false,
    headers: {},
    ended: false,
    status: vi.fn(),
    setHeader: vi.fn(),
    json: vi.fn(),
    end: vi.fn(),
  };
  response.status.mockImplementation((code: number) => {
    response.statusCode = code;
    return response;
  });
  response.setHeader.mockImplementation((key: string, value: string) => {
    response.headers[key] = value;
    return response;
  });
  response.json.mockImplementation((body: unknown) => {
    response.body = body;
    response.ended = true;
    return response;
  });
  response.end.mockImplementation((body?: unknown) => {
    if (typeof body !== "undefined") response.body = body;
    response.ended = true;
    return response;
  });
  return response;
}

function request(method: string, url: string) {
  return {
    method,
    url,
    headers: {},
    params: {},
    query: {},
    body: undefined,
  };
}

async function dispatch(
  registry: PluginHttpRegistry,
  method: string,
  url: string
): Promise<{ response: FakeResponse; next: Mock }> {
  const response = fakeResponse();
  const next = vi.fn();
  registry.middleware(request(method, url), response, next);
  for (let turn = 0; turn < 100; turn += 1) {
    if (response.ended || next.mock.calls.length > 0) break;
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { response, next };
}

function routeHandler(reply: string) {
  return vi.fn((_request: unknown, response: FakeResponse) => {
    response.statusCode = 200;
    response.setHeader("content-type", "text/plain; charset=utf-8");
    response.end(reply);
  });
}

@Controller("gw-conflict")
class OwnerAController {
  @Get("ping")
  ping() {
    return { from: "owner-a" };
  }
}

@Controller("gw-conflict")
class OwnerBController {
  @Get("ping")
  ping() {
    return { from: "owner-b" };
  }
}

function captureError(action: () => unknown): any {
  try {
    action();
  } catch (error: unknown) {
    return error;
  }
  throw new Error("Expected action to throw");
}

function routesOf(
  routes: MountedOwnerRoute[],
  predicate: (route: MountedOwnerRoute) => boolean
): MountedOwnerRoute[] {
  return routes.filter(predicate);
}

describe("PluginHttpRegistry v2 ownership and conflicts (SAA-4802 WP3)", () => {
  it("rejects a cross-owner registerRoute collision with PluginRouteConflictError naming both owners", async () => {
    const registry = new PluginHttpRegistry(() => true);
    const first = routeHandler("FIRST OWNER");
    const disposeFirst = registry.registerRoute("owner-alpha", {
      method: "get",
      path: "/gw-conflict/route",
      handler: first,
    });

    const second = routeHandler("SECOND OWNER");
    const error = captureError(() =>
      registry.registerRoute("owner-beta", {
        method: "get",
        path: "/gw-conflict/route",
        handler: second,
      })
    );

    expect(error).toBeInstanceOf(PluginRouteConflictError);
    expect(error).toBeInstanceOf(ErrorsPluginRouteConflictError);
    expect(error.constructor.name).toBe("PluginRouteConflictError");
    expect(error.code).toBe(409);
    expect(String(error.message)).toContain("owner-alpha");
    expect(String(error.message)).toContain("owner-beta");
    expect(String(error.message)).toContain("/gw-conflict/route");
    expect(second).not.toHaveBeenCalled();

    const { response } = await dispatch(
      registry,
      "GET",
      "/gw-conflict/route"
    );
    expect(first).toHaveBeenCalledTimes(1);
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("FIRST OWNER");
    expect(
      routesOf(registry.describeRoutes(), (route) => route.path === "/gw-conflict/route")
    ).toEqual([
      {
        owner: "owner-alpha",
        surface: "route",
        method: "get",
        path: "/gw-conflict/route",
        enabled: true,
      },
    ]);
    disposeFirst();
  });

  it("allows same-owner registerRoute replacement and restores the previous handler on dispose", async () => {
    const registry = new PluginHttpRegistry(() => true);
    const first = routeHandler("FIRST");
    const second = routeHandler("SECOND");
    const disposeFirst = registry.registerRoute("owner-alpha", {
      method: "get",
      path: "/gw-replace/route",
      handler: first,
    });
    const disposeSecond = registry.registerRoute("owner-alpha", {
      method: "get",
      path: "/gw-replace/route",
      handler: second,
    });

    expect(
      routesOf(
        registry.describeRoutes(),
        (route) => route.path === "/gw-replace/route"
      )
    ).toHaveLength(1);

    const replaced = await dispatch(registry, "GET", "/gw-replace/route");
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    expect(replaced.response.body).toBe("SECOND");

    disposeSecond();
    const restored = await dispatch(registry, "GET", "/gw-replace/route");
    expect(first).toHaveBeenCalledTimes(1);
    expect(restored.response.body).toBe("FIRST");

    disposeFirst();
    const removed = await dispatch(registry, "GET", "/gw-replace/route");
    expect(removed.next).toHaveBeenCalledTimes(1);
    expect(removed.response.status).not.toHaveBeenCalled();
  });

  it("rejects a cross-owner mountController collision naming both owners", () => {
    const registry = new PluginHttpRegistry(() => true);
    const disposeA = registry.mountController("owner-alpha", OwnerAController, {
      surface: "controller",
    });
    const error = captureError(() =>
      registry.mountController("owner-beta", OwnerBController, {
        surface: "controller",
      })
    );

    expect(error).toBeInstanceOf(PluginRouteConflictError);
    expect(error.code).toBe(409);
    expect(String(error.message)).toContain("owner-alpha");
    expect(String(error.message)).toContain("owner-beta");
    expect(String(error.message)).toContain("/gw-conflict/ping");
    expect(
      routesOf(registry.describeRoutes(), (route) => route.path === "/gw-conflict/ping")
    ).toEqual([
      {
        owner: "owner-alpha",
        surface: "controller",
        method: "get",
        path: "/gw-conflict/ping",
        enabled: true,
      },
    ]);
    disposeA();
  });

  it("allows same-owner mountController replacement and restores the previous controller on dispose", async () => {
    const registry = new PluginHttpRegistry(() => true);
    const disposeA = registry.mountController("owner-alpha", OwnerAController, {
      surface: "controller",
    });
    const first = await dispatch(registry, "GET", "/gw-conflict/ping");
    expect(first.response.statusCode).toBe(200);
    expect(first.response.body).toEqual({ from: "owner-a" });

    const disposeB = registry.mountController("owner-alpha", OwnerBController, {
      surface: "model",
    });
    const replaced = await dispatch(registry, "GET", "/gw-conflict/ping");
    expect(replaced.response.body).toEqual({ from: "owner-b" });
    expect(
      routesOf(registry.describeRoutes(), (route) => route.path === "/gw-conflict/ping")
    ).toEqual([
      {
        owner: "owner-alpha",
        surface: "model",
        method: "get",
        path: "/gw-conflict/ping",
        enabled: true,
      },
    ]);

    disposeB();
    const restored = await dispatch(registry, "GET", "/gw-conflict/ping");
    expect(restored.response.body).toEqual({ from: "owner-a" });
    expect(
      routesOf(registry.describeRoutes(), (route) => route.path === "/gw-conflict/ping")
    ).toEqual([
      {
        owner: "owner-alpha",
        surface: "controller",
        method: "get",
        path: "/gw-conflict/ping",
        enabled: true,
      },
    ]);

    disposeA();
    const removed = await dispatch(registry, "GET", "/gw-conflict/ping");
    expect(removed.next).toHaveBeenCalledTimes(1);
    expect(
      routesOf(registry.describeRoutes(), (route) => route.path === "/gw-conflict/ping")
    ).toEqual([]);
  });

  it("reports managed route liveness in describeRoutes and gates disabled owners with 404", async () => {
    let state: boolean | undefined = false;
    const registry = new PluginHttpRegistry(() => state);
    const handler = routeHandler("MANAGED OK");
    const dispose = registry.registerRoute("owner-managed", {
      method: "get",
      path: "/gw-managed/live",
      handler,
    });

    expect(registry.describeRoutes()).toEqual([
      {
        owner: "owner-managed",
        surface: "route",
        method: "get",
        path: "/gw-managed/live",
        enabled: false,
      },
    ]);
    const disabled = await dispatch(registry, "GET", "/gw-managed/live");
    expect(disabled.response.status).toHaveBeenCalledWith(404);
    expect(disabled.response.statusCode).toBe(404);
    expect(handler).not.toHaveBeenCalled();

    state = true;
    expect(registry.describeRoutes()[0].enabled).toBe(true);
    const enabled = await dispatch(registry, "GET", "/gw-managed/live");
    expect(enabled.response.statusCode).toBe(200);
    expect(enabled.response.body).toBe("MANAGED OK");

    dispose();
    expect(registry.describeRoutes()).toEqual([]);
  });
});
