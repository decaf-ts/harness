/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { of, throwError } from "rxjs";
import { HarnessError } from "../../../../src/core/errors";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../../src/client/app/services/harness-approval-access.service";
import { HarnessWorkflowApi } from "../../../../src/client/app/pages/chat/workflow/workflow-api";

const BASE = "http://harness.test";
const CREDENTIAL_GLOBALS = [
  "HARNESS_APPROVAL_TOKEN",
  "HARNESS__APPROVAL__TOKEN",
  "HARNESS_DESKTOP_SECRET",
  "HARNESS_HOST_DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS_API_TOKEN",
];

function clearCredentialGlobals(): void {
  const scope = globalThis as Record<string, unknown>;
  for (const key of CREDENTIAL_GLOBALS) delete scope[key];
}

function snapshot(
  kind: "question" | "approval",
  status = "pending",
): Record<string, any> {
  return {
    id: "i-1",
    sessionId: "session-1",
    kind,
    status,
    payload: {},
    answer: undefined,
    createdAt: 1,
    updatedAt: 2,
  };
}

async function rejectionOf(promise: Promise<unknown>): Promise<HarnessError> {
  try {
    await promise;
  } catch (error) {
    return error as HarnessError;
  }
  throw new Error("expected the promise to reject");
}

interface FakeHttp {
  get: jest.Mock;
  post: jest.Mock;
  put: jest.Mock;
  delete: jest.Mock;
}

function createWorkflowApi(): {
  api: HarnessApiClient;
  access: HarnessApprovalAccessService;
  workflow: HarnessWorkflowApi;
  http: FakeHttp;
} {
  const http: FakeHttp = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  };
  const apiInjector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  const api = runInInjectionContext(apiInjector, () => new HarnessApiClient());
  const accessInjector = Injector.create({
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  const access = runInInjectionContext(
    accessInjector,
    () => new HarnessApprovalAccessService(),
  );
  const workflowInjector = Injector.create({
    providers: [
      { provide: HttpClient, useValue: http },
      { provide: HarnessApiClient, useValue: api },
      { provide: HarnessApprovalAccessService, useValue: access },
    ],
  });
  const workflow = runInInjectionContext(
    workflowInjector,
    () => new HarnessWorkflowApi(),
  );
  return { api, access, workflow, http };
}

async function manualNonce(
  access: HarnessApprovalAccessService,
  nonce: string,
): Promise<void> {
  access.setKind("nonce");
  access.setValue(nonce);
  await expect(access.submitCredential()).resolves.toBe(true);
  expect(access.ready()).toBe(true);
}

function httpFailure(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body });
}

