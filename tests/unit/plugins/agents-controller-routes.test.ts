/**
 * @module harness/tests/unit/plugins/agents-controller-routes.test
 * @summary The fixed `/agents` routes (`rules`, `settings`, `tools`) answer as themselves when
 * the agent controller is mounted before them: a literal segment beats `:id`, whatever the
 * order the controllers were registered in.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PluginHttpRegistry } from "../../../src/backend/plugins/PluginHttpRegistry";
import { AgentsController } from "../../../plugins/agents/src/backend/agents.controller";
import { AgentsRulesController } from "../../../plugins/agents/src/backend/rules.controller";
import { AgentsSettingsController } from "../../../plugins/agents/src/backend/settings.controller";

const OWNER = "@decaf-ts/harness-agents";

interface FakeResponse {
  statusCode: number;
  headersSent: boolean;
  headers: Record<string, string>;
  body?: unknown;
  ended: boolean;
  status: (code: number) => FakeResponse;
  setHeader: (key: string, value: string) => FakeResponse;
  json: (body: unknown) => FakeResponse;
  end: (body?: unknown) => FakeResponse;
}

function fakeResponse(): FakeResponse {
  const response: FakeResponse = {
    statusCode: 200,
    headersSent: false,
    headers: {},
    ended: false,
    status: (code) => {
      response.statusCode = code;
      return response;
    },
    setHeader: (key, value) => {
      response.headers[key] = value;
      return response;
    },
    json: (body) => {
      response.body = body;
      response.ended = true;
      return response;
    },
    end: (body) => {
      if (typeof body !== "undefined") response.body = body;
      response.ended = true;
      return response;
    },
  };
  return response;
}

function request(method: string, url: string, body?: unknown) {
  return {
    method,
    url,
    headers: {},
    params: {},
    query: {},
    body,
  };
}

async function dispatch(
  registry: PluginHttpRegistry,
  method: string,
  url: string,
  body?: unknown
): Promise<{ response: FakeResponse; next: ReturnType<typeof vi.fn> }> {
  const response = fakeResponse();
  const next = vi.fn();
  registry.middleware(request(method, url, body), response as never, next);
  for (let turn = 0; turn < 200; turn += 1) {
    if (response.ended || next.mock.calls.length > 0) break;
    await new Promise((resolve) => setImmediate(resolve));
  }
  return { response, next };
}

interface Stubs {
  profiles: Record<string, ReturnType<typeof vi.fn>>;
  rules: Record<string, ReturnType<typeof vi.fn>>;
  settings: Record<string, ReturnType<typeof vi.fn>>;
  tools: { list: ReturnType<typeof vi.fn> };
}

function stubServices(): Stubs {
  const stubs: Stubs = {
    profiles: {
      list: vi.fn(async () => []),
      getStored: vi.fn(async (id: string) => {
        throw new Error(`Agent "${id}" was not found`);
      }),
      create: vi.fn(async () => ({ id: "created" })),
      update: vi.fn(async (id: string) => ({ id })),
      remove: vi.fn(async () => undefined),
      publish: vi.fn(async () => ({ revision: 1 })),
      versionsOf: vi.fn(async () => []),
      getVersion: vi.fn(async () => ({ revision: 1, snapshot: {} })),
      restore: vi.fn(async () => ({ id: "restored" })),
      testBench: vi.fn(async () => ({ answer: "ok" })),
    },
    rules: {
      list: vi.fn(async () => [{ id: "ask-user" }]),
      create: vi.fn(async () => ({ id: "created" })),
      update: vi.fn(async (id: string) => ({ id })),
      restore: vi.fn(async (id: string) => ({ id })),
      remove: vi.fn(async (id: string) => ({ id, removed: true })),
    },
    settings: {
      get: vi.fn(async () => ({ questionCardOnQuestion: true })),
      update: vi.fn(async () => ({ questionCardOnQuestion: true })),
    },
    tools: { list: vi.fn(() => []) },
  };
  vi.spyOn(Service, "get").mockImplementation(((key: string) => {
    if (key === "harness-agent-profiles") return stubs.profiles;
    if (key === "harness-agents-rules") return stubs.rules;
    if (key === "harness-agents-settings") return stubs.settings;
    if (key === "harness-tools") return stubs.tools;
    throw new Error(`unexpected service ${key}`);
  }) as never);
  return stubs;
}

function registryWithControllersInReverseOrder(): PluginHttpRegistry {
  const registry = new PluginHttpRegistry(() => true);
  registry.setResolver((token) => (token === DecafRequestContext ? {} : undefined));
  // The agent controller first, as an older or mixed registration could mount it: the fixed
  // routes must still answer as themselves.
  registry.mountController(OWNER, AgentsController, { surface: "controller" });
  registry.mountController(OWNER, AgentsRulesController, { surface: "controller" });
  registry.mountController(OWNER, AgentsSettingsController, { surface: "controller" });
  return registry;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("PluginHttpRegistry controller routes: the fixed /agents routes beat :id", () => {
  it("GET /agents/rules reaches the rules list even when the agent controller is mounted first", async () => {
    const stubs = stubServices();
    const registry = registryWithControllersInReverseOrder();

    const { response, next } = await dispatch(registry, "GET", "/agents/rules");

    expect(next).not.toHaveBeenCalled();
    expect(stubs.profiles.getStored).not.toHaveBeenCalled();
    expect(stubs.rules.list).toHaveBeenCalledTimes(1);
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual([{ id: "ask-user" }]);
  });

  it("every rules route answers as itself, never as an agent id", async () => {
    const stubs = stubServices();
    const registry = registryWithControllersInReverseOrder();

    const created = await dispatch(registry, "POST", "/agents/rules", {
      name: "Rule",
      text: "Text",
    });
    expect(created.next).not.toHaveBeenCalled();
    expect(stubs.rules.create).toHaveBeenCalledTimes(1);
    expect(stubs.profiles.create).not.toHaveBeenCalled();

    const patched = await dispatch(registry, "PATCH", "/agents/rules/ask-user", {
      name: "Rule",
    });
    expect(patched.next).not.toHaveBeenCalled();
    expect(stubs.rules.update).toHaveBeenCalledWith("ask-user", { name: "Rule" }, expect.anything());
    expect(stubs.profiles.update).not.toHaveBeenCalled();

    const restored = await dispatch(registry, "POST", "/agents/rules/ask-user/restore", {});
    expect(restored.next).not.toHaveBeenCalled();
    expect(stubs.rules.restore).toHaveBeenCalledWith("ask-user", expect.anything());
    expect(stubs.profiles.restore).not.toHaveBeenCalled();

    const removed = await dispatch(registry, "DELETE", "/agents/rules/ask-user");
    expect(removed.next).not.toHaveBeenCalled();
    expect(stubs.rules.remove).toHaveBeenCalledWith("ask-user", expect.anything());
    expect(stubs.profiles.remove).not.toHaveBeenCalled();
  });

  it("GET and PUT /agents/settings and GET /agents/tools answer as themselves", async () => {
    const stubs = stubServices();
    const registry = registryWithControllersInReverseOrder();

    const read = await dispatch(registry, "GET", "/agents/settings");
    expect(read.next).not.toHaveBeenCalled();
    expect(stubs.settings.get).toHaveBeenCalledTimes(1);
    expect(stubs.profiles.getStored).not.toHaveBeenCalled();

    const saved = await dispatch(registry, "PUT", "/agents/settings", {
      questionCardOnQuestion: false,
    });
    expect(saved.next).not.toHaveBeenCalled();
    expect(stubs.settings.update).toHaveBeenCalledTimes(1);
    expect(stubs.profiles.update).not.toHaveBeenCalled();

    const tools = await dispatch(registry, "GET", "/agents/tools");
    expect(tools.next).not.toHaveBeenCalled();
    expect(stubs.tools.list).toHaveBeenCalledTimes(1);
    expect(stubs.profiles.getStored).not.toHaveBeenCalled();
  });

  it("the agent routes by id still reach the agent controller", async () => {
    const stubs = stubServices();
    const registry = registryWithControllersInReverseOrder();

    await dispatch(registry, "GET", "/agents/agent-1");
    expect(stubs.profiles.getStored).toHaveBeenCalledWith("agent-1", expect.anything());

    await dispatch(registry, "PATCH", "/agents/agent-1", { name: "Edited" });
    expect(stubs.profiles.update).toHaveBeenCalledWith(
      "agent-1",
      { name: "Edited" },
      expect.anything()
    );

    await dispatch(registry, "POST", "/agents/agent-1/versions/1/restore", {});
    expect(stubs.profiles.getVersion).toHaveBeenCalledWith("agent-1", 1, expect.anything());
    expect(stubs.profiles.restore).toHaveBeenCalledWith("agent-1", 1, expect.anything());
  });
});
