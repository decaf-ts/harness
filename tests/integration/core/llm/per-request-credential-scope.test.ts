import "reflect-metadata";
import { inspect } from "node:util";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LlmCredentialError } from "../../../../src/backend/core/credentials";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  environmentPerRequestScopedCredentialResolver,
  environmentScopedCredentialResolver,
} from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { DEFAULT_ORGANIZATION_ID } from "../../../../src/backend/core/scoping/models";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
} from "@decaf-ts/for-testing";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import { afterEach, beforeEach, describe, vi } from "vitest";

const PROVIDER = "deepseek";
const MODEL = "deepseek-chat";
const BASE_URL = "https://api.deepseek.invalid";
const ORG_SECRET = "sk-org-default-secret";
const PROJECT_SECRET = "sk-project-secret";
const WORKSPACE_SECRET = "sk-workspace-secret";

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

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      messages.push(
        args
          .map((entry) =>
            typeof entry === "string"
              ? entry
              : inspect(entry, { depth: 6, breakLength: Infinity })
          )
          .join(" ")
      );
    })
  );
  return {
    messages,
    restore: () => spies.forEach((spy) => spy.mockRestore()),
  };
}

interface RecordedCall {
  url: string;
  init: RequestInit;
}

function sseResponse(): Response {
  return new Response("data: [DONE]\n\n", {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function recordingFetch(
  calls: RecordedCall[],
  delayMs = 0
): typeof fetch {
  return (async (url: string | URL | Request, init: RequestInit = {}) => {
    calls.push({ url: String(url), init });
    if (delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
    return sseResponse();
  }) as typeof fetch;
}

function authorization(call: RecordedCall): string | undefined {
  const headers = call.init.headers as Record<string, string> | undefined;
  return headers?.authorization;
}

function oneMessageRequest(credentialScope?: LlmRequest["credentialScope"]): LlmRequest {
  return {
    messages: [{ id: "user-1", role: "user", content: "hello" }],
    ...(credentialScope ? { credentialScope } : {}),
  };
}

const ENV = {
  ORG_SECRET,
  PROJECT_SECRET,
  WORKSPACE_SECRET,
};

describe("per-request LLM credential scope (DeepSeek provider + real scoping)", () => {
  const reporter = installReporter("integration-llm-per-request-scope");
  let unit: ScopingUnit;
  let bus: EventBus;
  let calls: RecordedCall[];

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-llm-per-request");
    bus = new EventBus();
    bus.clear();
    calls = [];
  });

  afterEach(async () => {
    bus.clear();
    await unit.dispose();
  });

  async function bootService(
    fetchImpl: typeof fetch = recordingFetch(calls)
  ): Promise<{
    service: InstanceType<typeof ChatCompletionsLlmService>;
    resolver: ReturnType<typeof environmentPerRequestScopedCredentialResolver>;
  }> {
    const fallback = environmentScopedCredentialResolver(
      unit.effective,
      { organizationId: DEFAULT_ORGANIZATION_ID },
      ENV
    );
    const resolver = environmentPerRequestScopedCredentialResolver(
      unit.effective,
      fallback,
      { organizationId: DEFAULT_ORGANIZATION_ID },
      ENV
    );
    const service = new ChatCompletionsLlmService();
    await service.boot({
      provider: PROVIDER,
      baseUrl: BASE_URL,
      apiKey: "${credential:LLM_KEY}",
      model: MODEL,
      credentialResolver: resolver,
      fetch: fetchImpl,
    });
    return { service, resolver };
  }

  async function seedScopedBindings(): Promise<{
    projectId: string;
    workspaceId: string;
  }> {
    const workspaceId = await unit.newWorkspace("Alpha");
    const project = await unit.projects.create({
      name: "Project",
      key: "PROJ",
      workspaceId,
    });
    await unit.credentials.create("organization", undefined, {
      key: "LLM_KEY",
      secretRef: "secretRef:ORG_SECRET",
    });
    await unit.credentials.create("workspace", workspaceId, {
      key: "LLM_KEY",
      secretRef: "secretRef:WORKSPACE_SECRET",
    });
    await unit.credentials.create("project", project.id, {
      key: "LLM_KEY",
      secretRef: "secretRef:PROJECT_SECRET",
    });
    return { projectId: project.id, workspaceId };
  }

  void itReportsOnFailure(
    "uses a project-scoped key for one request, keeps the boot key for unscoped requests, and never mutates the boot config",
    async () => {
      const { projectId } = await seedScopedBindings();
      const { service } = await bootService();
      const captured = captureConsole();

      try {
        const bootKey = service.config.apiKey;
        await service.stream(
          oneMessageRequest({ projectId }),
          () => undefined
        );
        await service.stream(oneMessageRequest(), () => undefined);
        await service.stream(
          oneMessageRequest({ projectId }),
          () => undefined
        );
        const configAfter = service.config.apiKey;
        const headers = calls.map(authorization);
        const logs = captured.messages.join("\n");

        const report = newReport();
        report.assertToBe(ORG_SECRET, bootKey, "boot config uses the org key");
        report.assertToEqual(
          [
            `Bearer ${PROJECT_SECRET}`,
            `Bearer ${ORG_SECRET}`,
            `Bearer ${PROJECT_SECRET}`,
          ],
          headers,
          "the scoped key is per-call and the unscoped key stays default"
        );
        report.assertToBe(
          ORG_SECRET,
          configAfter,
          "boot configuration is never mutated by a scoped request"
        );
        for (const [name, secret] of Object.entries(ENV)) {
          report.assertToBe(
            false,
            logs.includes(secret),
            `logs never contain ${name}`
          );
        }
        await submitReport(reporter, report, {
          data: { headers, bootKey, configAfter },
        });
      } finally {
        captured.restore();
      }
    }
  );

  void itReportsOnFailure(
    "isolates concurrent scoped and unscoped requests to their own keys",
    async () => {
      const { projectId } = await seedScopedBindings();
      const { service } = await bootService(
        recordingFetch(calls, 15)
      );

      const [scoped, unscoped] = await Promise.all([
        service.stream(oneMessageRequest({ projectId }), () => undefined),
        service.stream(oneMessageRequest(), () => undefined),
      ]);
      await service.stream(oneMessageRequest(), () => undefined);

      const headers = calls.map(authorization);
      const distinct = new Set(headers.slice(0, 2));
      const report = newReport();
      report.assertToBe(2, calls.length - 1, "two isolated calls plus one control");
      report.assertToBe(
        2,
        distinct.size,
        "the concurrent calls used two different keys"
      );
      report.assertToBe(
        true,
        distinct.has(`Bearer ${PROJECT_SECRET}`),
        "project-scoped key present"
      );
      report.assertToBe(
        true,
        distinct.has(`Bearer ${ORG_SECRET}`),
        "default-org key present"
      );
      report.assertToBe(
        `Bearer ${ORG_SECRET}`,
        headers[2],
        "the later unscoped request still uses the boot/default key"
      );
      report.assertToBe(true, !!scoped && !!unscoped, "both streams completed");
      await submitReport(reporter, report, { data: { headers } });
    }
  );

  void itReportsOnFailure(
    "selects the key of the folder's project for an explicit workspace scope",
    async () => {
      const { workspaceId } = await seedScopedBindings();
      const { service } = await bootService();

      await service.stream(
        oneMessageRequest({ workspaceId }),
        () => undefined
      );

      const report = newReport();
      report.assertToBe(
        `Bearer ${PROJECT_SECRET}`,
        authorization(calls[0]),
        "the key of the folder's project"
      );
      await submitReport(reporter, report, {
        data: { header: authorization(calls[0]) },
      });
    }
  );

  void itReportsOnFailure(
    "fails closed without an HTTP call when a scoped binding's secret cannot be resolved",
    async () => {
      const workspaceId = await unit.newWorkspace("Alpha");
      const project = await unit.projects.create({
        name: "Project",
        key: "PROJ",
        workspaceId,
      });
      await unit.credentials.create("organization", undefined, {
        key: "LLM_KEY",
        secretRef: "secretRef:ORG_SECRET",
      });
      await unit.credentials.create("project", project.id, {
        key: "LLM_KEY",
        secretRef: "secretRef:PROJECT_SECRET_MISSING",
      });
      const { service } = await bootService();
      const captured = captureConsole();

      try {
        const error = await rejection(
          service.stream(
            oneMessageRequest({ projectId: project.id }),
            () => undefined
          )
        );
        const logs = captured.messages.join("\n");

        const report = newReport();
        report.assertToBe(
          true,
          error instanceof LlmCredentialError,
          "a failed scoped resolution is an LlmCredentialError"
        );
        report.assertToBe(
          "CREDENTIAL_RESOLUTION_FAILED",
          (error as LlmCredentialError)?.credentialCode,
          "credential error code"
        );
        report.assertToBe(0, calls.length, "no HTTP request is issued");
        report.assertToBe(
          false,
          String((error as Error)?.message ?? "").includes(ORG_SECRET),
          "the default key is never substituted"
        );
        report.assertToBe(
          false,
          logs.includes(ORG_SECRET),
          "logs never contain the default key"
        );
        await submitReport(reporter, report, {
          data: { error: String((error as Error)?.message ?? "") },
        });
      } finally {
        captured.restore();
      }
    }
  );

  void itReportsOnFailure(
    "M1: a scoped request fails closed with CREDENTIAL_RESOLVER_MISSING when the resolver has no resolveScoped, with zero provider calls",
    async () => {
      const resolverWithoutScope = {
        async resolve(): Promise<string> {
          return "sk-boot-default-secret";
        },
      };
      const service = new ChatCompletionsLlmService();
      await service.boot({
        provider: PROVIDER,
        baseUrl: BASE_URL,
        apiKey: "${credential:LLM_KEY}",
        model: MODEL,
        credentialResolver: resolverWithoutScope,
        fetch: recordingFetch(calls),
      });
      const captured = captureConsole();

      try {
        const error = await rejection(
          service.stream(oneMessageRequest({ projectId: "project-1" }), () => undefined)
        );
        const logs = captured.messages.join("\n");

        const report = newReport();
        report.assertToBe(
          true,
          error instanceof LlmCredentialError,
          "a missing scoped path is an LlmCredentialError"
        );
        report.assertToBe(
          "CREDENTIAL_RESOLVER_MISSING",
          (error as LlmCredentialError)?.credentialCode,
          "credential error code is CREDENTIAL_RESOLVER_MISSING"
        );
        report.assertToBe(
          0,
          calls.length,
          "no provider call is issued and the boot key is never substituted"
        );
        report.assertToBe(
          false,
          logs.includes("sk-boot-default-secret"),
          "the boot key never reaches the logs"
        );
        await submitReport(reporter, report, {
          data: { error: String((error as Error)?.message ?? "") },
        });
      } finally {
        captured.restore();
      }
    }
  );

  void itReportsOnFailure(
    "fails closed for a different tenant instead of borrowing the default-org key",
    async () => {
      const { projectId } = await seedScopedBindings();
      const { service } = await bootService();
      const captured = captureConsole();

      try {
        const error = await rejection(
          service.stream(
            oneMessageRequest({
              organizationId: "other-tenant",
              projectId,
            }),
            () => undefined
          )
        );
        const logs = captured.messages.join("\n");

        const report = newReport();
        report.assertToBe(
          true,
          error instanceof LlmCredentialError,
          "cross-tenant unresolved is an LlmCredentialError"
        );
        report.assertToBe(0, calls.length, "no HTTP request is issued");
        report.assertToBe(
          false,
          String((error as Error)?.message ?? "").includes(ORG_SECRET),
          "the default tenant's key never crosses tenants"
        );
        report.assertToBe(
          false,
          logs.includes(ORG_SECRET),
          "logs never contain the default key"
        );
        await submitReport(reporter, report, {
          data: { error: String((error as Error)?.message ?? "") },
        });
      } finally {
        captured.restore();
      }
    }
  );
});
