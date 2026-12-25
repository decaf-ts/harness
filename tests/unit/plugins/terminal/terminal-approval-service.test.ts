import "reflect-metadata";
import {
  ApprovalUnavailableError,
  TerminalError,
} from "../../../../plugins/terminal/src/shared/errors";
import { TerminalApprovalService } from "../../../../plugins/terminal/src/backend/services/TerminalApprovalService";
import { TerminalInteractionService } from "../../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import { captureRejection, nextTick } from "../../core/helpers";
import { waitFor } from "../../core/tools/support";
import {
  bootTerminalUnit,
  openSession,
  resetTerminalServices,
  type TerminalUnitContext,
} from "./support";
import { describe, it, expect, beforeEach, beforeAll } from "vitest";

describe("TerminalApprovalService (fail-closed approval paths)", () => {
  let context: TerminalUnitContext;
  let interactions: TerminalInteractionService;
  let approvals: TerminalApprovalService;

  beforeAll(async () => {
    context = await bootTerminalUnit("terminal-approval-unit");
  });

  beforeEach(() => {
    resetTerminalServices();
    interactions = new TerminalInteractionService();
    interactions.configure({
      questionTimeoutMs: 2000,
      approvalTimeoutMs: 2000,
    });
    approvals = new TerminalApprovalService();
    approvals.configure({ enabled: true, timeoutMs: 2000 });
  });

  it("allows when the pending approval interaction is approved", async () => {
    const session = await openSession(context.sessions, "approval allow");

    const pending = approvals.request(session.sessionId, {
      toolName: "shell",
      arguments: { command: "ls" },
    });
    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );
    await interactions.submit(row.id, { answer: { approved: true } });

    await expect(pending).resolves.toEqual({ approved: true });
    const history = await context.sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "terminal/approval",
      "terminal/decision",
    ]);
  });

  it("rejects with the supplied reason when the approval is denied", async () => {
    const session = await openSession(context.sessions, "approval reject");

    const pending = approvals.request(session.sessionId, {
      toolName: "shell",
    });
    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );
    await interactions.submit(row.id, {
      answer: { approved: false },
      reason: "operator denied it",
    });

    await expect(pending).resolves.toEqual({
      approved: false,
      reason: "operator denied it",
    });
  });

  it("fails closed with ApprovalUnavailableError when the approval times out", async () => {
    const session = await openSession(context.sessions, "approval timeout");
    interactions.configure({
      questionTimeoutMs: 2000,
      approvalTimeoutMs: 40,
    });

    const error = await captureRejection(
      approvals.request(session.sessionId, { toolName: "shell" })
    );
    expect(error).toBeInstanceOf(ApprovalUnavailableError);

    const history = await context.sessions.history(session.sessionId);
    const decision = history.find(
      (event) => event.type === "terminal/decision"
    );
    expect(decision?.payload).toBeDefined();
    expect(
      (decision?.payload as Record<string, any>).interaction?.status
    ).toBe("cancelled");
  });

  it("fails closed when interactive approvals are disabled and creates no interaction", async () => {
    const session = await openSession(context.sessions, "approval disabled");
    approvals.configure({ enabled: false });

    const error = await captureRejection(
      approvals.request(session.sessionId, { toolName: "shell" })
    );
    expect(error).toBeInstanceOf(ApprovalUnavailableError);
    expect((error as Error).message).toContain("disabled");
    expect(interactions.pendingFor(session.sessionId)).toEqual([]);
  });

  it("fails closed without a session id", async () => {
    const requestError = await captureRejection(
      approvals.request("", { toolName: "shell" })
    );
    expect(requestError).toBeInstanceOf(ApprovalUnavailableError);

    const handleError = await captureRejection(
      approvals.handle({
        call: { id: "call-1", name: "shell", args: {} },
        tool: { name: "shell" },
      })
    );
    expect(handleError).toBeInstanceOf(ApprovalUnavailableError);
    expect((handleError as Error).message).toContain("without a session id");
  });

  it("validates the tool name as a request error", async () => {
    const session = await openSession(context.sessions, "approval no tool");
    const error = await captureRejection(
      approvals.request(session.sessionId, { toolName: "" })
    );
    expect(error).toBeInstanceOf(TerminalError);
    expect((error as TerminalError).code).toBe(400);
    expect((error as Error).message).toContain("ApprovalRequestError");
  });

  it("handle ends the approval when its turn is stopped", async () => {
    const session = await openSession(context.sessions, "approval stop");
    const controller = new AbortController();
    const pending = captureRejection(
      approvals.handle({
        call: { id: "call-stop", name: "shell", args: { command: "true" } },
        tool: { name: "shell" },
        sessionId: session.sessionId,
        signal: controller.signal,
      })
    );
    const [row] = await waitFor(async () => interactions.pendingFor(session.sessionId), (rows) => rows.length === 1);
    await nextTick();
    controller.abort();
    expect(await pending).toBeInstanceOf(ApprovalUnavailableError);
    // Not by its limit.
    expect((await interactions.read(row.id)).reason).toContain("aborted");
    expect(await interactions.pendingFor(session.sessionId)).toEqual([]);
  });

  it("handle forwards the command argument and resolves the decision", async () => {
    const session = await openSession(context.sessions, "approval handle");

    const pending = approvals.handle({
      call: {
        id: "call-handle",
        name: "shell",
        args: { command: "echo hi" },
      },
      tool: { name: "shell", description: "run a command" },
      sessionId: session.sessionId,
    });

    const [row] = await waitFor(
      async () => interactions.pendingFor(session.sessionId),
      (rows) => rows.length === 1
    );
    expect(row.payload.toolName).toBe("shell");
    expect(row.payload.arguments).toEqual({ command: "echo hi" });

    await nextTick();
    await interactions.submit(row.id, { answer: { approved: true } });
    await expect(pending).resolves.toMatchObject({ approved: true });
  });
});
