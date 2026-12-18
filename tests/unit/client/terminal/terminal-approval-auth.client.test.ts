/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { of, throwError } from "rxjs";
import { HarnessError } from "../../../../src/core/errors";
import type { HarnessApprovalSession } from "../../../../src/client/app/services/harness-api.client";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import { HarnessApprovalAccessService } from "../../../../src/client/app/services/harness-approval-access.service";
import {
  approvalErrorKey,
  isApprovalCredentialExpired,
  isApprovalUnauthorized,
} from "../../../../src/client/app/utils/errors";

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

function setGlobal(key: string, value: string): void {
  (globalThis as Record<string, unknown>)[key] = value;
}

function approvalSession(
  token = "nonce-1",
  header = "x-harness-approval-token",
): HarnessApprovalSession {
  return {
    token,
    expiresAt: Date.now() + 60_000,
    ttlMs: 60_000,
    actor: "human@example.test",
    header,
    singleUse: true,
  };
}

function interaction(
  kind: "question" | "approval",
  status = "pending",
): Record<string, unknown> {
  return {
    id: "i-1",
    sessionId: "session-1",
    kind,
    status,
    payload: {},
    createdAt: 1,
    updatedAt: 1,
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

function createApi(): { api: HarnessApiClient; http: FakeHttp } {
  const http: FakeHttp = {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  };
  const injector = Injector.create({
    providers: [{ provide: HttpClient, useValue: http }],
  });
  const api = runInInjectionContext(injector, () => new HarnessApiClient());
  return { api, http };
}

function createAccess(api: HarnessApiClient): HarnessApprovalAccessService {
  const injector = Injector.create({
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  return runInInjectionContext(
    injector,
    () => new HarnessApprovalAccessService(),
  );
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

function mockMintingHttp(
  http: FakeHttp,
  mutationResponse: () => unknown,
  header = "x-harness-approval-token",
): { sessionCalls: () => number } {
  let sessionCalls = 0;
  http.post.mockImplementation((url: string) => {
    if (url === `${BASE}/approvals/session`) {
      sessionCalls += 1;
      return of(approvalSession(`nonce-${sessionCalls}`, header));
    }
    return of(mutationResponse());
  });
  return { sessionCalls: () => sessionCalls };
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

describe("HarnessApiClient terminal approval answer", () => {
  it("mints and sends the approval header on an approval answer with no actor in the body", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    const { sessionCalls } = mockMintingHttp(http, () =>
      interaction("approval", "approved"),
    );

    await api.answerTerminalInteraction(
      "i-1",
      { approved: true, actor: "spoofed" } as never,
      "reviewed",
      { kind: "approval" },
    );

    expect(sessionCalls()).toBe(1);
    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/terminal/interactions/i-1/answer`,
        { answer: { approved: true }, reason: "reviewed" },
        { headers: { "x-harness-approval-token": "nonce-1" } },
      ],
    ]);
    const body = http.post.mock.calls[1][1] as Record<string, any>;
    expect(body).not.toHaveProperty("actor");
    expect(body.answer).not.toHaveProperty("actor");
    expect(Object.keys(body.answer)).toEqual(["approved"]);
  });

  it("treats an approval-shaped answer with missing kind as an approval", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    mockMintingHttp(http, () => interaction("approval", "rejected"));

    await api.answerTerminalInteraction("i-1", { approved: false });

    expect(http.post.mock.calls.map((call) => call[0])).toEqual([
      `${BASE}/approvals/session`,
      `${BASE}/terminal/interactions/i-1/answer`,
    ]);
    expect(http.post.mock.calls[1][1]).toEqual({
      answer: { approved: false },
    });
    expect(http.post.mock.calls[1][2]).toEqual({
      headers: { "x-harness-approval-token": "nonce-1" },
    });
  });

  it("honors the configured approval header returned by the session mint", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    mockMintingHttp(
      http,
      () => interaction("approval", "approved"),
      "x-custom-approval",
    );

    await api.answerTerminalInteraction(
      "i-1",
      { approved: true },
      undefined,
      { kind: "approval" },
    );

    expect(http.post.mock.calls[1][2]).toEqual({
      headers: { "x-custom-approval": "nonce-1" },
    });
  });

  it("sends an explicit nonce directly without minting or including an actor", async () => {
    const { api, http } = createApi();
    http.post.mockReturnValueOnce(of(interaction("approval", "approved")));

    await api.answerTerminalInteraction(
      "i-1",
      { approved: false, actor: "spoofed" } as never,
      undefined,
      { kind: "approval", credential: { nonce: "once-answer" } },
    );

    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/answer`,
      { answer: { approved: false } },
      { headers: { "x-harness-approval-token": "once-answer" } },
    );
  });

  it("refuses an approval answer when no credential is available without posting the mutation", async () => {
    const { api, http } = createApi();
    http.post.mockReturnValueOnce(
      throwError(() =>
        httpFailure(401, {
          code: "HarnessApprovalCredentialError",
          message: "valid human approval credential required",
        }),
      ),
    );

    const error = await rejectionOf(
      api.answerTerminalInteraction("i-1", { approved: true }),
    );

    expect(error.code).toBe(401);
    expect(isApprovalUnauthorized(error)).toBe(true);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0][0]).toBe(`${BASE}/approvals/session`);
  });
});

describe("HarnessApiClient terminal approval cancel", () => {
  it("sends the approval header on cancel with an explicit approval kind", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    mockMintingHttp(http, () => interaction("approval", "cancelled"));

    await api.cancelTerminalInteraction("i-1", "stop", {
      kind: "approval",
      credential: { nonce: "once-cancel" },
    });

    expect(http.get).not.toHaveBeenCalled();
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/cancel`,
      { reason: "stop" },
      { headers: { "x-harness-approval-token": "once-cancel" } },
    );
    const body = http.post.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
  });

  it("mints a nonce for an approval cancel when using a configured credential", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    const { sessionCalls } = mockMintingHttp(http, () =>
      interaction("approval", "cancelled"),
    );

    await api.cancelTerminalInteraction("i-1", "stop", { kind: "approval" });

    expect(sessionCalls()).toBe(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1/cancel`,
      { reason: "stop" },
      { headers: { "x-harness-approval-token": "nonce-1" } },
    );
  });

  it("resolves approval kind via GET /terminal/interactions/:id when kind is omitted", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    http.get.mockReturnValueOnce(of(interaction("approval", "pending")));
    mockMintingHttp(http, () => interaction("approval", "cancelled"));

    await api.cancelTerminalInteraction("i-1", "stop");

    expect(http.get).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/i-1`,
    );
    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/terminal/interactions/i-1/cancel`,
        { reason: "stop" },
        { headers: { "x-harness-approval-token": "nonce-1" } },
      ],
    ]);
  });
});

