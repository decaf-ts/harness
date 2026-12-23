/**
 * @module harness/tests/unit/plugins/plugin-http-registry.test
 * @summary Regression coverage for the SAA-3565 loader HTTP lifecycle. A
 * controller mounted through `registerController` must answer 404 for the very
 * next request after its plugin is disabled and answer again once the plugin is
 * enabled, without a restart. A `registerRoute` descriptor must follow the same
 * live state and must disappear as soon as its disposer runs.
 *
 * These tests drive {@link PluginHttpRegistry} directly with a mutable loader
 * state, so the assertions are about the real middleware decision -- call the
 * route, answer 404, or continue to the Nest router -- not about a mock that
 * replaces the thing under test.
 */

import "reflect-metadata";
import { PATH_METADATA } from "@nestjs/common/constants";
import { HarnessError } from "../../../src/shared/errors";
import {
  PluginHttpRegistry,
  type PluginRouteDescriptor,
} from "../../../src/backend/plugins/PluginHttpRegistry";

const CONTROLLER_PLUGIN = "@decaf-ts/harness-lifecycle-fixture";
const CONTROLLER_PREFIX = "/lifecycle-probe";

/**
 * A controller class whose path metadata is the same shape Nest writes for a
 * `@Controller("lifecycle-probe")` class, without pulling the decorator in.
 */
class LifecycleProbeController {}

Reflect.defineMetadata(PATH_METADATA, "lifecycle-probe", LifecycleProbeController);

interface FakeResponse {
  statusCode: number;
  headers: Record<string, string>;
  body?: unknown;
  status: jest.Mock;
  setHeader: jest.Mock;
  end: jest.Mock;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    statusCode: 200,
    headers: {},
    status: jest.fn(),
    setHeader: jest.fn(),
    end: jest.fn(),
  };
  response.status.mockImplementation((code: number) => {
    response.statusCode = code;
    return response;
  });
  response.setHeader.mockImplementation((key: string, value: string) => {
    response.headers[key] = value;
    return response;
  });
  response.end.mockImplementation((body?: unknown) => {
    response.body = body;
    return response;
  });
  return response;
}

function request(path: string, method = "GET") {
  return { url: path, method };
}

