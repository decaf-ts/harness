import "reflect-metadata";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  installReporter,
  newReport,
  removeDir,
  sleep,
  submitReport,
  waitFor,
} from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibQuestionsService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, afterEach, beforeAll, describe, vi } from "vitest";

const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";
const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-terminal-approval-identity-")
);

const AUTH_ENV_KEYS = [
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS__APPROVAL__ACTOR",
  "HARNESS__APPROVAL__NONCE_TTL_MS",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
];
const previousAuthEnv = new Map(
  AUTH_ENV_KEYS.map((name) => [name, process.env[name]])
);
const previousApprovalTimeout = process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
for (const name of AUTH_ENV_KEYS) delete process.env[name];

const APPROVAL_TOKEN = "saa-4878-identity-approval-token";
const APPROVAL_ACTOR = "saa-4878-identity-human";
const DESKTOP_SECRET = "saa-4878-identity-desktop-secret";
const STATIC_HEADERS = { "x-harness-approval-token": APPROVAL_TOKEN };
const DESKTOP_HEADERS = { "x-harness-desktop-secret": DESKTOP_SECRET };
const INVALID_TOKEN_HEADERS = {
  "x-harness-approval-token": "saa-4878-invalid-token",
};

delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface ProbeTool {
  name: string;
  description: string;
  parameters: Record<string, any>;
  requiresApproval: boolean;
  calls: number;
  definition(): Record<string, any>;
  execute(args: Record<string, any>): Promise<{ content: string }>;
}

function probeTool(name = "probe_identity_tool"): ProbeTool {
  return {
    name,
    description: "Requires interactive approval",
    parameters: { type: "object", additionalProperties: true },
    requiresApproval: true,
    calls: 0,
    definition() {
      return {
        name: this.name,
        description: this.description,
        parameters: this.parameters,
        requiresApproval: true,
      };
    },
    async execute() {
      this.calls += 1;
      return { content: "probe-ran" };
    },
  };
}

function clearApprovalEnv(): void {
  for (const name of AUTH_ENV_KEYS) delete process.env[name];
}

function configureStaticCredential(): void {
  clearApprovalEnv();
  process.env.HARNESS__APPROVAL__TOKEN = APPROVAL_TOKEN;
  process.env.HARNESS__APPROVAL__ACTOR = APPROVAL_ACTOR;
}

function configureDesktopSecret(
  key: "HARNESS__HOST__DESKTOP_SECRET" | "HARNESS__HOST__DESKTOP__SECRET" =
    "HARNESS__HOST__DESKTOP_SECRET"
): void {
  clearApprovalEnv();
  process.env.HARNESS__APPROVAL__ACTOR = APPROVAL_ACTOR;
  process.env[key] = DESKTOP_SECRET;
}

