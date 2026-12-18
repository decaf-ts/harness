/**
 * @jest-environment ./tests/unit/client/usage/jsdom-web-streams.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { Injector, runInInjectionContext } from "@angular/core";
import { of, throwError } from "rxjs";
import { HarnessError } from "../../../../src/core/errors";
import type {
  HarnessApprovalRequestedEvent,
  HarnessApprovalResolvedEvent,
  HarnessApprovalSession,
} from "../../../../src/client/app/services/harness-api.client";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import {
  errorStatus,
  isApprovalCredentialExpired,
  isApprovalUnauthorized,
  isApprovalUnavailable,
  isConflict,
  isDigestMismatch,
  isForbidden,
  isUnauthorized,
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

async function until(
  predicate: () => boolean,
  timeoutMs = 2000,
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("condition was not met before the timeout");
    }
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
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

describe("HarnessApiClient creator endpoints", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    jest.restoreAllMocks();
  });

  it("lists, creates, reads, deletes, and audits creator requests", async () => {
    const { api, http } = createApi();
    const row = { id: "req-1", prompt: "add plugin" };
    http.get.mockReturnValueOnce(of([row]));
    http.post.mockReturnValueOnce(of(row));
    http.get.mockReturnValueOnce(of(row));
    http.delete.mockReturnValueOnce(of({ id: "req-1", removed: true }));
    http.get.mockReturnValueOnce(of([{ id: "audit-1", stage: "create" }]));

    await expect(api.creatorRequests()).resolves.toEqual([row]);
    await expect(
      api.createCreatorRequest({
        prompt: "add plugin",
        action: "install",
        target: "@decaf-ts/harness-dummy",
        files: [{ path: "a.ts", content: "export const a = 1;" }],
      }),
    ).resolves.toEqual(row);
    await expect(api.creatorRequest("req/1")).resolves.toEqual(row);
    await expect(api.removeCreatorRequest("req/1")).resolves.toEqual({
      id: "req-1",
      removed: true,
    });
    await expect(api.creatorRequestAudit("req/1")).resolves.toEqual([
      { id: "audit-1", stage: "create" },
    ]);

    expect(http.get).toHaveBeenNthCalledWith(1, `${BASE}/creator/requests`);
    expect(http.post).toHaveBeenNthCalledWith(1, `${BASE}/creator/requests`, {
      prompt: "add plugin",
      action: "install",
      target: "@decaf-ts/harness-dummy",
      files: [{ path: "a.ts", content: "export const a = 1;" }],
    });
    expect(http.get).toHaveBeenNthCalledWith(
      2,
      `${BASE}/creator/requests/req%2F1`,
    );
    expect(http.delete).toHaveBeenCalledWith(
      `${BASE}/creator/requests/req%2F1`,
    );
    expect(http.get).toHaveBeenNthCalledWith(
      3,
      `${BASE}/creator/requests/req%2F1/audit`,
    );
  });

  it("plans with source files and advances build/cancel stages without approval auth", async () => {
    const { api, http } = apiWithPostEcho();
    const files = [{ path: "src/index.ts", content: "export {};" }];

    await api.planCreatorRequest("req-1", {
      action: "install",
      target: "demo",
      files,
    });
    await api.buildCreatorRequest("req-1");
    await api.cancelCreatorRequest("req-1");

    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/creator/requests/req-1/plan`,
        { action: "install", target: "demo", files },
      ],
      [`${BASE}/creator/requests/req-1/build`, {}],
      [`${BASE}/creator/requests/req-1/cancel`, {}],
    ]);
  });

  it("mints a fresh nonce for apply and rollback creator requests", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    const { sessionCalls } = mockMintingHttp(http, () => ({
      id: "req-1",
      status: "applied",
    }));

    await api.applyCreatorRequest("req-1");
    await api.rollbackCreatorRequest("req-1");

    expect(sessionCalls()).toBe(2);
    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/creator/requests/req-1/apply`,
        {},
        { headers: { "x-harness-approval-token": "nonce-1" } },
      ],
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/creator/requests/req-1/rollback`,
        {},
        { headers: { "x-harness-approval-token": "nonce-2" } },
      ],
    ]);
    const applyBody = http.post.mock.calls[1][1] as Record<string, unknown>;
    const rollbackBody = http.post.mock.calls[3][1] as Record<string, unknown>;
    expect(applyBody).not.toHaveProperty("actor");
    expect(rollbackBody).not.toHaveProperty("actor");
  });

  it("sends the approval body including previewDigest and no actor to /approve", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    mockMintingHttp(http, () => ({ id: "req-1", status: "approved" }));

    await api.approveCreatorRequest("req-1", {
      approved: true,
      note: "looks good",
      previewDigest: "digest-123",
    });

    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/creator/requests/req-1/approve`,
        {
          approved: true,
          note: "looks good",
          previewDigest: "digest-123",
        },
        { headers: { "x-harness-approval-token": "nonce-1" } },
      ],
    ]);
    const body = http.post.mock.calls[1][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
  });

  it("defaults plan overrides to an empty object when omitted", async () => {
    const { api, http } = apiWithPostEcho();

    await api.planCreatorRequest("req-1");

    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/creator/requests/req-1/plan`,
      {},
    );
  });
});

function apiWithPostEcho(): { api: HarnessApiClient; http: FakeHttp } {
  const created = createApi();
  created.http.post.mockImplementation(() => of({ id: "req-1" }));
  return created;
}

function mockMintingHttp(
  http: FakeHttp,
  mutationResponse: () => unknown = () => ({ id: "req-1" }),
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

describe("HarnessApiClient approval broker endpoints", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    jest.restoreAllMocks();
  });

  it("lists pending approvals, reads one snapshot, and posts a no-actor decision with a minted nonce header", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    const pending = [{ id: "ap-1", tool: "runner.run", args: {}, createdAt: 1 }];
    const snapshot = {
      id: "ap-1",
      status: "approved",
      request: pending[0],
      tool: { name: "runner.run" },
    };
    http.get.mockReturnValueOnce(of(pending));
    http.get.mockReturnValueOnce(of(snapshot));
    mockMintingHttp(http, () => snapshot);

    await expect(api.approvals()).resolves.toEqual(pending);
    await expect(api.approval("ap/1")).resolves.toEqual(snapshot);
    await expect(
      api.respondApproval("ap/1", {
        approved: true,
        reason: "reviewed",
        at: 123,
      }),
    ).resolves.toEqual(snapshot);

    expect(http.get).toHaveBeenNthCalledWith(1, `${BASE}/approvals`);
    expect(http.get).toHaveBeenNthCalledWith(
      2,
      `${BASE}/approvals/ap%2F1`,
    );
    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/session`,
        {},
        { headers: { "x-harness-approval-token": "static-approval" } },
      ],
      [
        `${BASE}/approvals/ap%2F1`,
        { approved: true, reason: "reviewed", at: 123 },
        { headers: { "x-harness-approval-token": "nonce-1" } },
      ],
    ]);
    const body = http.post.mock.calls[1][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
    expect(body.reason).toBe("reviewed");
    expect(body.at).toBe(123);
  });

  it("sends configured approval-token, desktop-secret, and bearer headers to POST /approvals/session", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "approval-static");
    let created = createApi();
    created.http.post.mockReturnValue(of(approvalSession("session-1")));
    await expect(created.api.approvalSession()).resolves.toMatchObject({
      token: "session-1",
      header: "x-harness-approval-token",
      singleUse: true,
    });
    expect(created.http.post).toHaveBeenCalledWith(
      `${BASE}/approvals/session`,
      {},
      { headers: { "x-harness-approval-token": "approval-static" } },
    );

    clearCredentialGlobals();
    setGlobal("HARNESS_DESKTOP_SECRET", "desktop-static");
    created = createApi();
    created.http.post.mockReturnValue(of(approvalSession("session-2")));
    await created.api.approvalSession();
    expect(created.http.post).toHaveBeenCalledWith(
      `${BASE}/approvals/session`,
      {},
      { headers: { "x-harness-desktop-secret": "desktop-static" } },
    );

    clearCredentialGlobals();
    setGlobal("HARNESS_API_TOKEN", "bearer-static");
    created = createApi();
    created.http.post.mockReturnValue(of(approvalSession("session-3")));
    await created.api.approvalSession();
    expect(created.http.post).toHaveBeenCalledWith(
      `${BASE}/approvals/session`,
      {},
      { headers: { Authorization: "Bearer bearer-static" } },
    );
  });

  it("sends an explicitly supplied static credential instead of the global credential", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "global-approval");
    const { api, http } = createApi();
    http.post.mockReturnValue(of(approvalSession("session-manual")));

    await api.approvalSession({ desktopSecret: "manual-desktop" });

    expect(http.post).toHaveBeenCalledWith(
      `${BASE}/approvals/session`,
      {},
      { headers: { "x-harness-desktop-secret": "manual-desktop" } },
    );
  });

  it("blocks respondApproval when session minting fails with 401", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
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
      api.respondApproval("ap-1", { approved: true }),
    );

    expect(error.code).toBe(401);
    expect(isApprovalUnauthorized(error)).toBe(true);
    expect(http.post).toHaveBeenCalledTimes(1);
    expect(http.post.mock.calls[0][0]).toBe(`${BASE}/approvals/session`);
  });

  it("surfaces a 401 expired-nonce error from the approval mutation", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    let sessionCalls = 0;
    http.post.mockImplementation((url: string) => {
      if (url === `${BASE}/approvals/session`) {
        sessionCalls += 1;
        return of(approvalSession(`nonce-${sessionCalls}`));
      }
      return throwError(() =>
        httpFailure(401, {
          code: "ApprovalUnauthorizedError",
          message: "Approval nonce was already used or expired",
        }),
      );
    });

    const error = await rejectionOf(
      api.respondApproval("ap-1", { approved: true }),
    );

    expect(error.code).toBe(401);
    expect(isApprovalUnauthorized(error)).toBe(true);
    expect(isApprovalCredentialExpired(error)).toBe(true);
    expect(error.message).toContain("already used or expired");
    expect(sessionCalls).toBe(1);
    expect(http.post).toHaveBeenCalledTimes(2);
  });

  it("mints a fresh nonce for each respondApproval action", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    const { sessionCalls } = mockMintingHttp(http, () => ({
      id: "ap-1",
      status: "approved",
    }));

    await api.respondApproval("ap-1", { approved: true });
    await api.respondApproval("ap-2", { approved: false });

    expect(sessionCalls()).toBe(2);
    expect(http.post.mock.calls.map((call) => call[0])).toEqual([
      `${BASE}/approvals/session`,
      `${BASE}/approvals/ap-1`,
      `${BASE}/approvals/session`,
      `${BASE}/approvals/ap-2`,
    ]);
    expect(http.post.mock.calls.map((call) => call[2])).toEqual([
      { headers: { "x-harness-approval-token": "static-approval" } },
      { headers: { "x-harness-approval-token": "nonce-1" } },
      { headers: { "x-harness-approval-token": "static-approval" } },
      { headers: { "x-harness-approval-token": "nonce-2" } },
    ]);
  });

  it("blocks creator approve, apply, and rollback when session minting fails", async () => {
    const invocations = [
      (api: HarnessApiClient) =>
        api.approveCreatorRequest("req-1", { approved: true }),
      (api: HarnessApiClient) => api.applyCreatorRequest("req-1"),
      (api: HarnessApiClient) => api.rollbackCreatorRequest("req-1"),
    ];
    for (const invoke of invocations) {
      clearCredentialGlobals();
      setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
      const { api, http } = createApi();
      http.post.mockReturnValue(
        throwError(() =>
          httpFailure(401, {
            code: "HarnessApprovalCredentialError",
            message: "valid human approval credential required",
          }),
        ),
      );

      const error = await rejectionOf(invoke(api));

      expect(error.code).toBe(401);
      expect(isApprovalUnauthorized(error)).toBe(true);
      expect(http.post).toHaveBeenCalledTimes(1);
      expect(http.post.mock.calls[0][0]).toBe(`${BASE}/approvals/session`);
    }
  });

  it("uses an explicit one-time nonce directly without minting a session", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    http.post.mockImplementation(() =>
      of({ id: "req-1", status: "approved" }),
    );

    await api.respondApproval(
      "ap-1",
      { approved: true },
      { credential: { nonce: "once-ap" } },
    );
    await api.approveCreatorRequest(
      "req-1",
      { approved: true },
      { credential: { nonce: "once-approve" } },
    );
    await api.applyCreatorRequest("req-1", {
      credential: { nonce: "once-apply" },
    });
    await api.rollbackCreatorRequest("req-1", {
      credential: { nonce: "once-rollback" },
    });

    expect(http.post.mock.calls).toEqual([
      [
        `${BASE}/approvals/ap-1`,
        { approved: true },
        { headers: { "x-harness-approval-token": "once-ap" } },
      ],
      [
        `${BASE}/creator/requests/req-1/approve`,
        { approved: true },
        { headers: { "x-harness-approval-token": "once-approve" } },
      ],
      [
        `${BASE}/creator/requests/req-1/apply`,
        {},
        { headers: { "x-harness-approval-token": "once-apply" } },
      ],
      [
        `${BASE}/creator/requests/req-1/rollback`,
        {},
        { headers: { "x-harness-approval-token": "once-rollback" } },
      ],
    ]);
    expect(
      http.post.mock.calls.some((call) =>
        String(call[0]).endsWith("/approvals/session"),
      ),
    ).toBe(false);
  });

  it("refuses to mint a session from a one-time nonce", async () => {
    const { api, http } = createApi();

    const error = await rejectionOf(
      api.approvalSession({ nonce: "once-only" }),
    );

    expect(error.code).toBe(401);
    expect(isApprovalUnauthorized(error)).toBe(true);
    expect(http.post).not.toHaveBeenCalled();
  });
});

describe("HarnessApiClient.startApprovalStream", () => {
  let originalFetch: unknown;

  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
    originalFetch = (globalThis as Record<string, unknown>)["fetch"];
  });

  afterEach(() => {
    (globalThis as Record<string, unknown>)["fetch"] = originalFetch;
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    jest.restoreAllMocks();
  });

  it("parses approval/requested and approval/resolved frames and aborts cleanly", async () => {
    const { api } = createApi();
    const encoder = new TextEncoder();
    const requested = {
      id: "ap-1",
      request: {
        id: "ap-1",
        tool: "runner.run",
        args: { previewDigest: "digest-abc" },
        sessionId: "sess-1",
        createdAt: 1000,
      },
      tool: {
        name: "runner.run",
        description: "Run a guarded command",
        parameters: { command: { type: "string" } },
      },
    };
    const resolved = {
      id: "ap-1",
      request: requested.request,
      tool: requested.tool,
      decision: {
        id: "ap-1",
        approved: true,
        actor: "web-human",
        reason: "looks right",
        at: 2000,
      },
    };
    const sseBody =
      `event: approval/requested\ndata: ${JSON.stringify(requested)}\n\n` +
      `event: approval/resolved\ndata: ${JSON.stringify(resolved)}\n\n`;

    let controllerRef: ReadableStreamDefaultController<Uint8Array> | undefined;
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const signal = init?.signal ?? new AbortController().signal;
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controllerRef = controller;
          signal.addEventListener("abort", () => {
            try {
              controller.error(new DOMException("aborted", "AbortError"));
            } catch {
              // Stream already closed.
            }
          });
        },
      });
      return {
        ok: true,
        status: 200,
        body: stream,
      } as unknown as Response;
    });
    (globalThis as Record<string, unknown>)["fetch"] = fetchMock;

    const requestedEvents: HarnessApprovalRequestedEvent[] = [];
    const resolvedEvents: HarnessApprovalResolvedEvent[] = [];
    const errors: unknown[] = [];
    let closed = false;

    const stream = api.startApprovalStream({
      onRequested: (event) => requestedEvents.push(event),
      onResolved: (event) => resolvedEvents.push(event),
      onError: (error) => errors.push(error),
      onClose: () => {
        closed = true;
      },
    });

    await stream.ready;
    await until(() => controllerRef !== undefined);
    controllerRef?.enqueue(encoder.encode(sseBody));

    await until(() => resolvedEvents.length === 1);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${BASE}/sse/approvals/stream`);
    expect(init?.headers).toMatchObject({ Accept: "text/event-stream" });

    expect(requestedEvents).toHaveLength(1);
    expect(requestedEvents[0]).toEqual({
      id: "ap-1",
      request: {
        id: "ap-1",
        tool: "runner.run",
        args: { previewDigest: "digest-abc" },
        sessionId: "sess-1",
        createdAt: 1000,
      },
      tool: {
        name: "runner.run",
        description: "Run a guarded command",
        parameters: { command: { type: "string" } },
      },
    });
    expect(resolvedEvents).toEqual([resolved]);
    expect(errors).toEqual([]);

    stream.controller.abort();
    await until(() => closed);
    expect(stream.controller.signal.aborted).toBe(true);
    expect(errors).toEqual([]);
    await expect(stream.ready).resolves.toBeUndefined();
  });

  it("normalizes a request frame without an explicit id or tool block", async () => {
    const { api } = createApi();
    const encoder = new TextEncoder();
    const sseBody =
      `event: approval/requested\ndata: ${JSON.stringify({
        id: "ap-2",
        tool: "creator.apply",
        args: { previewDigest: "digest-2" },
        createdAt: 5000,
      })}\n\n`;
    const fetchMock = jest.fn(async (_url: string, init?: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(encoder.encode(sseBody));
          (init?.signal as AbortSignal | undefined)?.addEventListener(
            "abort",
            () => {
              try {
                controller.error(new DOMException("aborted", "AbortError"));
              } catch {
                // already closed
              }
            },
          );
        },
      });
      return {
        ok: true,
        status: 200,
        body: stream,
      } as unknown as Response;
    });
    (globalThis as Record<string, unknown>)["fetch"] = fetchMock;

    const requestedEvents: HarnessApprovalRequestedEvent[] = [];
    const stream = api.startApprovalStream({
      onRequested: (event) => requestedEvents.push(event),
      onError: () => undefined,
    });
    await stream.ready;
    await until(() => requestedEvents.length === 1);

    expect(requestedEvents[0].id).toBe("ap-2");
    expect(requestedEvents[0].request.tool).toBe("creator.apply");
    expect(requestedEvents[0].request.sessionId).toBeUndefined();
    expect(requestedEvents[0].tool).toEqual({ name: "creator.apply" });
    stream.controller.abort();
  });

  it("ignores malformed approval frames and rejects ready on a non-OK response", async () => {
    const { api } = createApi();
    const encoder = new TextEncoder();
    let controllerRef:
      | ReadableStreamDefaultController<Uint8Array>
      | undefined;
    const okFetch = jest.fn(async (_url: string, init?: RequestInit) => {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controllerRef = controller;
          (init?.signal as AbortSignal | undefined)?.addEventListener(
            "abort",
            () => {
              try {
                controller.error(new DOMException("aborted", "AbortError"));
              } catch {
                // already closed
              }
            },
          );
        },
      });
      return {
        ok: true,
        status: 200,
        body: stream,
      } as unknown as Response;
    });
    (globalThis as Record<string, unknown>)["fetch"] = okFetch;

    const requestedEvents: HarnessApprovalRequestedEvent[] = [];
    const resolvedEvents: HarnessApprovalResolvedEvent[] = [];
    const stream = api.startApprovalStream({
      onRequested: (event) => requestedEvents.push(event),
      onResolved: (event) => resolvedEvents.push(event),
      onError: () => undefined,
    });
    await stream.ready;
    await until(() => controllerRef !== undefined);
    controllerRef?.enqueue(
      encoder.encode(
        `event: approval/requested\ndata: {"id":"missing-tool"}\n\n` +
          `event: approval/resolved\ndata: ${JSON.stringify({
            id: "ap-3",
            request: { id: "ap-3", tool: "shell", args: {}, createdAt: 1 },
          })}\n\n`,
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(requestedEvents).toEqual([]);
    expect(resolvedEvents).toEqual([]);
    stream.controller.abort();

    const failingFetch = jest.fn(async () => ({
      ok: false,
      status: 503,
      body: null,
    }));
    (globalThis as Record<string, unknown>)["fetch"] = failingFetch;
    const errors: unknown[] = [];
    const failing = api.startApprovalStream({
      onError: (error) => errors.push(error),
    });
    await expect(failing.ready).rejects.toMatchObject({ code: 503 });
    expect(errors).toHaveLength(1);
    expect((errors[0] as HarnessError).code).toBe(503);
  });
});

describe("client error helpers and HTTP detail mapping", () => {
  beforeEach(() => {
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = BASE;
  });

  afterEach(() => {
    delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
    jest.restoreAllMocks();
  });

  it("maps status, conflict, digest mismatch, and approval-unavailable predicates", () => {
    const conflict = new HarnessError(
      "Preview digest mismatch",
      "HarnessHttpError",
      409,
    );
    const digestNamed = new HarnessError(
      "CreatorPreviewDigestMismatch",
      "HarnessHttpError",
      500,
    );
    const unavailable = new HarnessError(
      "Approval channel is unavailable (APPROVAL_UNAVAILABLE)",
      "HarnessHttpError",
      503,
    );

    expect(errorStatus(conflict)).toBe(409);
    expect(errorStatus(new Error("plain"))).toBeUndefined();
    expect(errorStatus({ code: 409 })).toBeUndefined();
    expect(isConflict(conflict)).toBe(true);
    expect(isConflict(new HarnessError("nope", "HarnessHttpError", 404))).toBe(
      false,
    );
    expect(isDigestMismatch(conflict)).toBe(true);
    expect(isDigestMismatch(digestNamed)).toBe(true);
    expect(
      isDigestMismatch(new HarnessError("conflict", "HarnessHttpError", 409)),
    ).toBe(false);
    expect(isApprovalUnavailable(unavailable)).toBe(true);
    expect(
      isApprovalUnavailable(
        new HarnessError("approval unavailable", "HarnessHttpError", 503),
      ),
    ).toBe(true);
    expect(
      isApprovalUnavailable(new HarnessError("other", "HarnessHttpError", 500)),
    ).toBe(false);
  });

  it("classifies unauthorized, forbidden, approval-auth, and expired-credential errors", () => {
    const unauthorized = new HarnessError(
      "unauthenticated",
      "HarnessHttpError",
      401,
    );
    const forbidden = new HarnessError("forbidden", "HarnessHttpError", 403);
    const serverError = new HarnessError(
      "server broke",
      "HarnessHttpError",
      500,
    );
    const namedUnauthorized = new HarnessError(
      "ApprovalUnauthorizedError",
      "HarnessClientError",
      500,
    );
    const credentialNamed = new HarnessError(
      "HarnessApprovalCredentialError",
      "HarnessClientError",
      500,
    );

    expect(isUnauthorized(unauthorized)).toBe(true);
    expect(isUnauthorized(forbidden)).toBe(false);
    expect(isForbidden(forbidden)).toBe(true);
    expect(isForbidden(unauthorized)).toBe(false);
    expect(isApprovalUnauthorized(unauthorized)).toBe(true);
    expect(isApprovalUnauthorized(forbidden)).toBe(true);
    expect(isApprovalUnauthorized(namedUnauthorized)).toBe(true);
    expect(isApprovalUnauthorized(credentialNamed)).toBe(true);
    expect(
      isApprovalUnauthorized(
        new Error("a valid human approval credential is required"),
      ),
    ).toBe(true);
    expect(
      isApprovalUnauthorized(new Error("human approval requires a credential")),
    ).toBe(true);
    expect(isApprovalUnauthorized(serverError)).toBe(false);

    expect(
      isApprovalCredentialExpired(new Error("approval nonce expired")),
    ).toBe(true);
    expect(
      isApprovalCredentialExpired(
        new Error("a one-time approval nonce cannot mint another approval session"),
      ),
    ).toBe(true);
    expect(
      isApprovalCredentialExpired(new Error("nonce was already used")),
    ).toBe(true);
    expect(isApprovalCredentialExpired(new Error("replay detected"))).toBe(true);
    expect(isApprovalCredentialExpired(serverError)).toBe(false);
  });

  it("appends the body error code when mapping an HTTP failure", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    http.post.mockImplementation((url: string) => {
      if (url === `${BASE}/approvals/session`) {
        return of(approvalSession("nonce-1"));
      }
      return throwError(() =>
        httpFailure(409, {
          message: "Preview digest does not match the stored preview",
          code: "CreatorPreviewDigestMismatch",
        }),
      );
    });

    const error = await rejectionOf(api.applyCreatorRequest("req-1"));

    expect(http.post.mock.calls.map((call) => call[0])).toEqual([
      `${BASE}/approvals/session`,
      `${BASE}/creator/requests/req-1/apply`,
    ]);
    expect(error.code).toBe(409);
    expect(error.message).toContain(
      "Preview digest does not match the stored preview",
    );
    expect(error.message).toContain("(CreatorPreviewDigestMismatch)");
    expect(error.message).toContain("(HTTP 409)");
    expect(isDigestMismatch(error)).toBe(true);
    expect(isConflict(error)).toBe(true);
  });

  it("maps an APPROVAL_UNAVAILABLE code-only body", async () => {
    setGlobal("HARNESS_APPROVAL_TOKEN", "static-approval");
    const { api, http } = createApi();
    http.post.mockImplementation((url: string) => {
      if (url === `${BASE}/approvals/session`) {
        return of(approvalSession("nonce-1"));
      }
      return throwError(() =>
        httpFailure(503, { code: "APPROVAL_UNAVAILABLE" }),
      );
    });

    const error = await rejectionOf(api.applyCreatorRequest("req-1"));

    expect(http.post.mock.calls.map((call) => call[0])).toEqual([
      `${BASE}/approvals/session`,
      `${BASE}/creator/requests/req-1/apply`,
    ]);
    expect(error.code).toBe(503);
    expect(error.message).toContain("APPROVAL_UNAVAILABLE");
    expect(isApprovalUnavailable(error)).toBe(true);
  });
});
