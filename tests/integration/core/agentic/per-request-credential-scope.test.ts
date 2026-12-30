import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter, Service } from "@decaf-ts/core";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { AgenticRunService } from "../../../../src/backend/core/agentic/AgenticRunService";
import type { AgentTurnOptions } from "../../../../src/backend/core/agent/AgentLoopService";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/LlmService";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { afterEach, beforeEach, describe, vi } from "vitest";
import { HarnessError } from "../../../../src/shared/errors";

function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

function newReport(): ReportExpect {
  return new ReportExpect();
}

async function submitReport(
  reporter: TestReporter,
  report: ReportExpect,
  response: Record<string, any> = { status: 200, data: {} }
): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(reporter, report, response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

function response(text: string): LlmResponse {
  return {
    message: { id: `assistant-${text}`, role: "assistant", content: text },
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    finishReason: "stop",
    logprobs: [],
  };
}

function profile(id: string, name: string): AgentProfileView {
  return {
    id,
    name,
    persona: `${name} persona`,
    model: "fake-model",
    tools: [],
    settings: {},
    revision: 1,
    createdAt: 1,
    updatedAt: 1,
  };
}

interface CapturedTurn {
  sessionId: string;
  options: AgentTurnOptions;
}

describe("AgenticRunService per-request credential scope (RAM session log)", () => {
  const reporter = installReporter("integration-agentic-credential-scope");
  let sessions: SessionLogService;
  let service: AgenticRunService;
  let adapterAlias: string;
  let captured: CapturedTurn[];
  let registeredTools: any[];

  beforeEach(async () => {
    sessions = new SessionLogService();
    adapterAlias = `harness-agentic-credential-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    captured = [];
    registeredTools = [];

    const getProfile = async (id: string): Promise<AgentProfileView> => {
      if (id === "root-profile") return profile(id, "Root");
      if (id === "child-profile") return profile(id, "Child");
      throw new Error(`unexpected profile ${id}`);
    };
    const runtimeOfProfile = (view: AgentProfileView) => ({
      agentId: view.id,
      name: view.name,
      ...(view.description ? { description: view.description } : {}),
      ...(view.persona ? { persona: view.persona } : {}),
      settings: view.settings,
      revision: view.revision,
      systemPrompt: view.persona ?? "",
      route: {
        provider: (view as any).provider ?? "mock",
        model: view.model ?? "fake-model",
      },
      reserves: [],
      toolsMode: "only",
      tools: view.tools ?? [],
      skills: [],
      useMemory: false,
      projectInstructions: false,
    });
    const profiles = {
      async get(id: string) {
        return getProfile(id);
      },
      async runtimeForRun(id: string) {
        return runtimeOfProfile(await getProfile(id));
      },
    };
    const tools = {
      register(tool: any) {
        registeredTools.push(tool);
        return () => {
          const index = registeredTools.indexOf(tool);
          if (index >= 0) registeredTools.splice(index, 1);
        };
      },
    };
    const llm = {
      modelName: "fake-model",
      async stream(_request: LlmRequest): Promise<LlmResponse> {
        return response("unused");
      },
    };
    const hierarchies = {
      async resolve() {
        return undefined;
      },
      async resolveByRoot() {
        return undefined;
      },
    };
    const agents = {
      async runTurn(
        sessionId: string,
        _prompt: string,
        options: AgentTurnOptions = {}
      ) {
        captured.push({ sessionId, options: { ...options } });
        const delegateName = (options.toolNames ?? []).find((name) =>
          name.startsWith("agent_delegate_")
        );
        if (delegateName) {
          const tool = registeredTools.find(
            (entry) => entry.name === delegateName
          );
          await tool.execute(
            { agent: "child-profile", prompt: "child work" },
            {
              sessionId,
              workspaceRoot: process.cwd(),
              workingDirectory: process.cwd(),
            }
          );
        }
        return { response: response("turn complete") };
      },
    };

    service = new AgenticRunService();
    service.initialize({
      llm: llm as any,
      sessions,
      agents: agents as any,
      profiles: profiles as any,
      hierarchies: hierarchies as any,
      workspaces: {
        async requireRoot(workspaceId: string) {
          return workspaceId;
        },
      } as any,
      tools: tools as any,
      maxDepth: 1,
    });
  });

  afterEach(() => {
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "forwards the run's credential scope to the root and delegated turns",
    async () => {
      const scope = {
        projectId: "project-1",
        workspaceId: "workspace-1",
        organizationId: "organization-1",
      };

      const view = await service.start({
        rootAgentId: "root-profile",
        prompt: "orchestrate",
        childAgentIds: ["child-profile"],
        ...scope,
        wait: true,
        budget: { maxDepth: 1 },
      });

      const report = newReport();
      report.assertToBe("done", view.status, "run completed");
      report.assertToBeGreaterThanOrEqual(
        2,
        captured.length,
        "root and delegated turns ran"
      );
      report.assertToEqual(
        captured.map(() => scope),
        captured.map((entry) => ({
          projectId: entry.options.projectId,
          workspaceId: entry.options.workspaceId,
          organizationId: entry.options.organizationId,
        })),
        "every turn carries the run's credential scope"
      );
      report.assertToBe(
        false,
        captured.some((entry) => entry.sessionId === ""),
        "each turn has a session id"
      );
      await submitReport(reporter, report, {
        data: {
          status: view.status,
          scopes: captured.map((entry) => ({
            projectId: entry.options.projectId,
            workspaceId: entry.options.workspaceId,
            organizationId: entry.options.organizationId,
          })),
        },
      });
    }
  );

  void itReportsOnFailure(
    "leaves the turn credential scope unset when the run carries no scope",
    async () => {
      const view = await service.start({
        rootAgentId: "root-profile",
        prompt: "orchestrate",
        childAgentIds: ["child-profile"],
        wait: true,
        budget: { maxDepth: 1 },
      });

      const report = newReport();
      report.assertToBe("done", view.status, "run completed");
      report.assertToBeGreaterThanOrEqual(
        2,
        captured.length,
        "root and delegated turns ran"
      );
      report.assertToEqual(
        captured.map(() => ({
          projectId: undefined,
          workspaceId: undefined,
          organizationId: undefined,
        })),
        captured.map((entry) => ({
          projectId: entry.options.projectId,
          workspaceId: entry.options.workspaceId,
          organizationId: entry.options.organizationId,
        })),
        "no run scope keeps the default-org credential path"
      );
      await submitReport(reporter, report, {
        data: { status: view.status },
      });
    }
  );

  void itReportsOnFailure(
    "refuses the run when the project lookup fails with a non-not-found error",
    async () => {
      const failure = new HarnessError("storage busy", "StorageBusy", 503);
      const original = Service.get.bind(Service);
      const spy = vi.spyOn(Service, "get").mockImplementation(((key: string) => {
        if (key === "harness-projects") {
          return {
            async stopped() {
              throw failure;
            },
            async get() {
              throw failure;
            },
          };
        }
        return original(key as never);
      }) as typeof Service.get);

      try {
        const error = await service
          .start({
            rootAgentId: "root-profile",
            prompt: "orchestrate",
            projectId: "project-1",
            wait: true,
            budget: { maxDepth: 1 },
          })
          .then(
            () => undefined,
            (caught: unknown) => caught
          );
        const report = newReport();
        report.assertToBe(failure, error, "the project read error propagates");
        report.assertToBe(0, captured.length, "no turn starts");
        await submitReport(reporter, report, {
          data: { error: error instanceof Error ? error.message : String(error) },
        });
      } finally {
        spy.mockRestore();
      }
    }
  );
});
