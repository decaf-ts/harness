import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import {
  AgentLoopService,
  type LlmServiceLike,
} from "../../../../src/backend/core/agent/AgentLoopService";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { LlmChunkHandler } from "../../../../src/backend/core/llm/types";
import type { LlmRequest, LlmResponse } from "../../../../src/backend/core/llm/interfaces";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import { afterEach, beforeEach, describe } from "vitest";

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
    message: {
      id: "assistant-fixed",
      role: "assistant",
      content: text,
    },
    usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
    finishReason: "stop",
    logprobs: [],
  };
}

class RecordingLlm implements LlmServiceLike {
  readonly modelName = "fake-model";
  readonly requests: LlmRequest[] = [];

  async stream(
    request: LlmRequest,
    _onChunk: LlmChunkHandler
  ): Promise<LlmResponse> {
    this.requests.push(request);
    return response("threaded");
  }
}

describe("AgentLoopService per-request credential scope threading (RAM session log)", () => {
  const reporter = installReporter("integration-agent-credential-scope");

  let bus: EventBus;
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let loop: AgentLoopService;
  let llm: RecordingLlm;
  let adapterAlias: string;
  let sessionId: string;
  const disposers: Array<() => void> = [];

  beforeEach(async () => {
    bus = new EventBus();
    bus.clear();
    sessions = new SessionLogService();
    adapterAlias = `harness-agent-credential-${randomUUID()}`;
    await sessions.initialize({ adapter: "ram", alias: adapterAlias });
    new SystemPromptService();
    tools = new ToolRegistry();
    tools.configure({
      guardMode: "auto",
      workspaceRoot: process.cwd(),
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    new LlmSelector();
    loop = new AgentLoopService();
    llm = new RecordingLlm();
    const session = await sessions.createSession({
      title: "credential scope",
      model: "fake-model",
    });
    sessionId = session.sessionId;
  });

  afterEach(() => {
    while (disposers.length) {
      const dispose = disposers.pop();
      if (dispose) dispose();
    }
    bus.clear();
    Adapter.unregister(adapterAlias);
  });

  void itReportsOnFailure(
    "threads project/workspace/organization options into the request credential scope",
    async () => {
      const preStepRequests: LlmRequest[] = [];
      disposers.push(
        bus.register("agent/pre-step", "waterfall", (payload: any) => {
          preStepRequests.push(payload.request);
          return payload;
        })
      );
      const scope = {
        projectId: "project-1",
        workspaceId: "workspace-1",
        organizationId: "organization-1",
      };

      await loop.runTurn(sessionId, "thread the scope", {
        llm,
        model: "fake-model",
        ...scope,
      });

      const report = newReport();
      report.assertToEqual(
        [scope],
        preStepRequests.map((request) => request.credentialScope),
        "the initial pre-step request carries the scope"
      );
      report.assertToEqual(
        [scope],
        llm.requests.map((request) => request.credentialScope),
        "the streamed request carries the same scope"
      );
      await submitReport(reporter, report, {
        data: { scope: llm.requests[0]?.credentialScope },
      });
    }
  );

  void itReportsOnFailure(
    "keeps the credential scope after an agent/request handler rewrites the request",
    async () => {
      const preStepRequests: LlmRequest[] = [];
      disposers.push(
        bus.register("agent/pre-step", "waterfall", (payload: any) => {
          preStepRequests.push(payload.request);
          return payload;
        })
      );
      disposers.push(
        bus.register("agent/request", "waterfall", (request: LlmRequest) => ({
          ...request,
          messages: [],
          credentialScope: undefined,
        }))
      );
      const scope = {
        projectId: "project-2",
        workspaceId: "workspace-2",
        organizationId: "organization-2",
      };

      await loop.runTurn(sessionId, "survive the rewrite", {
        llm,
        model: "fake-model",
        ...scope,
      });

      const report = newReport();
      report.assertToEqual(
        [scope],
        preStepRequests.map((request) => request.credentialScope),
        "the initial request carries the scope"
      );
      report.assertToEqual(
        [scope],
        llm.requests.map((request) => request.credentialScope),
        "the rewritten request is re-stamped with the scope"
      );
      report.assertToEqual(
        [],
        llm.requests[0]?.messages ?? [],
        "the handler's rewrite is otherwise preserved"
      );
      await submitReport(reporter, report, {
        data: { scope: llm.requests[0]?.credentialScope },
      });
    }
  );

  void itReportsOnFailure(
    "omits the credential scope when no project/workspace/organization is supplied",
    async () => {
      await loop.runTurn(sessionId, "unscoped turn", {
        llm,
        model: "fake-model",
      });

      const report = newReport();
      report.assertToBe(
        undefined,
        llm.requests[0]?.credentialScope,
        "no request scope preserves the default-org path"
      );
      await submitReport(reporter, report, {
        data: { request: llm.requests[0]?.credentialScope },
      });
    }
  );
});
