import "reflect-metadata";
import {
  TerminalError,
  TerminalRequestCancelledError,
} from "../../../../plugins/terminal/src/shared/errors";
import { TerminalInteractionService } from "../../../../plugins/terminal/src/backend/services/TerminalInteractionService";
import { captureRejection, nextTick } from "../../core/helpers";
import {
  bootTerminalUnit,
  openSession,
  resetTerminalServices,
  type TerminalUnitContext,
} from "./support";
import { describe, it, expect, beforeEach, beforeAll, vi } from "vitest";

describe("TerminalInteractionService (real RAM adapter + real SessionLogService)", () => {
  let context: TerminalUnitContext;
  let service: TerminalInteractionService;

  beforeAll(async () => {
    context = await bootTerminalUnit("terminal-interaction-unit");
  });

  beforeEach(() => {
    resetTerminalServices();
    service = new TerminalInteractionService();
    service.configure({ questionTimeoutMs: 2000, approvalTimeoutMs: 2000 });
  });

  it("creates, waits, submits and reads back an answered question row", async () => {
    const session = await openSession(context.sessions, "question round-trip");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Pick a colour" }] },
    });
    expect(created.status).toBe("pending");
    expect(created.kind).toBe("question");

    const waiting = service.wait(created.id);
    await nextTick();

    const snapshot = await service.submit(created.id, {
      answer: { answers: [{ selected: ["green"] }] },
    });
    expect(snapshot.status).toBe("answered");
    expect(snapshot.answer).toEqual({ answers: [{ selected: ["green"] }] });

    const settled = await waiting;
    expect(settled.id).toBe(created.id);
    expect(settled.status).toBe("answered");

    const read = await service.read(created.id);
    expect(read.status).toBe("answered");
    expect(read.answer?.answers).toEqual([{ selected: ["green"] }]);

    const history = await context.sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "terminal/question",
      "terminal/answer",
    ]);
    const questionEvent = history[0].payload as Record<string, any>;
    expect(questionEvent.interaction?.id).toBe(created.id);
  });

  it("records approval decisions as terminal/approval and terminal/decision events", async () => {
    const session = await openSession(context.sessions, "approval round-trip");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "approval",
      payload: { toolName: "shell", arguments: { command: "ls" } },
      reason: "shell needs approval",
    });

    const waiting = service.wait(created.id);
    await nextTick();

    const snapshot = await service.submit(created.id, {
      answer: { approved: false },
      reason: "denied by operator",
    });
    expect(snapshot.status).toBe("rejected");
    expect(snapshot.reason).toBe("denied by operator");

    const settled = await waiting;
    expect(settled.status).toBe("rejected");

    const history = await context.sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "terminal/approval",
      "terminal/decision",
    ]);
  });

  it("cancel settles a pending wait and records a terminal/answer event", async () => {
    const session = await openSession(context.sessions, "cancel round-trip");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Proceed?" }] },
    });

    const waiting = service.wait(created.id);
    await nextTick();

    const snapshot = await service.cancel(created.id, "user cancelled");
    expect(snapshot.status).toBe("cancelled");
    expect(snapshot.reason).toBe("user cancelled");

    const settled = await waiting;
    expect(settled.status).toBe("cancelled");

    const read = await service.read(created.id);
    expect(read.status).toBe("cancelled");
    expect(read.answer).toEqual({ cancelled: true });

    const history = await context.sessions.history(session.sessionId);
    expect(history.map((event) => event.type)).toEqual([
      "terminal/question",
      "terminal/answer",
    ]);
    const decision = history[1].payload as Record<string, any>;
    expect(decision.interaction?.status).toBe("cancelled");
  });

  it("cancels the row when the wait times out", async () => {
    const session = await openSession(context.sessions, "timeout");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Still there?" }] },
    });

    const settled = await service.wait(created.id, { timeoutMs: 40 });
    expect(settled.status).toBe("cancelled");
    expect(settled.reason).toBe("interaction timed out");

    const read = await service.read(created.id);
    expect(read.status).toBe("cancelled");
  });

  it.each(["the wait times out", "the user decides"])(
    "rejects the wait when the decision cannot be recorded as %s",
    async (path) => {
      const session = await openSession(context.sessions, "append failure");
      const created = await service.create({
        sessionId: session.sessionId,
        kind: "approval",
        payload: { toolName: "shell" },
      });
      const append = vi
        .spyOn(context.sessions, "append")
        .mockRejectedValue(new TerminalError("log is full"));
      try {
        const waiting = captureRejection(
          service.wait(created.id, {
            timeoutMs: path === "the wait times out" ? 20 : 0,
          })
        );
        if (path === "the user decides") {
          await nextTick();
          await captureRejection(
            service.submit(created.id, { answer: { approved: true } })
          );
        }
        expect(await waiting).toBeInstanceOf(TerminalRequestCancelledError);
      } finally {
        append.mockRestore();
      }
    },
    5000
  );

  it("rejects when the wait signal is already aborted and cancels the row", async () => {
    const session = await openSession(context.sessions, "pre-aborted");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Abort me" }] },
    });

    const controller = new AbortController();
    controller.abort();

    const error = await captureRejection(
      service.wait(created.id, { signal: controller.signal })
    );
    expect(error).toBeInstanceOf(TerminalRequestCancelledError);

    const read = await service.read(created.id);
    expect(read.status).toBe("cancelled");
    expect(read.reason).toBe("request aborted");
  });

  it("cancels the row when an in-flight wait is aborted", async () => {
    const session = await openSession(context.sessions, "in-flight abort");
    const created = await service.create({
      sessionId: session.sessionId,
      kind: "approval",
      payload: { toolName: "shell" },
    });

    const controller = new AbortController();
    const waiting = service.wait(created.id, { signal: controller.signal });
    await nextTick(10);
    controller.abort();

    const settled = await waiting;
    expect(settled.status).toBe("cancelled");
    expect(settled.reason).toBe("request aborted");
  });

  it("rejects malformed answers and invalid state transitions with TerminalValidationError", async () => {
    const session = await openSession(context.sessions, "validation");

    const approval = await service.create({
      sessionId: session.sessionId,
      kind: "approval",
      payload: { toolName: "shell" },
    });
    const badApproval = await captureRejection(
      service.submit(approval.id, { answer: { approved: "yes" } })
    );
    expect(badApproval).toBeInstanceOf(TerminalError);
    expect((badApproval as TerminalError).code).toBe(400);
    expect((badApproval as Error).message).toContain(
      "TerminalValidationError"
    );

    const question = await service.create({
      sessionId: session.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Pick" }] },
    });
    const badQuestion = await captureRejection(
      service.submit(question.id, { answer: { answers: "nope" } })
    );
    expect(badQuestion).toBeInstanceOf(TerminalError);
    expect((badQuestion as TerminalError).code).toBe(400);
    expect((badQuestion as Error).message).toContain("TerminalValidationError");

    await service.submit(question.id, {
      answer: { answers: [{ selected: ["ok"] }] },
    });
    const conflict = await captureRejection(
      service.submit(question.id, {
        answer: { answers: [{ selected: ["again"] }] },
      })
    );
    expect(conflict).toBeInstanceOf(TerminalError);
    expect((conflict as TerminalError).code).toBe(409);
    expect((conflict as Error).message).toContain(
      "TerminalInteractionConflictError"
    );
  });

  it("requires a session id when opening an interaction", async () => {
    const error = await captureRejection(
      service.create({ sessionId: "", kind: "question", payload: {} })
    );
    expect(error).toBeInstanceOf(TerminalError);
  });

  it("reports only pending interactions, filtered by session", async () => {
    const first = await openSession(context.sessions, "pending first");
    const second = await openSession(context.sessions, "pending second");
    const one = await service.create({
      sessionId: first.sessionId,
      kind: "question",
      payload: { questions: [{ question: "One" }] },
    });
    const two = await service.create({
      sessionId: second.sessionId,
      kind: "question",
      payload: { questions: [{ question: "Two" }] },
    });

    expect(service.pendingFor(first.sessionId).map((row) => row.id)).toEqual([
      one.id,
    ]);
    expect(service.pendingFor().map((row) => row.id)).toEqual(
      expect.arrayContaining([one.id, two.id])
    );

    await service.cancel(one.id);
    expect(service.pendingFor(first.sessionId)).toEqual([]);

    await service.cancel(two.id);
  });
});