describe("HarnessApiClient terminal question interactions", () => {
  it("answers and cancels questions with no credential and no approval headers", async () => {
    const { api, http } = createApi();
    http.post.mockReturnValue(of(interaction("question", "answered")));

    await api.answerTerminalInteraction("q-1", {
      answers: [{ id: "q1", selected: ["A"] }],
    });
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-1/answer`,
      { answer: { answers: [{ id: "q1", selected: ["A"] }] } },
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);

    http.post.mockClear();
    await api.cancelTerminalInteraction("q-1", "stop", { kind: "question" });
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
  });

  it("resolves a question cancel kind via GET without minting an approval session", async () => {
    const { api, http } = createApi();
    http.get.mockReturnValueOnce(of(interaction("question", "pending")));
    http.post.mockReturnValueOnce(of(interaction("question", "cancelled")));

    await api.cancelTerminalInteraction("q-2");

    expect(http.get).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-2`,
    );
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/terminal/interactions/q-2/cancel`,
      {},
    );
    expect(http.post.mock.calls[0]).toHaveLength(2);
  });
});

describe("terminal approval error classification and invalidation", () => {
  it("classifies a generic 401 answer failure and invalidates the credential", async () => {
    const { api, http } = createApi();
    const access = createAccess(api);
    await manualNonce(access, "manual-once");
    http.post.mockReturnValueOnce(
      throwError(() =>
        httpFailure(401, {
          code: "HarnessApprovalCredentialError",
          message: "valid human approval credential required",
        }),
      ),
    );

    const error = await rejectionOf(
      api.answerTerminalInteraction(
        "a-1",
        { approved: true },
        undefined,
        { kind: "approval", credential: access.actionCredential() },
      ),
    );

    expect(error.code).toBe(401);
    expect(error.message).toContain("valid human approval credential required");
    expect(isApprovalUnauthorized(error)).toBe(true);
    expect(isApprovalCredentialExpired(error)).toBe(false);
    expect(approvalErrorKey(error)).toBe("harness.approvals.errors.unauthorized");

    access.invalidate(error);
    expect(access.ready()).toBe(false);
    expect(access.state()).toBe("error");
    expect(access.error()?.key).toBe("harness.approvals.auth.errors.unauthorized");
    expect(access.actionCredential()).toBeUndefined();
  });

  it("classifies an expired/reused nonce 401 from answer and cancel and invalidates", async () => {
    const expiredBody = {
      code: "ApprovalUnauthorizedError",
      message: "Approval nonce was already used or expired",
    };
    for (const mode of ["answer", "cancel"] as const) {
      const { api, http } = createApi();
      const access = createAccess(api);
      await manualNonce(access, "reused-nonce");
      http.post.mockReturnValueOnce(throwError(() => httpFailure(401, expiredBody)));

      const error =
        mode === "answer"
          ? await rejectionOf(
              api.answerTerminalInteraction(
                "a-2",
                { approved: false },
                undefined,
                { kind: "approval", credential: access.actionCredential() },
              ),
            )
          : await rejectionOf(
              api.cancelTerminalInteraction("c-1", "stop", {
                kind: "approval",
                credential: access.actionCredential(),
              }),
            );

      expect(error.code).toBe(401);
      expect(error.message).toContain("already used or expired");
      expect(isApprovalUnauthorized(error)).toBe(true);
      expect(isApprovalCredentialExpired(error)).toBe(true);
      expect(approvalErrorKey(error)).toBe("harness.approvals.errors.expired");

      access.invalidate(error);
      expect(access.ready()).toBe(false);
      expect(access.state()).toBe("error");
      expect(access.error()?.key).toBe("harness.approvals.auth.errors.expired");
      expect(access.actionCredential()).toBeUndefined();
    }
  });

  it("returns no approval error key for non-authorization failures", () => {
    expect(
      approvalErrorKey(new HarnessError("boom", "HarnessHttpError", 500)),
    ).toBeNull();
    expect(approvalErrorKey(new Error("plain"))).toBeNull();
  });
});
