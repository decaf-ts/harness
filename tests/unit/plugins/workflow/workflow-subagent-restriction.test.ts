import "reflect-metadata";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { WorkflowValidationError } from "../../../../plugins/workflow/src/shared/errors";
import { WorkflowSubagentService } from "../../../../plugins/workflow/src/backend/services/WorkflowSubagentService";
import { describe, it, expect } from "vitest";

class RecordingSessions {
  readonly createCalls: Array<Record<string, any>> = [];
  readonly appendCalls: Array<Record<string, any>> = [];

  async createSession(input: Record<string, any>): Promise<Record<string, any>> {
    this.createCalls.push(input);
    return { ...input };
  }

  async append(
    sessionId: string,
    type: string,
    payload: Record<string, any>
  ): Promise<Record<string, any>> {
    this.appendCalls.push({ sessionId, type, payload });
    return { sessionId, type, payload };
  }
}

class FakePreferences {
  constructor(public restrict: boolean) {}

  async get(): Promise<Record<string, any>> {
    return { restrictSubagentModels: this.restrict, checkpoint: {} };
  }

  async update(): Promise<Record<string, any>> {
    return this.get();
  }
}

interface Route {
  provider?: string;
  model?: string;
}

function fakeRoles(routes: Route[]): { snapshot(): Promise<Record<string, any>> } {
  return {
    async snapshot(): Promise<Record<string, any>> {
      return {
        roles: [
          { key: "lead", routes },
          { key: "engineer", routes: [] },
        ],
      };
    },
  };
}

function buildService(options: {
  restrict: boolean;
  routes: Route[];
  provider?: string;
  model?: string;
}): {
  service: WorkflowSubagentService;
  sessions: RecordingSessions;
  preferences: FakePreferences;
} {
  const sessions = new RecordingSessions();
  const preferences = new FakePreferences(options.restrict);
  const llm = {
    provider: options.provider ?? "mock",
    modelName: options.model ?? "mock-model",
    async ensureReady(): Promise<void> {
      return undefined;
    },
  };
  const readonly = {
    isReadonly: () => false,
    markReadonly: () => undefined,
    restrictedToolNames: () => [] as string[],
  };
  const agents = {
    async runTurn(): Promise<Record<string, any>> {
      return {
        response: { message: { role: "assistant", content: "child done" } },
        finishReason: "stop",
        steps: 1,
        cancelled: false,
      };
    },
  };
  const reasoning = {
    set: () => undefined,
    clear: () => undefined,
    reasoningFor: () => undefined,
  };

  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  const cached = registry.cache[Symbol.for("harness-workflow-subagents")];
  if (cached) cached.instance = undefined;

  const service = new WorkflowSubagentService();
  const injected = service as unknown as Record<string, unknown>;
  injected.sessions = sessions;
  injected.preferences = preferences;
  injected.roles = fakeRoles(options.routes);
  injected.llm = llm;
  injected.readonly = readonly;
  injected.agents = agents;
  injected.reasoning = reasoning;
  return { service, sessions, preferences };
}

describe("WorkflowSubagentService model restriction", () => {
  it("reports an active restriction from preferences", async () => {
    const on = buildService({ restrict: true, routes: [] });
    await expect(on.service.restrictsSubagentModels("parent")).resolves.toBe(
      true
    );
  });

  it("reports no restriction when preferences allow it", async () => {
    const off = buildService({ restrict: false, routes: [] });
    await expect(off.service.restrictsSubagentModels("parent")).resolves.toBe(
      false
    );
  });

  it("rejects an explicit route that is not configured while the restriction is on", async () => {
    const { service, sessions } = buildService({
      restrict: true,
      routes: [{ provider: "mock", model: "mock-model" }],
    });

    const error = await service
      .delegate("parent-session", {
        description: "unconfigured child",
        prompt: "do work",
        provider: "mock",
        model: "unknown-model",
      })
      .catch((failure: unknown) => failure);

    expect(error).toBeInstanceOf(WorkflowValidationError);
    expect((error as Error).message).toContain("not configured");
    expect(sessions.createCalls).toHaveLength(0);
  });

  it("allows an explicit route that is declared in the role catalog", async () => {
    const { service } = buildService({
      restrict: true,
      routes: [{ provider: "mock", model: "mock-model" }],
    });

    const result = await service.delegate("parent-session", {
      description: "configured child",
      prompt: "do work",
      provider: "mock",
      model: "mock-model",
    });

    expect(result.route).toEqual({ provider: "mock", model: "mock-model" });
    expect(result.content).toBe("child done");
  });

  it("inherits the parent route when provider and model are omitted, even under restriction", async () => {
    const { service } = buildService({
      restrict: true,
      routes: [],
    });

    const result = await service.delegate("parent-session", {
      description: "inherited child",
      prompt: "do work",
    });

    expect(result.route).toEqual({ provider: "mock", model: "mock-model" });
  });

  it("allows an arbitrary active-provider route when the restriction is off", async () => {
    const { service } = buildService({
      restrict: false,
      routes: [{ provider: "mock", model: "mock-model" }],
    });

    const result = await service.delegate("parent-session", {
      description: "unrestricted child",
      prompt: "do work",
      provider: "mock",
      model: "some-other-model",
    });

    expect(result.route).toEqual({
      provider: "mock",
      model: "some-other-model",
    });
  });

  it("rejects a provider other than the active harness provider", async () => {
    const { service } = buildService({ restrict: false, routes: [] });
    await expect(
      service.delegate("parent-session", {
        description: "wrong provider",
        prompt: "do work",
        provider: "deepseek",
        model: "deepseek-chat",
      })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });

  it("requires provider and model together or both omitted", async () => {
    const { service } = buildService({ restrict: false, routes: [] });
    await expect(
      service.delegate("parent-session", {
        description: "half route",
        prompt: "do work",
        provider: "mock",
      })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });
});