describe("PluginHttpRegistry live loader lifecycle (SAA-3565)", () => {
  it("gates a managed controller by live state: 404 while disabled, forwards again after enable, 404 after removal", () => {
    let state: boolean | undefined = true;
    const registry = new PluginHttpRegistry(() => state);
    registry.registerController(CONTROLLER_PLUGIN, LifecycleProbeController);

    const whileEnabled = fakeResponse();
    const enabledNext = jest.fn();
    registry.middleware(
      request(`${CONTROLLER_PREFIX}/ping`),
      whileEnabled,
      enabledNext
    );
    expect(enabledNext).toHaveBeenCalledTimes(1);
    expect(whileEnabled.status).not.toHaveBeenCalled();

    // Disabling is a live state flip, not a re-registration: the very next
    // request must 404 through the gate instead of reaching the controller.
    state = false;
    const disabled = fakeResponse();
    const disabledNext = jest.fn();
    registry.middleware(
      request(`${CONTROLLER_PREFIX}/ping`),
      disabled,
      disabledNext
    );
    expect(disabledNext).not.toHaveBeenCalled();
    expect(disabled.status).toHaveBeenCalledWith(404);
    expect(disabled.statusCode).toBe(404);
    expect(disabled.end).toHaveBeenCalledTimes(1);

    // Re-enable, same registry instance: the controller answers again with no
    // restart and no re-registration.
    state = true;
    const reEnabled = fakeResponse();
    const reEnabledNext = jest.fn();
    registry.middleware(
      request(`${CONTROLLER_PREFIX}/ping`),
      reEnabled,
      reEnabledNext
    );
    expect(reEnabledNext).toHaveBeenCalledTimes(1);
    expect(reEnabled.status).not.toHaveBeenCalled();

    // Rollback removes the plugin from the loader entirely; an unmanaged
    // controller must still answer 404 rather than leak through the gate.
    state = undefined;
    const removed = fakeResponse();
    const removedNext = jest.fn();
    registry.middleware(
      request(`${CONTROLLER_PREFIX}/ping`),
      removed,
      removedNext
    );
    expect(removedNext).not.toHaveBeenCalled();
    expect(removed.status).toHaveBeenCalledWith(404);
  });

  it("only gates paths under the controller prefix", () => {
    const state: boolean | undefined = false;
    const registry = new PluginHttpRegistry(() => state);
    registry.registerController(CONTROLLER_PLUGIN, LifecycleProbeController);

    const other = fakeResponse();
    const otherNext = jest.fn();
    registry.middleware(request("/plugins"), other, otherNext);
    expect(otherNext).toHaveBeenCalledTimes(1);
    expect(other.status).not.toHaveBeenCalled();

    // A prefix-like sibling path is not under the controller root.
    const sibling = fakeResponse();
    const siblingNext = jest.fn();
    registry.middleware(request("/lifecycle-probe-extra/ping"), sibling, siblingNext);
    expect(siblingNext).toHaveBeenCalledTimes(1);
    expect(sibling.status).not.toHaveBeenCalled();
  });

  it("serves a registerRoute descriptor only while enabled and removes it on dispose", () => {
    let state: boolean | undefined = true;
    const registry = new PluginHttpRegistry(() => state);
    const handler = jest.fn((_request, response: FakeResponse) => {
      response.statusCode = 200;
      response.setHeader("content-type", "text/plain; charset=utf-8");
      response.end("DUMMY PLUGIN OK");
    });
    const descriptor: PluginRouteDescriptor = {
      method: "get",
      path: "/runtime-feature/ping",
      handler,
    };
    const dispose = registry.registerRoute(CONTROLLER_PLUGIN, descriptor);

    const live = fakeResponse();
    const liveNext = jest.fn();
    registry.middleware(request("/runtime-feature/ping"), live, liveNext);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(liveNext).not.toHaveBeenCalled();
    expect(live.statusCode).toBe(200);
    expect(live.body).toBe("DUMMY PLUGIN OK");

    // Disabled plugin: the descriptor stays mounted but must not serve.
    state = false;
    const disabled = fakeResponse();
    const disabledNext = jest.fn();
    registry.middleware(request("/runtime-feature/ping"), disabled, disabledNext);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(disabledNext).not.toHaveBeenCalled();
    expect(disabled.status).toHaveBeenCalledWith(404);

    // Re-enabled: serves without re-registration.
    state = true;
    const reEnabled = fakeResponse();
    const reEnabledNext = jest.fn();
    registry.middleware(request("/runtime-feature/ping"), reEnabled, reEnabledNext);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(reEnabledNext).not.toHaveBeenCalled();
    expect(reEnabled.statusCode).toBe(200);

    // Disposing the descriptor removes the route immediately.
    dispose();
    const afterDispose = fakeResponse();
    const afterDisposeNext = jest.fn();
    registry.middleware(
      request("/runtime-feature/ping"),
      afterDispose,
      afterDisposeNext
    );
    expect(handler).toHaveBeenCalledTimes(2);
    expect(afterDisposeNext).toHaveBeenCalledTimes(1);
    expect(afterDispose.status).not.toHaveBeenCalled();

    // Disposal is idempotent.
    expect(() => dispose()).not.toThrow();
    const afterSecondDispose = fakeResponse();
    const afterSecondDisposeNext = jest.fn();
    registry.middleware(
      request("/runtime-feature/ping"),
      afterSecondDispose,
      afterSecondDisposeNext
    );
    expect(handler).toHaveBeenCalledTimes(2);
    expect(afterSecondDisposeNext).toHaveBeenCalledTimes(1);
  });

  it("normalises query strings, trailing slashes, and a method array on a route descriptor", () => {
    const state: boolean | undefined = true;
    const registry = new PluginHttpRegistry(() => state);
    const handler = jest.fn((_request, response: FakeResponse) => {
      response.statusCode = 200;
      response.end("ok");
    });
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: ["GET", "post"],
      path: "/runtime-feature/ping/",
      handler,
    });

    for (const method of ["GET", "POST"]) {
      const response = fakeResponse();
      const next = jest.fn();
      registry.middleware(
        { url: `/runtime-feature/ping?probe=1#frag`, method },
        response,
        next
      );
      expect(next).not.toHaveBeenCalled();
      expect(response.statusCode).toBe(200);
    }
    expect(handler).toHaveBeenCalledTimes(2);

    const unmatched = fakeResponse();
    const unmatchedNext = jest.fn();
    registry.middleware(
      { url: "/runtime-feature/ping", method: "DELETE" },
      unmatched,
      unmatchedNext
    );
    expect(unmatchedNext).toHaveBeenCalledTimes(1);
    expect(unmatched.status).not.toHaveBeenCalled();
  });
});