beforeEach(() => {
  clearCredentialGlobals();
  (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
});

afterEach(() => {
  clearCredentialGlobals();
  delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
  jest.restoreAllMocks();
});

describe("HarnessWorkflowApi approval interactions", () => {
  it("threads approval kind and the manual nonce on answer, drops actor, and consumes on success", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "manual-once");
    http.post.mockReturnValueOnce(of(snapshot("approval", "approved")));

    const result = await workflow.answerInteraction(
      "i-1",
      { approved: true, actor: "spoofed" },
      "reviewed",
      { kind: "approval" },
    );

    expect(result).toMatchObject({
      id: "i-1",
      kind: "approval",
      status: "approved",
    });
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/answer`,
      { answer: { approved: true }, reason: "reviewed" },
      { headers: { "x-harness-approval-token": "manual-once" } },
    );
    const body = http.post.mock.calls[0][1] as Record<string, any>;
    expect(body).not.toHaveProperty("actor");
    expect(body.answer).not.toHaveProperty("actor");
    expect(access.actionCredential()).toBeUndefined();
    expect(access.ready()).toBe(false);
    expect(access.state()).toBe("required");
  });

  it("treats a missing kind on an approval-shaped answer as approval and consumes a manual nonce", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "shape-once");
    http.post.mockReturnValueOnce(of(snapshot("approval", "rejected")));

    await workflow.answerInteraction("i-1", { approved: false });

    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/answer`,
      { answer: { approved: false } },
      { headers: { "x-harness-approval-token": "shape-once" } },
    );
    expect(access.actionCredential()).toBeUndefined();
    expect(access.state()).toBe("required");
  });

  it("uses an explicit credential override over the stored access credential", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "access-nonce");
    http.post.mockReturnValueOnce(of(snapshot("approval", "approved")));

    await workflow.answerInteraction(
      "i-1",
      { approved: true },
      undefined,
      { kind: "approval", credential: { nonce: "explicit-nonce" } },
    );

    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/answer`,
      { answer: { approved: true } },
      { headers: { "x-harness-approval-token": "explicit-nonce" } },
    );
    expect(access.actionCredential()).toBeUndefined();
  });

  it("resolves an omitted kind via GET before cancelling an approval with the nonce", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "cancel-once");
    http.get.mockReturnValueOnce(of(snapshot("approval", "pending")));
    http.post.mockReturnValueOnce(of(snapshot("approval", "cancelled")));

    const result = await workflow.cancelInteraction("i-1", "stop");

    expect(result.status).toBe("cancelled");
    expect(http.get).toHaveBeenCalledTimes(1);
    expect(http.get).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1`,
    );
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/cancel`,
      { reason: "stop" },
      { headers: { "x-harness-approval-token": "cancel-once" } },
    );
    expect(access.actionCredential()).toBeUndefined();
    expect(access.state()).toBe("required");
  });

  it("honors an explicit approval kind and credential on cancel without a snapshot read", async () => {
    const { workflow, http } = createWorkflowApi();
    http.post.mockReturnValueOnce(of(snapshot("approval", "cancelled")));

    await workflow.cancelInteraction("i-1", undefined, {
      kind: "approval",
      credential: { nonce: "explicit-cancel" },
    });

    expect(http.get).not.toHaveBeenCalled();
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/cancel`,
      {},
      { headers: { "x-harness-approval-token": "explicit-cancel" } },
    );
    const body = http.post.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
  });

  it("invalidates the credential on an expired-nonce 401 answer and preserves the server detail", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "reused-once");
    http.post.mockReturnValueOnce(
      throwError(() =>
        httpFailure(401, {
          code: "ApprovalUnauthorizedError",
          message: "Approval nonce was already used or expired",
        }),
      ),
    );

    const error = await rejectionOf(
      workflow.answerInteraction("i-1", { approved: true }, undefined, {
        kind: "approval",
      }),
    );

    expect(error).toBeInstanceOf(HarnessError);
    expect(error.code).toBe(401);
    expect(error.message).toContain("Approval nonce was already used or expired");
    expect(error.message).toContain("ApprovalUnauthorizedError");
    expect(access.ready()).toBe(false);
    expect(access.state()).toBe("error");
    expect(access.actionCredential()).toBeUndefined();
    expect(access.error()?.key).toBe("harness.approvals.auth.errors.expired");
    expect(access.error()?.detail).toContain("already used or expired");
  });

  it("invalidates the credential on a generic 401 cancel and preserves the server detail", async () => {
    const { workflow, access, http } = createWorkflowApi();
    await manualNonce(access, "bad-once");
    http.post.mockReturnValueOnce(
      throwError(() =>
        httpFailure(401, {
          code: "HarnessApprovalCredentialError",
          message: "valid human approval credential required",
        }),
      ),
    );

    const error = await rejectionOf(
      workflow.cancelInteraction("i-1", "stop", { kind: "approval" }),
    );

    expect(error).toBeInstanceOf(HarnessError);
    expect(error.code).toBe(401);
    expect(error.message).toContain("valid human approval credential required");
    expect(error.message).toContain("HarnessApprovalCredentialError");
    expect(access.ready()).toBe(false);
    expect(access.state()).toBe("error");
    expect(access.error()?.key).toBe("harness.approvals.auth.errors.unauthorized");
    expect(access.error()?.detail).toContain(
      "valid human approval credential required",
    );
  });

  it("fails closed when an approval answer has no credential and mints nothing else", async () => {
    const { workflow, access, http } = createWorkflowApi();
    http.post.mockReturnValueOnce(
      throwError(() =>
        httpFailure(401, {
          code: "HarnessApprovalCredentialError",
          message: "valid human approval credential required",
        }),
      ),
    );

    const error = await rejectionOf(
      workflow.answerInteraction("i-1", { approved: true }, undefined, {
        kind: "approval",
      }),
    );

    expect(error.code).toBe(401);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0][0]).toBe(`${BASE}/approvals/session`);
    expect(access.state()).toBe("error");
    expect(access.error()?.key).toBe("harness.approvals.auth.errors.unauthorized");
  });
});

describe("HarnessWorkflowApi question interactions", () => {
  it("answers and cancels questions without credentials or approval sessions", async () => {
    const { workflow, access, http } = createWorkflowApi();
    http.post.mockReturnValue(of(snapshot("question", "answered")));

    await workflow.answerInteraction("q-1", {
      answers: [{ id: "q1", selected: ["A"] }],
    });
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-1/answer`,
      { answer: { answers: [{ id: "q1", selected: ["A"] }] } },
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);

    http.post.mockClear();
    await workflow.cancelInteraction("q-1", "stop", { kind: "question" });
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-1/cancel`,
      { reason: "stop" },
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);
    expect(
      http.post.mock.calls.some((call) =>
        String(call[0]).endsWith("/approvals/session"),
      ),
    ).toBe(false);
    expect(access.state()).toBe("required");
  });

  it("resolves an omitted kind to question before cancelling without auth headers", async () => {
    const { workflow, http } = createWorkflowApi();
    http.get.mockReturnValueOnce(of(snapshot("question", "pending")));
    http.post.mockReturnValueOnce(of(snapshot("question", "cancelled")));

    await workflow.cancelInteraction("q-2", "stop");

    expect(http.get).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-2`,
    );
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-2/cancel`,
      { reason: "stop" },
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);
  });

  it("routes a question answer carrying a reason without auth even when credentials are required", async () => {
    const { workflow, access, http } = createWorkflowApi();
    http.post.mockReturnValueOnce(of(snapshot("question", "answered")));

    await workflow.answerInteraction(
      "q-3",
      { answers: [{ id: "q3", selected: ["B"] }] },
      "chosen B",
    );

    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-3/answer`,
      {
        answer: { answers: [{ id: "q3", selected: ["B"] }] },
        reason: "chosen B",
      },
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);
    expect(access.ready()).toBe(false);
    expect(access.state()).toBe("required");
  });
});