describe("harness server integration: terminal approval identity remediation (SAA-4878)", () => {
  const reporter = installReporter(
    "integration-server-terminal-approval-identity"
  );
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let registry: LibToolRegistry;
  let probe: ProbeTool;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4878-terminal-approval-identity" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [TERMINAL_PLUGIN],
    });
    baseUrl = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
    probe = probeTool();
    registry.register(probe);
  });

  afterEach(() => {
    clearApprovalEnv();
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    for (const name of AUTH_ENV_KEYS) {
      const value = previousAuthEnv.get(name);
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (previousApprovalTimeout === undefined) {
      delete process.env.TERMINAL__APPROVAL__TIMEOUT_MS;
    } else {
      process.env.TERMINAL__APPROVAL__TIMEOUT_MS = previousApprovalTimeout;
    }
  });

  async function createSession(title: string): Promise<string> {
    const session = await postJson<Record<string, any>>(
      `${baseUrl}/sessions`,
      { title }
    );
    if (session.status !== 201) {
      throw new Error(
        `Session creation failed with ${session.status}: ${session.text}`
      );
    }
    return String(session.body.sessionId);
  }

  async function pendingApproval(
    sessionId: string
  ): Promise<Record<string, any>> {
    const rows = await waitFor(
      async () =>
        (
          await request<Array<Record<string, any>>>(
            `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
          )
        ).body,
      (body) =>
        Array.isArray(body) &&
        body.some((row) => row.kind === "approval"),
      8000
    );
    return rows.find((row) => row.kind === "approval")!;
  }

  async function pendingQuestion(
    sessionId: string
  ): Promise<Record<string, any>> {
    const rows = await waitFor(
      async () =>
        (
          await request<Array<Record<string, any>>>(
            `${baseUrl}/terminal/interactions?sessionId=${sessionId}`
          )
        ).body,
      (body) =>
        Array.isArray(body) &&
        body.some((row) => row.kind === "question"),
      8000
    );
    return rows.find((row) => row.kind === "question")!;
  }

  async function startApproval(title: string, callId: string) {
    const sessionId = await createSession(title);
    const execution = registry.execute(sessionId, [
      { id: callId, name: probe.name, args: {} },
    ]);
    const interaction = await pendingApproval(sessionId);
    return { sessionId, interaction, execution };
  }

  async function readSnapshot(
    id: string
  ): Promise<Record<string, any>> {
    return (
      await request<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${id}`
      )
    ).body;
  }

  async function decisionEvent(
    sessionId: string,
    interactionId: string
  ): Promise<Record<string, any> | undefined> {
    const events = await request<Array<Record<string, any>>>(
      `${baseUrl}/sessions/${sessionId}/events`
    );
    return events.body.find(
      (event) =>
        event.type === "terminal/decision" &&
        event.payload?.interaction?.id === interactionId
    );
  }

  void itReportsOnFailure(
    "STEP 1 - unauthenticated approval answer returns 401 and never runs the tool",
    async () => {
      const report = newReport();
      // A configured credential is what makes an anonymous answer a refusal.
      configureStaticCredential();
      const callsBefore = probe.calls;
      const { interaction, execution } = await startApproval(
        "identity unauthenticated answer",
        "identity-unauth-answer"
      );

      const denied = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
        { answer: { approved: true } }
      );
      report.assertToBe(401, denied.status, "unauthenticated answer status");
      report.assertToBe(
        "pending",
        (await readSnapshot(interaction.id)).status,
        "approval remains pending"
      );
      report.assertToBe(callsBefore, probe.calls, "tool body never executed");

      configureStaticCredential();
      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/cancel`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, cancelled.status, "cleanup cancel status");
      report.assertToBe("cancelled", cancelled.body.status, "cleanup cancelled");
      const [result] = await execution;
      report.assertToBe(true, result.isError, "cancelled call is an error");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "cancel denial code"
      );
      report.assertToBe(
        callsBefore,
        probe.calls,
        "tool body still never executed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          interactionId: interaction.id,
          denied: denied.body,
          cancelled: cancelled.body,
          result,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - invalid credential, expired nonce, and reused nonce return 401 without running the tool",
    async () => {
      const report = newReport();
      configureStaticCredential();
      const callsBefore = probe.calls;

      const invalidCase = await startApproval(
        "identity invalid credential",
        "identity-invalid-credential"
      );
      const invalid = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${invalidCase.interaction.id}/answer`,
        { answer: { approved: true } },
        INVALID_TOKEN_HEADERS
      );
      report.assertToBe(401, invalid.status, "invalid credential status");
      report.assertToBe(
        "pending",
        (await readSnapshot(invalidCase.interaction.id)).status,
        "invalid credential leaves approval pending"
      );
      report.assertToBe(callsBefore, probe.calls, "invalid credential never runs tool");
      const invalidCancel = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${invalidCase.interaction.id}/cancel`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, invalidCancel.status, "invalid case cleanup status");
      const [invalidResult] = await invalidCase.execution;
      report.assertToBe(true, invalidResult.isError, "invalid case cleanup denied");
      report.assertToBe(callsBefore, probe.calls, "tool still never ran after invalid case");

      process.env.HARNESS__APPROVAL__NONCE_TTL_MS = "40";
      const expiredCase = await startApproval(
        "identity expired nonce",
        "identity-expired-nonce"
      );
      const issued = await postJson<Record<string, any>>(
        `${baseUrl}/approvals/session`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, issued.status, "expired nonce issued");
      report.assertToBe(APPROVAL_ACTOR, issued.body.actor, "issued nonce actor");
      const nonceHeaders = {
        "x-harness-approval-token": String(issued.body.token),
      };
      await sleep(140);
      const expired = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${expiredCase.interaction.id}/answer`,
        { answer: { approved: true } },
        nonceHeaders
      );
      report.assertToBe(401, expired.status, "expired nonce status");
      report.assertToBe(
        "pending",
        (await readSnapshot(expiredCase.interaction.id)).status,
        "expired nonce leaves approval pending"
      );
      report.assertToBe(callsBefore, probe.calls, "expired nonce never runs tool");
      delete process.env.HARNESS__APPROVAL__NONCE_TTL_MS;
      const expiredCancel = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${expiredCase.interaction.id}/cancel`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, expiredCancel.status, "expired case cleanup status");
      const [expiredResult] = await expiredCase.execution;
      report.assertToBe(true, expiredResult.isError, "expired case cleanup denied");
      report.assertToBe(callsBefore, probe.calls, "tool still never ran after expired case");

      const reuseCase = await startApproval(
        "identity reused nonce",
        "identity-reused-nonce"
      );
      const reuseIssued = await postJson<Record<string, any>>(
        `${baseUrl}/approvals/session`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, reuseIssued.status, "reuse nonce issued");
      const reuseHeaders = {
        "x-harness-approval-token": String(reuseIssued.body.token),
      };
      const consumed = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${reuseCase.interaction.id}/answer`,
        { answer: { approved: false } },
        reuseHeaders
      );
      report.assertToBe(201, consumed.status, "first nonce use succeeds");
      report.assertToBe("rejected", consumed.body.status, "first nonce use rejected");
      const [consumedResult] = await reuseCase.execution;
      report.assertToBe(true, consumedResult.isError, "rejected tool call is an error");
      report.assertToBe(callsBefore, probe.calls, "rejected tool never ran");

      const replayCase = await startApproval(
        "identity reused nonce replay",
        "identity-reused-nonce-replay"
      );
      const replay = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${replayCase.interaction.id}/answer`,
        { answer: { approved: true } },
        reuseHeaders
      );
      report.assertToBe(401, replay.status, "reused nonce status");
      report.assertToBe(
        "pending",
        (await readSnapshot(replayCase.interaction.id)).status,
        "reused nonce leaves approval pending"
      );
      report.assertToBe(callsBefore, probe.calls, "reused nonce never runs tool");
      const replayCancel = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${replayCase.interaction.id}/cancel`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, replayCancel.status, "replay cleanup status");
      const [replayResult] = await replayCase.execution;
      report.assertToBe(true, replayResult.isError, "replay cleanup denied");
      report.assertToBe(callsBefore, probe.calls, "tool still never ran after replay case");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          invalid: invalid.body,
          expired: expired.body,
          replay: replay.body,
          results: [invalidResult, expiredResult, consumedResult, replayResult],
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - spoofed body identity fields are ignored and the stored answer is sanitized",
    async () => {
      const report = newReport();
      configureStaticCredential();
      const callsBefore = probe.calls;
      const { sessionId, interaction, execution } = await startApproval(
        "identity spoofed body",
        "identity-spoofed-answer"
      );

      const approved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/answer`,
        {
          actor: "spoofed-top-actor",
          approvedBy: "spoofed-top-approved-by",
          credentialSource: "spoofed-top-source",
          answer: {
            approved: true,
            actor: "spoofed-answer-actor",
            approvedBy: "spoofed-answer-approved-by",
            credentialSource: "spoofed-answer-source",
          },
        },
        STATIC_HEADERS
      );
      report.assertToBe(201, approved.status, "spoofed answer accepted");
      report.assertToBe("approved", approved.body.status, "spoofed answer settled");
      report.assertToBe(
        APPROVAL_ACTOR,
        approved.body.actor,
        "snapshot actor is server-derived"
      );
      report.assertToBe(
        "approval-token",
        approved.body.credentialSource,
        "snapshot credential source is server-derived"
      );
      report.assertToEqual(
        { approved: true },
        approved.body.answer,
        "stored answer is only the approved boolean"
      );
      report.assertToBe(
        false,
        JSON.stringify(approved.body).includes("spoofed"),
        "spoofed fields never reach the snapshot"
      );

      const [result] = await execution;
      report.assertToBe(false, result.isError, "approved tool ran");
      report.assertToBe(callsBefore + 1, probe.calls, "tool ran exactly once");

      const decision = await decisionEvent(sessionId, interaction.id);
      report.assertToBeDefined(decision, "terminal/decision persisted");
      report.assertToBe(
        APPROVAL_ACTOR,
        decision?.payload?.interaction?.actor,
        "event interaction records server actor"
      );
      report.assertToBe(
        "approval-token",
        decision?.payload?.interaction?.credentialSource,
        "event interaction records credential source"
      );
      report.assertToEqual(
        { approved: true },
        decision?.payload?.interaction?.answer,
        "event interaction answer is sanitized"
      );
      report.assertToBe(
        false,
        JSON.stringify(decision?.payload ?? {}).includes("spoofed"),
        "spoofed fields never reach the event payload"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: { approved: approved.body, decision: decision?.payload ?? {}, result },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - valid static approval token and desktop secret credentials succeed and record their source",
    async () => {
      const report = newReport();
      const callsBefore = probe.calls;

      configureStaticCredential();
      const tokenCase = await startApproval(
        "identity static approval token",
        "identity-static-token"
      );
      const tokenApproved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${tokenCase.interaction.id}/answer`,
        { answer: { approved: true } },
        STATIC_HEADERS
      );
      report.assertToBe(201, tokenApproved.status, "approval token status");
      report.assertToBe(APPROVAL_ACTOR, tokenApproved.body.actor, "approval token actor");
      report.assertToBe(
        "approval-token",
        tokenApproved.body.credentialSource,
        "approval token source"
      );
      const [tokenResult] = await tokenCase.execution;
      report.assertToBe(false, tokenResult.isError, "approval token tool ran");
      report.assertToBe(callsBefore + 1, probe.calls, "approval token tool call count");

      configureDesktopSecret("HARNESS__HOST__DESKTOP_SECRET");
      const desktopCase = await startApproval(
        "identity desktop secret",
        "identity-desktop-secret"
      );
      const desktopApproved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${desktopCase.interaction.id}/answer`,
        { answer: { approved: true } },
        DESKTOP_HEADERS
      );
      report.assertToBe(201, desktopApproved.status, "desktop secret status");
      report.assertToBe(APPROVAL_ACTOR, desktopApproved.body.actor, "desktop secret actor");
      report.assertToBe(
        "desktop-secret",
        desktopApproved.body.credentialSource,
        "desktop secret source"
      );
      const [desktopResult] = await desktopCase.execution;
      report.assertToBe(false, desktopResult.isError, "desktop secret tool ran");
      report.assertToBe(callsBefore + 2, probe.calls, "desktop secret tool call count");

      configureDesktopSecret("HARNESS__HOST__DESKTOP__SECRET");
      const fallbackCase = await startApproval(
        "identity desktop secret fallback env",
        "identity-desktop-secret-fallback"
      );
      const fallbackApproved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${fallbackCase.interaction.id}/answer`,
        { answer: { approved: true } },
        DESKTOP_HEADERS
      );
      report.assertToBe(201, fallbackApproved.status, "fallback desktop secret status");
      report.assertToBe(
        APPROVAL_ACTOR,
        fallbackApproved.body.actor,
        "fallback desktop secret actor"
      );
      report.assertToBe(
        "desktop-secret",
        fallbackApproved.body.credentialSource,
        "fallback desktop secret source"
      );
      const [fallbackResult] = await fallbackCase.execution;
      report.assertToBe(false, fallbackResult.isError, "fallback desktop secret tool ran");
      report.assertToBe(callsBefore + 3, probe.calls, "fallback desktop secret tool call count");

      await submitReport(reporter, report, {
        status: 200,
        data: {
          token: tokenApproved.body,
          desktop: desktopApproved.body,
          fallback: fallbackApproved.body,
          results: [tokenResult, desktopResult, fallbackResult],
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - single-use nonce succeeds once and its reuse on a second approval is rejected",
    async () => {
      const report = newReport();
      configureStaticCredential();
      const callsBefore = probe.calls;
      const first = await startApproval(
        "identity nonce allowed",
        "identity-nonce-allowed"
      );
      const issued = await postJson<Record<string, any>>(
        `${baseUrl}/approvals/session`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, issued.status, "nonce issued");
      report.assertToBe(APPROVAL_ACTOR, issued.body.actor, "nonce actor");
      report.assertToBe(true, issued.body.singleUse, "nonce single use");
      report.assertToBe("x-harness-approval-token", issued.body.header, "nonce header");
      report.assertToBe(
        true,
        typeof issued.body.token === "string" &&
          issued.body.token.length > 0 &&
          issued.body.token !== APPROVAL_TOKEN,
        "nonce differs from static credential"
      );
      const nonceHeaders = {
        "x-harness-approval-token": String(issued.body.token),
      };

      const approved = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${first.interaction.id}/answer`,
        { answer: { approved: true, actor: "spoofed-nonce-actor" } },
        nonceHeaders
      );
      report.assertToBe(201, approved.status, "nonce answer status");
      report.assertToBe("approved", approved.body.status, "nonce answer settled");
      report.assertToBe(APPROVAL_ACTOR, approved.body.actor, "nonce actor recorded");
      report.assertToBe(
        "nonce",
        approved.body.credentialSource,
        "nonce credential source recorded"
      );
      report.assertToEqual(
        { approved: true },
        approved.body.answer,
        "nonce answer is sanitized"
      );

      const [firstResult] = await first.execution;
      report.assertToBe(false, firstResult.isError, "nonce tool ran");
      report.assertToContain(firstResult.content, "probe-ran", "nonce tool output");
      report.assertToBe(callsBefore + 1, probe.calls, "nonce tool ran exactly once");

      const firstDecision = await decisionEvent(
        first.sessionId,
        first.interaction.id
      );
      report.assertToBeDefined(firstDecision, "nonce decision event persisted");
      report.assertToBe(
        APPROVAL_ACTOR,
        firstDecision?.payload?.interaction?.actor,
        "nonce decision event actor"
      );
      report.assertToBe(
        "nonce",
        firstDecision?.payload?.interaction?.credentialSource,
        "nonce decision event credential source"
      );

      const second = await startApproval(
        "identity nonce replay blocked",
        "identity-nonce-replay-blocked"
      );
      const callsAfterFirst = probe.calls;
      const replay = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${second.interaction.id}/answer`,
        { answer: { approved: true } },
        nonceHeaders
      );
      report.assertToBe(401, replay.status, "reused nonce status");
      report.assertToBe(
        "pending",
        (await readSnapshot(second.interaction.id)).status,
        "reused nonce leaves second approval pending"
      );
      report.assertToBe(
        callsAfterFirst,
        probe.calls,
        "reused nonce never runs the second tool"
      );

      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${second.interaction.id}/cancel`,
        {},
        STATIC_HEADERS
      );
      report.assertToBe(201, cancelled.status, "second approval cleanup status");
      const [secondResult] = await second.execution;
      report.assertToBe(true, secondResult.isError, "second tool call denied");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        secondResult.error?.code,
        "second tool call cancel code"
      );
      report.assertToBe(
        callsAfterFirst,
        probe.calls,
        "second tool body never executed"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          issued: issued.body,
          approved: approved.body,
          replay: replay.body,
          firstResult,
          secondResult,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 6 - unauthenticated approval cancel is rejected 401 and authenticated cancel records the actor",
    async () => {
      const report = newReport();
      configureStaticCredential();
      const callsBefore = probe.calls;
      const { sessionId, interaction, execution } = await startApproval(
        "identity approval cancel",
        "identity-approval-cancel"
      );

      const denied = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/cancel`,
        { reason: "unauthorized cancel" }
      );
      report.assertToBe(401, denied.status, "unauthenticated cancel status");
      report.assertToBe(
        "pending",
        (await readSnapshot(interaction.id)).status,
        "unauthenticated cancel leaves approval pending"
      );
      report.assertToBe(callsBefore, probe.calls, "tool never ran before cancel");

      configureStaticCredential();
      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${interaction.id}/cancel`,
        { reason: "operator cancelled" },
        STATIC_HEADERS
      );
      report.assertToBe(201, cancelled.status, "authenticated cancel status");
      report.assertToBe("cancelled", cancelled.body.status, "row cancelled");
      report.assertToBe(
        "operator cancelled",
        cancelled.body.reason,
        "cancel reason recorded"
      );
      report.assertToBe(APPROVAL_ACTOR, cancelled.body.actor, "cancel actor recorded");
      report.assertToBe(
        "approval-token",
        cancelled.body.credentialSource,
        "cancel credential source recorded"
      );

      const [result] = await execution;
      report.assertToBe(true, result.isError, "cancelled tool call denied");
      report.assertToBe(
        "APPROVAL_UNAVAILABLE",
        result.error?.code,
        "cancel denial code"
      );
      report.assertToBe(callsBefore, probe.calls, "tool body never executed");

      const decision = await decisionEvent(sessionId, interaction.id);
      report.assertToBeDefined(decision, "cancel terminal/decision persisted");
      report.assertToBe(
        APPROVAL_ACTOR,
        decision?.payload?.interaction?.actor,
        "cancel decision event actor"
      );
      report.assertToBe(
        "approval-token",
        decision?.payload?.interaction?.credentialSource,
        "cancel decision event credential source"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          denied: denied.body,
          cancelled: cancelled.body,
          decision: decision?.payload ?? {},
          result,
        },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 7 - question-kind answer and cancel still work unauthenticated",
    async () => {
      const report = newReport();
      clearApprovalEnv();
      const sessionId = await createSession("identity question unauthenticated");
      const questions = await libService<LibQuestionsService>(
        "harness-terminal-questions"
      );

      const firstAsk = questions.ask(sessionId, {
        questions: [{ question: "Answer without credentials?" }],
      });
      const firstQuestion = await pendingQuestion(sessionId);
      report.assertToBe("question", firstQuestion.kind, "first question kind");
      const answered = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${firstQuestion.id}/answer`,
        { answer: { answers: [{ selected: ["yes"] }] } }
      );
      report.assertToBe(201, answered.status, "unauthenticated question answer status");
      report.assertToBe("answered", answered.body.status, "question answered");
      const firstResult = await firstAsk;
      report.assertToEqual(
        [{ selected: ["yes"] }],
        firstResult.answers,
        "question answers returned"
      );

      let questionCancelError: unknown;
      const secondAsk = questions
        .ask(sessionId, {
          questions: [{ question: "Cancel without credentials?" }],
        })
        .catch((error: unknown) => {
          questionCancelError = error;
          return { answers: [] };
        });
      const secondQuestion = await pendingQuestion(sessionId);
      report.assertToBe("question", secondQuestion.kind, "second question kind");
      const cancelled = await postJson<Record<string, any>>(
        `${baseUrl}/terminal/interactions/${secondQuestion.id}/cancel`,
        { reason: "cancelled without credentials" }
      );
      report.assertToBe(201, cancelled.status, "unauthenticated question cancel status");
      report.assertToBe("cancelled", cancelled.body.status, "question cancelled");
      report.assertToBe(
        "cancelled without credentials",
        cancelled.body.reason,
        "question cancel reason"
      );
      await secondAsk;
      report.assertToBeDefined(
        questionCancelError,
        "question cancellation rejects the pending ask"
      );

      await submitReport(reporter, report, {
        status: 200,
        data: {
          answered: answered.body,
          cancelled: cancelled.body,
          firstResult,
          questionCancelError:
            questionCancelError instanceof Error
              ? questionCancelError.message
              : String(questionCancelError),
        },
      });
    }
  );
});
