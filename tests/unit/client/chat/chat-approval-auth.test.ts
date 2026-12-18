/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { signal } from "@angular/core";
import { HarnessError } from "../../../../src/core/errors";

const globalRecord = globalThis as unknown as Record<string, unknown>;
if (!globalRecord["window"]) globalRecord["window"] = globalThis;
if (!(globalThis as unknown as { location?: unknown }).location) {
  globalRecord["location"] = {
    href: "http://localhost/",
    origin: "http://localhost",
    protocol: "http:",
    host: "localhost",
    hostname: "localhost",
    pathname: "/",
    search: "",
    hash: "",
  };
}
if (!globalRecord["document"]) {
  globalRecord["document"] = {
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    documentElement: { style: {} },
    createElement: () => ({ style: {}, setAttribute: () => undefined }),
    querySelector: () => null,
    querySelectorAll: () => [],
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { ChatPage } = require("../../../../src/client/app/pages/chat/chat.page") as {
  ChatPage: typeof import("../../../../src/client/app/pages/chat/chat.page").ChatPage;
};

async function flush(turns = 6): Promise<void> {
  for (let index = 0; index < turns; index += 1) {
    await Promise.resolve();
  }
}

function approvalDecision() {
  return {
    id: "a1",
    kind: "approval",
    header: "shell",
    question: "Approve shell?",
    options: [
      { label: "Approve", consequence: "Proceed" },
      { label: "Reject", consequence: "Stop" },
    ],
    recommendation: "Approve",
    chosen: undefined,
    status: "pending",
    createdAt: 1,
  };
}

function approvalSnapshot(status = "approved", approved = true) {
  return {
    id: "a1",
    sessionId: "session-1",
    kind: "approval",
    status,
    payload: { toolName: "shell", toolDescription: "Run a command" },
    answer: { approved },
    createdAt: 1,
    updatedAt: 2,
  };
}

function questionDecision() {
  return {
    id: "q1",
    kind: "question",
    header: "Choice",
    question: "Pick one",
    options: [
      { label: "A", consequence: "Option A" },
      { label: "B", consequence: "Option B" },
    ],
    chosen: undefined,
    status: "pending",
    createdAt: 1,
  };
}

function questionSnapshot(status = "answered") {
  return {
    id: "q1",
    sessionId: "session-1",
    kind: "question",
    status,
    payload: {
      questions: [
        {
          question: "Pick one",
          header: "Choice",
          options: [{ label: "A" }, { label: "B" }],
        },
      ],
    },
    answer: { answers: [{ selected: ["A"] }] },
    createdAt: 1,
    updatedAt: 2,
  };
}

function createPage(decision: Record<string, any>) {
  const api = { answerTerminalInteraction: jest.fn() };
  const approvalAccess = {
    ready: jest.fn(() => false),
    actionCredential: jest.fn(() => undefined),
    consume: jest.fn(),
    invalidate: jest.fn(),
  };
  const log = { error: jest.fn() };
  const page = Object.create(ChatPage.prototype) as any;
  page.api = api;
  page.approvalAccess = approvalAccess;
  page.log = log;
  page.decisions = signal([decision]);
  page.decisionError = signal(null);
  return { page, api, approvalAccess, log };
}

describe("ChatPage approval decision credential handling", () => {
  it("blocks an approval decision until a credential is ready", async () => {
    const { page, api, approvalAccess } = createPage(approvalDecision());

    page.answerDecision({ id: "a1", option: "Approve" });
    await flush();

    expect(api.answerTerminalInteraction).not.toHaveBeenCalled();
    expect(approvalAccess.consume).not.toHaveBeenCalled();
    expect(page.decisionError()).toEqual({
      key: "harness.approvals.auth.required",
    });
  });

  it("threads approval kind and credential, consumes on success, and updates the decision", async () => {
    const { page, api, approvalAccess } = createPage(approvalDecision());
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "once-1" });
    api.answerTerminalInteraction.mockResolvedValue(approvalSnapshot());

    page.answerDecision({ id: "a1", option: "Approve" });
    await flush();

    expect(api.answerTerminalInteraction).toHaveBeenCalledWith(
      "a1",
      { approved: true },
      undefined,
      { kind: "approval", credential: { nonce: "once-1" } },
    );
    expect(approvalAccess.consume).toHaveBeenCalledTimes(1);
    expect(page.decisions()[0]).toMatchObject({
      id: "a1",
      status: "approved",
      chosen: "Approve",
    });
    expect(page.decisionError()).toBeNull();
  });

  it("invalidates the credential and surfaces the expired key on an approval 401", async () => {
    const { page, api, approvalAccess } = createPage(approvalDecision());
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "reused" });
    const expired = new HarnessError(
      "Approval nonce was already used or expired (ApprovalUnauthorizedError) (HTTP 401)",
      "HarnessHttpError",
      401,
    );
    api.answerTerminalInteraction.mockRejectedValue(expired);

    page.answerDecision({ id: "a1", option: "Reject" });
    await flush();

    expect(api.answerTerminalInteraction).toHaveBeenCalledWith(
      "a1",
      { approved: false },
      undefined,
      { kind: "approval", credential: { nonce: "reused" } },
    );
    expect(approvalAccess.invalidate).toHaveBeenCalledWith(expired);
    expect(approvalAccess.consume).not.toHaveBeenCalled();
    expect(page.decisionError()).toEqual({
      key: "harness.approvals.errors.expired",
      detail: expired.message,
    });
    expect(page.decisions()[0].status).toBe("pending");
  });

  it("surfaces the unauthorized key on a generic approval 401", async () => {
    const { page, api, approvalAccess } = createPage(approvalDecision());
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "bad" });
    const unauthorized = new HarnessError(
      "valid human approval credential required (HarnessApprovalCredentialError) (HTTP 401)",
      "HarnessHttpError",
      401,
    );
    api.answerTerminalInteraction.mockRejectedValue(unauthorized);

    page.answerDecision({ id: "a1", option: "Approve" });
    await flush();

    expect(approvalAccess.invalidate).toHaveBeenCalledWith(unauthorized);
    expect(page.decisionError()).toEqual({
      key: "harness.approvals.errors.unauthorized",
      detail: unauthorized.message,
    });
  });

  it("answers a question decision without credentials even when auth is required", async () => {
    const { page, api, approvalAccess } = createPage(questionDecision());
    api.answerTerminalInteraction.mockResolvedValue(questionSnapshot());

    page.answerDecision({ id: "q1", option: "A" });
    await flush();

    expect(api.answerTerminalInteraction).toHaveBeenCalledWith(
      "q1",
      { answers: [{ selected: ["A"] }] },
      undefined,
      { kind: "question" },
    );
    expect(approvalAccess.consume).not.toHaveBeenCalled();
    expect(approvalAccess.invalidate).not.toHaveBeenCalled();
    expect(page.decisionError()).toBeNull();
    expect(page.decisions()[0]).toMatchObject({
      id: "q1",
      status: "answered",
      chosen: "A",
    });
  });
});