const AUTH_TOKEN = "SAA-3590-plugin-auth-token";
const DESKTOP_SECRET = "SAA-3590-desktop-secret";

function authRequest(
  path: string,
  method = "GET",
  headers: Record<string, string> = {}
) {
  return { url: path, method, headers };
}

function bearerHeaders(): Record<string, string> {
  return { authorization: `Bearer ${AUTH_TOKEN}` };
}

describe("PluginHttpRegistry /host authentication (SAA-3590)", () => {
  function protectedRegistry(): PluginHttpRegistry {
    return new PluginHttpRegistry(() => true, {
      tokens: [AUTH_TOKEN],
      desktopSecret: DESKTOP_SECRET,
      required: true,
    });
  }

  function probeHandler(reply = "PROBE OK") {
    return jest.fn((_request: unknown, response: FakeResponse) => {
      response.statusCode = 200;
      response.setHeader("content-type", "text/plain; charset=utf-8");
      response.end(reply);
    });
  }

  it("401s an unauthenticated reserved plugin route and serves it with the bearer", () => {
    const registry = protectedRegistry();
    const handler = probeHandler();
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/host/plugin-auth-probe",
      handler,
    });

    const denied = fakeResponse();
    const deniedNext = jest.fn();
    registry.middleware(
      authRequest("/host/plugin-auth-probe"),
      denied,
      deniedNext
    );
    expect(denied.status).toHaveBeenCalledWith(401);
    expect(denied.statusCode).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(deniedNext).not.toHaveBeenCalled();

    const allowed = fakeResponse();
    const allowedNext = jest.fn();
    registry.middleware(
      authRequest("/host/plugin-auth-probe", "GET", bearerHeaders()),
      allowed,
      allowedNext
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(allowedNext).not.toHaveBeenCalled();
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toBe("PROBE OK");
  });

  it("401s unregistered and mixed-case reserved paths", () => {
    const registry = protectedRegistry();
    for (const path of [
      "/host/anything",
      "/HOST/anything",
      "/Sse/unknown",
      "/EVENTS/stream",
    ]) {
      const response = fakeResponse();
      const next = jest.fn();
      registry.middleware(authRequest(path), response, next);
      expect(response.status).toHaveBeenCalledWith(401);
      expect(response.statusCode).toBe(401);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("401s a non-reserved plugin route unauthenticated and serves it with the bearer", () => {
    const registry = protectedRegistry();
    const handler = probeHandler("PING OK");
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/runtime-feature/ping",
      handler,
    });

    const denied = fakeResponse();
    const deniedNext = jest.fn();
    registry.middleware(
      authRequest("/runtime-feature/ping"),
      denied,
      deniedNext
    );
    expect(denied.status).toHaveBeenCalledWith(401);
    expect(handler).not.toHaveBeenCalled();
    expect(deniedNext).not.toHaveBeenCalled();

    const allowed = fakeResponse();
    const allowedNext = jest.fn();
    registry.middleware(
      authRequest("/runtime-feature/ping", "GET", bearerHeaders()),
      allowed,
      allowedNext
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toBe("PING OK");
  });

  it("throws HarnessError when a plugin registers an exact reserved root, including mixed case", () => {
    const registry = protectedRegistry();
    for (const path of ["/host", "/sse", "/events", "/HOST", "/Sse", "/EVENTS"]) {
      expect(() =>
        registry.registerRoute(CONTROLLER_PLUGIN, {
          path,
          handler: jest.fn(),
        })
      ).toThrow(HarnessError);
    }

    // A sub-path under a reserved prefix is allowed (the middleware gates it).
    expect(() =>
      registry.registerRoute(CONTROLLER_PLUGIN, {
        path: "/host/plugin-auth-probe",
        handler: jest.fn(),
      })
    ).not.toThrow();
  });

  it("lets OPTIONS preflight through without a 401", () => {
    const registry = protectedRegistry();
    const response = fakeResponse();
    const next = jest.fn();
    registry.middleware(authRequest("/host/x", "OPTIONS"), response, next);
    expect(next).toHaveBeenCalledTimes(1);
    expect(response.status).not.toHaveBeenCalledWith(401);
  });

  it("accepts the desktop secret only on the reserved /host surface", () => {
    const registry = protectedRegistry();
    const desktopHeaders = {
      "x-harness-desktop-secret": DESKTOP_SECRET,
    };

    const hostSurface = fakeResponse();
    const hostNext = jest.fn();
    registry.middleware(
      authRequest("/host/x", "GET", desktopHeaders),
      hostSurface,
      hostNext
    );
    expect(hostNext).toHaveBeenCalledTimes(1);
    expect(hostSurface.status).not.toHaveBeenCalledWith(401);

    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/runtime-feature/ping",
      handler: probeHandler(),
    });
    const nonReserved = fakeResponse();
    const nonReservedNext = jest.fn();
    registry.middleware(
      authRequest("/runtime-feature/ping", "GET", desktopHeaders),
      nonReserved,
      nonReservedNext
    );
    expect(nonReserved.status).toHaveBeenCalledWith(401);
    expect(nonReservedNext).not.toHaveBeenCalled();
  });
});

