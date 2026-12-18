/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { Injector, runInInjectionContext } from "@angular/core";
import { ActivatedRoute, Router } from "@angular/router";
import { HarnessError } from "../../../../src/core/errors";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../../src/client/app/services/harness-approval-access.service";
import { TerminalPage } from "../../../../src/client/app/pages/terminal/terminal.page";

jest.mock("@decaf-ts/for-angular", () => ({ DecafTranslatePipe: class {} }));
jest.mock("@decaf-ts/for-angular/terminal", () => ({
  TerminalSurfaceComponent: class {},
}));
jest.mock("@decaf-ts/for-angular/agent", () => ({
  AgentTranslateFallbackPipe: class {},
}));

function pendingInteraction(
  id: string,
  kind: "question" | "approval",
): Record<string, any> {
  return {
    id,
    sessionId: "session-1",
    kind,
    status: "pending",
    payload: {},
    createdAt: 1,
    updatedAt: 1,
  };
}

function createPage() {
  const api = {
    terminalInteractions: jest.fn(async () => []),
    startEventStream: jest.fn(),
    answerTerminalInteraction: jest.fn(),
    cancelTerminalInteraction: jest.fn(),
  };
  const approvalAccess = {
    ready: jest.fn(() => false),
    actionCredential: jest.fn(() => undefined),
    consume: jest.fn(),
    invalidate: jest.fn(),
  };
  const route = { paramMap: { subscribe: () => ({ unsubscribe: () => {} }) } };
  const injector = Injector.create({
    providers: [
      { provide: ActivatedRoute, useValue: route },
      { provide: Router, useValue: { navigate: jest.fn() } },
      { provide: HarnessApiClient, useValue: api },
      { provide: HarnessApprovalAccessService, useValue: approvalAccess },
    ],
  });
  const page = runInInjectionContext(injector, () => new TerminalPage());
  return { page, api, approvalAccess };
}

describe("TerminalPage approval credential handling", () => {
  it("blocks an approval answer and cancel before posting until a credential is ready", async () => {
    const { page, api, approvalAccess } = createPage();
    page.interactions.set([
      pendingInteraction("a-1", "approval"),
      pendingInteraction("a-2", "approval"),
    ]);

    await page.answer({ id: "a-1", answer: { approved: true } } as never);
    expect(api.answerTerminalInteraction).not.toHaveBeenCalled();
    expect(page.errorKey()).toBe("harness.approvals.auth.required");
    expect(page.status()).toBe("error");

    await page.cancel({ id: "a-2", reason: "stop" } as never);
    expect(api.cancelTerminalInteraction).not.toHaveBeenCalled();
    expect(page.errorKey()).toBe("harness.approvals.auth.required");
    expect(approvalAccess.consume).not.toHaveBeenCalled();
  });

  it("answers and cancels questions without credentials and does not consume", async () => {
    const { page, api, approvalAccess } = createPage();
    page.interactions.set([pendingInteraction("q-1", "question")]);
    api.answerTerminalInteraction.mockResolvedValue(
      pendingInteraction("q-1", "question"),
    );
    api.cancelTerminalInteraction.mockResolvedValue(
      pendingInteraction("q-1", "question"),
    );

    await page.answer({
      id: "q-1",
      answer: { answers: [{ id: "q1", selected: ["A"] }] },
    } as never);

    expect(api.answerTerminalInteraction).toHaveBeenCalledWith(
      "q-1",
      { answers: [{ id: "q1", selected: ["A"] }] },
      undefined,
      { kind: "question" },
    );
    expect(page.notice()).toBe("harness.terminal.answered");
    expect(page.interactions()).toEqual([]);
    expect(approvalAccess.consume).not.toHaveBeenCalled();

    await page.cancel({ id: "q-1", reason: "stop" } as never);
    expect(api.cancelTerminalInteraction).toHaveBeenCalledWith(
      "q-1",
      "stop",
      { kind: "question" },
    );
    expect(page.notice()).toBe("harness.terminal.cancelled");
    expect(approvalAccess.consume).not.toHaveBeenCalled();
  });

  it("threads the approval kind and credential and consumes it on answer success", async () => {
    const { page, api, approvalAccess } = createPage();
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "once-1" });
    page.interactions.set([pendingInteraction("a-1", "approval")]);
    api.answerTerminalInteraction.mockResolvedValue(
      pendingInteraction("a-1", "approval"),
    );

    await page.answer({ id: "a-1", answer: { approved: true } } as never);

    expect(api.answerTerminalInteraction).toHaveBeenCalledWith(
      "a-1",
      { approved: true },
      undefined,
      { kind: "approval", credential: { nonce: "once-1" } },
    );
    expect(approvalAccess.consume).toHaveBeenCalledTimes(1);
    expect(page.notice()).toBe("harness.terminal.answered");
    expect(page.interactions()).toEqual([]);
  });

  it("invalidates the credential and surfaces the expired key on a cancelled approval 401", async () => {
    const { page, api, approvalAccess } = createPage();
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "reused" });
    page.interactions.set([pendingInteraction("a-1", "approval")]);
    const expired = new HarnessError(
      "Approval nonce was already used or expired (ApprovalUnauthorizedError) (HTTP 401)",
      "HarnessHttpError",
      401,
    );
    api.cancelTerminalInteraction.mockRejectedValue(expired);

    await page.cancel({ id: "a-1", reason: "stop" } as never);

    expect(approvalAccess.invalidate).toHaveBeenCalledWith(expired);
    expect(page.errorKey()).toBe("harness.approvals.errors.expired");
    expect(page.errorDetail()).toBe(expired.message);
    expect(page.status()).toBe("error");
    expect(approvalAccess.consume).not.toHaveBeenCalled();
  });

  it("invalidates the credential and surfaces the unauthorized key on an approval answer 401", async () => {
    const { page, api, approvalAccess } = createPage();
    approvalAccess.ready.mockReturnValue(true);
    approvalAccess.actionCredential.mockReturnValue({ nonce: "bad" });
    page.interactions.set([pendingInteraction("a-1", "approval")]);
    const unauthorized = new HarnessError(
      "valid human approval credential required (HarnessApprovalCredentialError) (HTTP 401)",
      "HarnessHttpError",
      401,
    );
    api.answerTerminalInteraction.mockRejectedValue(unauthorized);

    await page.answer({ id: "a-1", answer: { approved: true } } as never);

    expect(approvalAccess.invalidate).toHaveBeenCalledWith(unauthorized);
    expect(page.errorKey()).toBe("harness.approvals.errors.unauthorized");
    expect(page.errorDetail()).toBe(unauthorized.message);
    expect(page.status()).toBe("error");
  });
});