/**
 * SAA-3596 fixes three SAA-3592 HOLD findings in the plugin HTTP registry.
 * These regression tests each reproduce one finding: a disabled controller's
 * gate must match mixed-case request paths, a desktop-secret-only loopback bind
 * must still protect the reserved `/host` surface, and an explicit plugin
 * `options` route must authenticate instead of being treated as a CORS
 * preflight.
 */
const CASE_GATE_PLUGIN = "@decaf-ts/harness-case-gate-fixture";

/** Controller whose Nest path metadata is `runtime-feature` (lowercase). */
class RuntimeFeatureController {}

Reflect.defineMetadata(
  PATH_METADATA,
  "runtime-feature",
  RuntimeFeatureController
);

describe("PluginHttpRegistry case-insensitive controller gate (SAA-3596 F2)", () => {
  it("404s a disabled controller for mixed-case paths and forwards after enable without re-registration", () => {
    let state: boolean | undefined = false;
    const registry = new PluginHttpRegistry(() => state);
    registry.registerController(CASE_GATE_PLUGIN, RuntimeFeatureController);

    // Express/Nest match routes case-insensitively, so a disabled controller's
    // gate must answer 404 for any casing of its prefix.
    for (const path of ["/Runtime-Feature/x", "/RUNTIME-FEATURE/x"]) {
      const response = fakeResponse();
      const next = jest.fn();
      registry.middleware(request(path), response, next);
      expect(response.status).toHaveBeenCalledWith(404);
      expect(response.statusCode).toBe(404);
      expect(next).not.toHaveBeenCalled();
    }

    // Same registry instance, live state flip only: the controller forwards.
    state = true;
    const enabled = fakeResponse();
    const enabledNext = jest.fn();
    registry.middleware(request("/Runtime-Feature/x"), enabled, enabledNext);
    expect(enabledNext).toHaveBeenCalledTimes(1);
    expect(enabled.status).not.toHaveBeenCalled();
  });
});

describe("PluginHttpRegistry desktop-secret-only loopback (SAA-3596 F3)", () => {
  const LOOPBACK_SECRET = "SAA-3590-desktop-secret";

  // Bootstrap wiring for a loopback bind with only a desktop secret: auth is
  // not `required` and no bearer tokens are configured.
  function loopbackRegistry(): PluginHttpRegistry {
    return new PluginHttpRegistry(() => true, {
      desktopSecret: LOOPBACK_SECRET,
      tokens: [],
      required: false,
    });
  }

  it("401s an unauthenticated reserved route and serves the desktop secret", () => {
    const registry = loopbackRegistry();
    const handler = jest.fn((_request: unknown, response: FakeResponse) => {
      response.statusCode = 200;
      response.setHeader("content-type", "text/plain; charset=utf-8");
      response.end("HOST OK");
    });
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/host/x",
      handler,
    });

    const denied = fakeResponse();
    const deniedNext = jest.fn();
    registry.middleware(authRequest("/host/x"), denied, deniedNext);
    expect(denied.status).toHaveBeenCalledWith(401);
    expect(denied.statusCode).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(deniedNext).not.toHaveBeenCalled();

    const wrong = fakeResponse();
    const wrongNext = jest.fn();
    registry.middleware(
      authRequest("/host/x", "GET", {
        "x-harness-desktop-secret": "not-the-secret",
      }),
      wrong,
      wrongNext
    );
    expect(wrong.status).toHaveBeenCalledWith(401);
    expect(wrong.statusCode).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(wrongNext).not.toHaveBeenCalled();

    const allowed = fakeResponse();
    const allowedNext = jest.fn();
    registry.middleware(
      authRequest("/host/x", "GET", {
        "x-harness-desktop-secret": LOOPBACK_SECRET,
      }),
      allowed,
      allowedNext
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(allowedNext).not.toHaveBeenCalled();
    expect(allowed.statusCode).toBe(200);
    expect(allowed.body).toBe("HOST OK");
  });
});

describe("PluginHttpRegistry explicit OPTIONS route (SAA-3596 F6)", () => {
  it("requires auth for an explicitly registered OPTIONS route", () => {
    const registry = new PluginHttpRegistry(() => true, {
      tokens: [AUTH_TOKEN],
      required: true,
    });
    const handler = jest.fn((_request: unknown, response: FakeResponse) => {
      response.statusCode = 204;
      response.end();
    });
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "options",
      path: "/runtime-feature/options",
      handler,
    });

    // An explicit `options` route is a real handler, not a CORS preflight, so
    // it must authenticate.
    const denied = fakeResponse();
    const deniedNext = jest.fn();
    registry.middleware(
      authRequest("/runtime-feature/options", "OPTIONS"),
      denied,
      deniedNext
    );
    expect(denied.status).toHaveBeenCalledWith(401);
    expect(denied.statusCode).toBe(401);
    expect(handler).not.toHaveBeenCalled();
    expect(deniedNext).not.toHaveBeenCalled();

    const allowed = fakeResponse();
    const allowedNext = jest.fn();
    registry.middleware(
      authRequest("/runtime-feature/options", "OPTIONS", bearerHeaders()),
      allowed,
      allowedNext
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(allowedNext).not.toHaveBeenCalled();
    expect(allowed.statusCode).toBe(204);
  });
});

describe("PluginHttpRegistry dynamic route descriptors (SAA-4384)", () => {
  it("serves a :param route only while enabled, populates decoded params, and unregisters on dispose", () => {
    let state: boolean | undefined = true;
    const registry = new PluginHttpRegistry(() => state);
    const seen: Array<Record<string, string>> = [];
    const handler = jest.fn((request: any, response: FakeResponse) => {
      seen.push(request.params);
      response.statusCode = 200;
      response.end(JSON.stringify(request.params));
    });
    const dispose = registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "post",
      path: "/runtime/:id/action",
      handler,
    });

    const enabled = request("/runtime/caf%C3%A9/action", "POST");
    const enabledResponse = fakeResponse();
    const enabledNext = jest.fn();
    registry.middleware(enabled, enabledResponse, enabledNext);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(enabledNext).not.toHaveBeenCalled();
    expect(seen[0]).toEqual({ id: "café" });
    expect(enabled.params).toEqual({ id: "café" });
    expect(enabledResponse.statusCode).toBe(200);
    expect(enabledResponse.body).toBe(JSON.stringify({ id: "café" }));

    // A disabled owning plugin answers 404 without invoking the handler.
    state = false;
    const disabled = fakeResponse();
    const disabledNext = jest.fn();
    registry.middleware(
      request("/runtime/other/action", "POST"),
      disabled,
      disabledNext
    );
    expect(handler).toHaveBeenCalledTimes(1);
    expect(disabledNext).not.toHaveBeenCalled();
    expect(disabled.status).toHaveBeenCalledWith(404);
    expect(disabled.statusCode).toBe(404);

    // Re-enabling serves again with no re-registration.
    state = true;
    const reEnabled = fakeResponse();
    const reEnabledNext = jest.fn();
    registry.middleware(
      request("/runtime/second/action", "POST"),
      reEnabled,
      reEnabledNext
    );
    expect(handler).toHaveBeenCalledTimes(2);
    expect(reEnabledNext).not.toHaveBeenCalled();
    expect(seen[1]).toEqual({ id: "second" });

    // Disposing removes the matcher; the request falls through to the router.
    dispose();
    const removed = fakeResponse();
    const removedNext = jest.fn();
    registry.middleware(
      request("/runtime/second/action", "POST"),
      removed,
      removedNext
    );
    expect(handler).toHaveBeenCalledTimes(2);
    expect(removedNext).toHaveBeenCalledTimes(1);
    expect(removed.status).not.toHaveBeenCalled();
    expect(() => dispose()).not.toThrow();
  });

  it("keeps exact routes on the exact-match table while a wildcard route matches a tail", () => {
    const registry = new PluginHttpRegistry(() => true);
    const exactHandler = jest.fn((_request: any, response: FakeResponse) => {
      response.statusCode = 200;
      response.end("exact");
    });
    const wildcardHandler = jest.fn((_request: any, response: FakeResponse) => {
      response.statusCode = 200;
      response.end("wildcard");
    });
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/runtime-feature/ping",
      handler: exactHandler,
    });
    registry.registerRoute(CONTROLLER_PLUGIN, {
      method: "get",
      path: "/assets/*",
      handler: wildcardHandler,
    });

    const exact = request("/runtime-feature/ping", "GET");
    const exactResponse = fakeResponse();
    const exactNext = jest.fn();
    registry.middleware(exact, exactResponse, exactNext);
    expect(exactHandler).toHaveBeenCalledTimes(1);
    expect(wildcardHandler).not.toHaveBeenCalled();
    expect(exactNext).not.toHaveBeenCalled();
    expect(exact.params).toBeUndefined();

    const wildcard = fakeResponse();
    const wildcardNext = jest.fn();
    registry.middleware(request("/assets/a/b.txt", "GET"), wildcard, wildcardNext);
    expect(wildcardHandler).toHaveBeenCalledTimes(1);
    expect(exactHandler).toHaveBeenCalledTimes(1);
    expect(wildcardNext).not.toHaveBeenCalled();
    expect(wildcard.statusCode).toBe(200);

    // A deeper path is not an exact match and does not match the tail route.
    const trailing = fakeResponse();
    const trailingNext = jest.fn();
    registry.middleware(
      request("/runtime-feature/ping/extra", "GET"),
      trailing,
      trailingNext
    );
    expect(exactHandler).toHaveBeenCalledTimes(1);
    expect(trailingNext).toHaveBeenCalledTimes(1);
    expect(trailing.status).not.toHaveBeenCalled();
  });
});
