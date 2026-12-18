/**
 * @jest-environment ./tests/unit/client/core/script-realm/jsdom.environment.cjs
 */
import "@angular/compiler";
import "reflect-metadata";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

jest.mock("@decaf-ts/for-angular", () => {
  const { Pipe } = jest.requireActual<typeof import("@angular/core")>(
    "@angular/core",
  );
  class DecafTranslatePipeStub {
    transform(value: unknown): string {
      return value === undefined || value === null ? "" : String(value);
    }
  }
  Pipe({ name: "translate", standalone: true, pure: false })(
    DecafTranslatePipeStub,
  );
  return { DecafTranslatePipe: DecafTranslatePipeStub };
});

import { ɵresolveComponentResources as resolveComponentResources } from "@angular/core";
import { ComponentFixture, TestBed } from "@angular/core/testing";
import {
  BrowserDynamicTestingModule,
  platformBrowserDynamicTesting,
} from "@angular/platform-browser-dynamic/testing";
import { HarnessError } from "../../../../src/core/errors";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type {
  HarnessApprovalDecision,
  HarnessApprovalRequest,
  HarnessApprovalResolvedEvent,
  HarnessApprovalSession,
  HarnessApprovalSnapshot,
  HarnessApprovalStreamHandlers,
  HarnessApprovalTool,
} from "../../../../src/client/app/services/harness-api.client";
import { ApprovalBrokerComponent } from "../../../../src/client/app/pages/plugins/approval-broker.component";

const COMPONENT_DIR = resolve(
  __dirname,
  "../../../../src/client/app/pages/plugins",
);
const T0 = Date.parse("2026-12-01T09:00:00.000Z");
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

function approvalSession(token = "nonce-1"): HarnessApprovalSession {
  return {
    token,
    expiresAt: Date.now() + 60_000,
    ttlMs: 60_000,
    actor: "human@example.test",
    header: "x-harness-approval-token",
    singleUse: true,
  };
}

function approvalRequest(
  overrides: Partial<HarnessApprovalRequest> = {},
): HarnessApprovalRequest {
  return {
    id: "ap-1",
    tool: "creator.apply",
    sessionId: "sess-1",
    createdAt: T0,
    args: {
      previewDigest: "digest-abc",
      diff: "+ added index.js",
      surfaces: ["workspace", "files"],
      nested: { command: "npm test" },
    },
    ...overrides,
  };
}

interface StreamController {
  handlers: HarnessApprovalStreamHandlers;
  controller: AbortController;
  ready: Promise<void>;
  resolveReady(): void;
  rejectReady(error: unknown): void;
}

interface MockApi {
  approvals: jest.Mock;
  approvalSession: jest.Mock;
  respondApproval: jest.Mock;
  startApprovalStream: jest.Mock;
}

function createMockApi(
  options: {
    approvals?: HarnessApprovalRequest[];
    streamReady?: Promise<void>;
    deferStreamReady?: boolean;
  } = {},
): {
  api: MockApi;
  streams: StreamController[];
} {
  const streams: StreamController[] = [];
  const api: MockApi = {
    approvals: jest.fn().mockResolvedValue(options.approvals ?? []),
    approvalSession: jest.fn().mockResolvedValue(approvalSession()),
    respondApproval: jest.fn(),
    startApprovalStream: jest.fn((handlers: HarnessApprovalStreamHandlers) => {
      const controller = new AbortController();
      let resolveReady: () => void = () => undefined;
      let rejectReady: (error: unknown) => void = () => undefined;
      const ready =
        options.streamReady ??
        (options.deferStreamReady
          ? new Promise<void>((resolveReadyFn, rejectReadyFn) => {
              resolveReady = resolveReadyFn;
              rejectReady = rejectReadyFn;
            })
          : Promise.resolve());
      streams.push({
        handlers,
        controller,
        ready,
        resolveReady,
        rejectReady,
      });
      return { controller, ready };
    }),
  };
  return { api, streams };
}

async function settle(fixture: ComponentFixture<ApprovalBrokerComponent>): Promise<void> {
  await new Promise((done) => setTimeout(done, 0));
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
}

async function mount(api: MockApi): Promise<{
  fixture: ComponentFixture<ApprovalBrokerComponent>;
  component: ApprovalBrokerComponent;
  root: HTMLElement;
}> {
  TestBed.configureTestingModule({
    imports: [ApprovalBrokerComponent],
    providers: [{ provide: HarnessApiClient, useValue: api }],
  });
  const fixture = TestBed.createComponent(ApprovalBrokerComponent);
  const component = fixture.componentInstance;
  fixture.detectChanges();
  await settle(fixture);
  return {
    fixture,
    component,
    root: fixture.nativeElement as HTMLElement,
  };
}

function byTestId<T extends HTMLElement = HTMLElement>(
  root: HTMLElement,
  testId: string,
): T | null {
  return root.querySelector(`[data-testid="${testId}"]`) as T | null;
}

function button(root: ParentNode, text: string): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll("button")).find((candidate) =>
    (candidate.textContent ?? "").includes(text),
  );
  if (!match) throw new Error(`button containing "${text}" was not found`);
  return match as HTMLButtonElement;
}

function row(root: HTMLElement, id: string): HTMLElement | null {
  return root.querySelector(`[data-approval-id="${id}"]`) as HTMLElement | null;
}

function setReason(
  fixture: ComponentFixture<ApprovalBrokerComponent>,
  root: HTMLElement,
  id: string,
  reason: string,
): void {
  const input = root.querySelector(`#approval-reason-${id}`) as HTMLInputElement;
  expect(input).not.toBeNull();
  input.value = reason;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
}

function setCredentialKind(
  fixture: ComponentFixture<ApprovalBrokerComponent>,
  root: HTMLElement,
  kind: "approval-token" | "desktop-secret" | "nonce",
): void {
  const select = byTestId<HTMLSelectElement>(root, "approval-credential-kind");
  expect(select).not.toBeNull();
  select!.value = kind;
  select!.dispatchEvent(new Event("change", { bubbles: true }));
  fixture.detectChanges();
}

function setCredentialValue(
  fixture: ComponentFixture<ApprovalBrokerComponent>,
  root: HTMLElement,
  value: string,
): void {
  const input = byTestId<HTMLInputElement>(root, "approval-credential-input");
  expect(input).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
}

async function verifyCredential(
  fixture: ComponentFixture<ApprovalBrokerComponent>,
  root: HTMLElement,
  kind: "approval-token" | "desktop-secret" | "nonce",
  value: string,
): Promise<void> {
  setCredentialKind(fixture, root, kind);
  setCredentialValue(fixture, root, value);
  const submit = byTestId<HTMLButtonElement>(root, "approval-authenticate");
  expect(submit).not.toBeNull();
  expect(submit?.disabled).toBe(false);
  submit!.click();
  await settle(fixture);
}

function snapshotFor(
  request: HarnessApprovalRequest,
  approved: boolean,
  tool: HarnessApprovalTool = { name: request.tool },
): HarnessApprovalSnapshot {
  return {
    id: request.id,
    status: approved ? "approved" : "rejected",
    request,
    tool,
    decision: {
      id: request.id,
      approved,
      actor: "web-human",
      at: T0,
    },
  };
}

beforeAll(async () => {
  TestBed.initTestEnvironment(
    BrowserDynamicTestingModule,
    platformBrowserDynamicTesting(),
  );
  await resolveComponentResources((url) =>
    Promise.resolve(
      readFileSync(resolve(COMPONENT_DIR, url.split("/").pop() ?? ""), "utf8"),
    ),
  );
});

beforeEach(() => {
  clearCredentialGlobals();
  (globalThis as Record<string, unknown>)["HARNESS_APPROVAL_TOKEN"] =
    "approval-static";
});

afterEach(() => {
  clearCredentialGlobals();
  TestBed.resetTestingModule();
  jest.clearAllMocks();
});

describe("ApprovalBrokerComponent pending list and details", () => {
  it("loads pending approvals and renders tool, session, preview digest, diff, surfaces, raw args, and reason input", async () => {
    const request = approvalRequest();
    const { api, streams } = createMockApi({ approvals: [request] });
    const { component, root } = await mount(api);

    expect(api.approvals).toHaveBeenCalledTimes(1);
    expect(api.respondApproval).not.toHaveBeenCalled();
    expect(streams).toHaveLength(1);
    expect(component.pending()).toHaveLength(1);
    expect(component.state()).toBe("ready");
    expect(byTestId(root, "approval-auth-ready")).not.toBeNull();
    expect(byTestId(root, "approval-broker")).not.toBeNull();
    expect(byTestId(root, "approval-pending-count")?.textContent).toContain("1");

    const item = row(root, "ap-1");
    expect(item).not.toBeNull();
    expect(item?.getAttribute("data-approval-tool")).toBe("creator.apply");
    expect(item?.textContent).toContain("creator.apply");
    expect(item?.textContent).toContain("sess-1");
    expect(item?.textContent).toContain("digest-abc");
    expect(item?.textContent).toContain("+ added index.js");
    expect(item?.textContent).toContain("workspace, files");

    const pre = item?.querySelector("details pre") as HTMLElement | null;
    expect(pre?.textContent).toContain('"previewDigest": "digest-abc"');
    expect(pre?.textContent).toContain('"command": "npm test"');
    expect(item?.querySelector("#approval-reason-ap-1")).not.toBeNull();
    expect(
      button(item as HTMLElement, "harness.approvals.approve"),
    ).not.toBeNull();
    expect(button(item as HTMLElement, "harness.approvals.deny")).not.toBeNull();
    expect(root.querySelector('[role="list"]')).not.toBeNull();
    expect(item?.getAttribute("role")).toBe("listitem");
    expect(api.respondApproval).not.toHaveBeenCalled();
  });

  it("extracts nested digest, diff, and surface details from the args", async () => {
    const { api } = createMockApi();
    const { component } = await mount(api);

    expect(
      component.details(
        approvalRequest({
          args: {
            preview: { digest: "nested-digest", manifest: { capabilities: ["panel"] } },
            changes: "- old\n+ new",
          },
        }),
      ),
    ).toEqual({
      previewDigest: "nested-digest",
      diff: "- old\n+ new",
      surfaces: "panel",
    });
    expect(
      component.details(
        approvalRequest({
          args: {
            plan: { planHash: "plan-hash" },
            previewDiff: { added: 1 },
            pluginName: "@decaf-ts/harness-demo",
          },
        }),
      ),
    ).toEqual({
      previewDigest: "plan-hash",
      diff: '{\n  "added": 1\n}',
      surfaces: "@decaf-ts/harness-demo",
    });
    expect(component.details(approvalRequest({ args: {} }))).toBeNull();
    expect(
      component.details(
        approvalRequest({
          args: {
            surface: "sidebar",
            target: "@decaf-ts/harness-files",
            packageName: "@decaf-ts/harness-files",
          },
        }),
      ),
    ).toEqual({ surfaces: "sidebar" });
    expect(component.argumentsText(approvalRequest({ args: null }))).toBe("{}");
    expect(
      component.argumentsText(approvalRequest({ args: ["a", "b"] })),
    ).toBe("a, b");
    expect(component.formatParameters({ answer: { type: "boolean" } })).toContain(
      '"answer"',
    );
  });

  it("shows the empty state without role=list when no approvals are pending", async () => {
    const { api } = createMockApi({ approvals: [] });
    const { root } = await mount(api);

    expect(byTestId(root, "approval-empty")?.textContent).toContain(
      "harness.approvals.empty",
    );
    expect(byTestId(root, "approval-pending-count")?.textContent).toContain("0");
    expect(root.querySelector('[role="list"]')).toBeNull();
    expect(root.querySelector('[role="listitem"]')).toBeNull();
  });

  it("shows loading until the approvals request settles", async () => {
    let resolveApprovals!: (value: HarnessApprovalRequest[]) => void;
    const pending = new Promise<HarnessApprovalRequest[]>((resolved) => {
      resolveApprovals = resolved;
    });
    const { api } = createMockApi({
      streamReady: new Promise<void>(() => undefined),
    });
    api.approvals.mockReturnValue(pending);

    TestBed.configureTestingModule({
      imports: [ApprovalBrokerComponent],
      providers: [{ provide: HarnessApiClient, useValue: api }],
    });
    const fixture = TestBed.createComponent(ApprovalBrokerComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance.state()).toBe("loading");
    expect(root.textContent).toContain("harness.approvals.loading");

    resolveApprovals([approvalRequest()]);
    await settle(fixture);
    expect(fixture.componentInstance.state()).toBe("ready");
    expect(row(root, "ap-1")).not.toBeNull();
  });
});

describe("ApprovalBrokerComponent explicit decisions", () => {
  it("approves without an actor field and with the optional reason", async () => {
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval.mockResolvedValue(snapshotFor(request, true));
    const { fixture, root } = await mount(api);

    setReason(fixture, root, "ap-1", "reviewed the diff");
    expect(fixture.componentInstance.reasonFor("ap-1")).toBe("reviewed the diff");

    button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve").click();
    await settle(fixture);

    expect(api.respondApproval).toHaveBeenCalledTimes(1);
    expect(api.respondApproval).toHaveBeenCalledWith("ap-1", {
      approved: true,
      reason: "reviewed the diff",
    });
    const body = api.respondApproval.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
    expect(api.respondApproval.mock.calls[0][2]).toBeUndefined();
    expect(row(root, "ap-1")).toBeNull();
    expect(byTestId(root, "approval-notice")?.textContent).toContain(
      "harness.approvals.notice.approved",
    );
    expect(fixture.componentInstance.reasonFor("ap-1")).toBe("");
  });

  it("denies without sending a reason key or actor when the input is blank", async () => {
    const request = approvalRequest({ id: "ap-2" });
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval.mockResolvedValue(snapshotFor(request, false));
    const { fixture, root } = await mount(api);

    button(row(root, "ap-2") as HTMLElement, "harness.approvals.deny").click();
    await settle(fixture);

    expect(api.respondApproval).toHaveBeenCalledTimes(1);
    expect(api.respondApproval).toHaveBeenCalledWith("ap-2", {
      approved: false,
    });
    const body = api.respondApproval.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("actor");
    expect(body).not.toHaveProperty("reason");
    expect(row(root, "ap-2")).toBeNull();
    expect(byTestId(root, "approval-notice")?.textContent).toContain(
      "harness.approvals.notice.rejected",
    );
  });

  it("never auto-approves on mount or after an SSE request arrives", async () => {
    const { api, streams } = createMockApi({ approvals: [approvalRequest()] });
    const { fixture, root } = await mount(api);
    await settle(fixture);

    streams[0].handlers.onRequested?.({
      id: "ap-sse",
      request: approvalRequest({ id: "ap-sse" }),
      tool: { name: "creator.apply" },
    });
    await settle(fixture);

    expect(row(root, "ap-sse")).not.toBeNull();
    expect(api.respondApproval).not.toHaveBeenCalled();
    expect(api.approvals).toHaveBeenCalledTimes(1);
  });
});

describe("ApprovalBrokerComponent authentication and authorization", () => {
  it("shows the auth-required panel and disables approve/deny when unauthenticated", async () => {
    clearCredentialGlobals();
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    const { component, fixture, root } = await mount(api);

    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    expect(byTestId(root, "approval-auth-ready")).toBeNull();
    expect(component.approvalAccess.ready()).toBe(false);
    const item = row(root, "ap-1") as HTMLElement;
    const approve = button(item, "harness.approvals.approve");
    const deny = button(item, "harness.approvals.deny");
    expect(approve.disabled).toBe(true);
    expect(deny.disabled).toBe(true);
    expect(approve.getAttribute("aria-disabled")).toBe("true");
    expect(deny.getAttribute("aria-disabled")).toBe("true");

    approve.click();
    await settle(fixture);
    expect(api.respondApproval).not.toHaveBeenCalled();

    await component.respond(request, true);
    await settle(fixture);
    expect(api.respondApproval).not.toHaveBeenCalled();
    expect(byTestId(root, "approval-error")?.textContent).toContain(
      "harness.approvals.auth.required",
    );
  });

  it.each([
    {
      kind: "approval-token" as const,
      value: "manual-approval",
      credential: { approvalToken: "manual-approval" },
    },
    {
      kind: "desktop-secret" as const,
      value: "manual-desktop",
      credential: { desktopSecret: "manual-desktop" },
    },
  ])(
    "verifies a manual $kind credential via approvalSession, marks ready, and passes it as the third respondApproval argument",
    async ({ kind, value, credential }) => {
      clearCredentialGlobals();
      const request = approvalRequest();
      const { api } = createMockApi({ approvals: [request] });
      api.respondApproval.mockResolvedValue(snapshotFor(request, true));
      const { fixture, root } = await mount(api);

      await verifyCredential(fixture, root, kind, value);

      expect(api.approvalSession).toHaveBeenCalledTimes(1);
      expect(api.approvalSession).toHaveBeenCalledWith(credential);
      expect(api.respondApproval).not.toHaveBeenCalled();
      expect(byTestId(root, "approval-auth-required")).toBeNull();
      expect(byTestId(root, "approval-auth-ready")).not.toBeNull();

      const approve = button(
        row(root, "ap-1") as HTMLElement,
        "harness.approvals.approve",
      );
      expect(approve.disabled).toBe(false);
      approve.click();
      await settle(fixture);

      expect(api.respondApproval).toHaveBeenCalledTimes(1);
      expect(api.respondApproval).toHaveBeenCalledWith(
        "ap-1",
        { approved: true },
        { credential },
      );
      expect(row(root, "ap-1")).toBeNull();
    },
  );

  it("accepts a one-time nonce without calling approvalSession and clears it after a successful action", async () => {
    clearCredentialGlobals();
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval.mockResolvedValue(snapshotFor(request, true));
    const { fixture, root } = await mount(api);

    await verifyCredential(fixture, root, "nonce", "once-nonce");

    expect(api.approvalSession).not.toHaveBeenCalled();
    expect(byTestId(root, "approval-auth-required")).toBeNull();
    expect(byTestId(root, "approval-auth-ready")).not.toBeNull();
    button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve").click();
    await settle(fixture);

    expect(api.respondApproval).toHaveBeenCalledWith(
      "ap-1",
      { approved: true },
      { credential: { nonce: "once-nonce" } },
    );
    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    expect(byTestId(root, "approval-auth-ready")).toBeNull();
  });

  it.each([
    {
      status: 401,
      message: "valid human approval credential required",
      key: "harness.approvals.auth.errors.unauthorized",
    },
    {
      status: 401,
      message: "approval nonce expired",
      key: "harness.approvals.auth.errors.expired",
    },
  ])(
    "keeps authentication required and reports $key when credential verification fails ($status)",
    async ({ status, message, key }) => {
      clearCredentialGlobals();
      const request = approvalRequest();
      const { api } = createMockApi({ approvals: [request] });
      api.approvalSession.mockRejectedValueOnce(
        new HarnessError(message, "HarnessHttpError", status),
      );
      const { fixture, root } = await mount(api);

      await verifyCredential(fixture, root, "approval-token", "bad-credential");

      expect(api.approvalSession).toHaveBeenCalledWith({
        approvalToken: "bad-credential",
      });
      expect(byTestId(root, "approval-auth-required")).not.toBeNull();
      expect(byTestId(root, "approval-auth-error")?.textContent).toContain(key);
      expect(
        byTestId<HTMLButtonElement>(root, "approval-authenticate")?.disabled,
      ).toBe(true);
      expect(
        button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve")
          .disabled,
      ).toBe(true);
      expect(api.respondApproval).not.toHaveBeenCalled();
    },
  );

  it.each([
    {
      status: 401,
      message: "valid human approval credential required",
      key: "harness.approvals.errors.unauthorized",
    },
    {
      status: 403,
      message: "Forbidden",
      key: "harness.approvals.errors.unauthorized",
    },
    {
      status: 401,
      message: "Approval nonce expired",
      key: "harness.approvals.errors.expired",
    },
  ])(
    "keeps the row pending and blocks further actions after a $status authorization error",
    async ({ status, message, key }) => {
      const request = approvalRequest();
      const { api } = createMockApi({ approvals: [request] });
      api.respondApproval.mockRejectedValueOnce(
        new HarnessError(message, "HarnessHttpError", status),
      );
      const { fixture, root } = await mount(api);

      button(
        row(root, "ap-1") as HTMLElement,
        "harness.approvals.approve",
      ).click();
      await settle(fixture);

      expect(api.respondApproval).toHaveBeenCalledTimes(1);
      expect(row(root, "ap-1")).not.toBeNull();
      expect(byTestId(root, "approval-error")?.textContent).toContain(key);
      expect(byTestId(root, "approval-auth-required")).not.toBeNull();
      const approve = button(
        row(root, "ap-1") as HTMLElement,
        "harness.approvals.approve",
      );
      expect(approve.disabled).toBe(true);
      approve.click();
      await settle(fixture);
      expect(api.respondApproval).toHaveBeenCalledTimes(1);
    },
  );

  it("restores the pending action after re-authenticating with a manual credential", async () => {
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval
      .mockRejectedValueOnce(
        new HarnessError(
          "valid human approval credential required",
          "HarnessHttpError",
          401,
        ),
      )
      .mockResolvedValueOnce(snapshotFor(request, true));
    const { fixture, root } = await mount(api);

    button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve").click();
    await settle(fixture);
    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    expect(row(root, "ap-1")).not.toBeNull();

    await verifyCredential(fixture, root, "approval-token", "fresh-approval");
    expect(api.approvalSession).toHaveBeenCalledWith({
      approvalToken: "fresh-approval",
    });
    expect(byTestId(root, "approval-auth-required")).toBeNull();

    button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve").click();
    await settle(fixture);

    expect(api.respondApproval).toHaveBeenCalledTimes(2);
    expect(api.respondApproval).toHaveBeenLastCalledWith(
      "ap-1",
      { approved: true },
      { credential: { approvalToken: "fresh-approval" } },
    );
    expect(row(root, "ap-1")).toBeNull();
  });
});

describe("ApprovalBrokerComponent approval stream handling", () => {
  it("adds and updates rows on approval/requested and removes them on approval/resolved", async () => {
    const { api, streams } = createMockApi({ approvals: [] });
    const { fixture, root } = await mount(api);
    const stream = streams[0];

    expect(root.querySelector('[role="list"]')).toBeNull();
    const tool: HarnessApprovalTool = {
      name: "creator.apply",
      description: "Apply the approved preview",
      parameters: { previewDigest: { type: "string" } },
    };
    stream.handlers.onRequested?.({
      id: "ap-sse",
      request: approvalRequest({
        id: "ap-sse",
        args: { previewDigest: "digest-1" },
      }),
      tool,
    });
    await settle(fixture);

    const added = row(root, "ap-sse");
    expect(added).not.toBeNull();
    expect(added?.textContent).toContain("digest-1");
    expect(added?.textContent).toContain("Apply the approved preview");
    expect(added?.textContent).toContain('"previewDigest"');
    expect(byTestId(root, "approval-notice")?.textContent).toContain(
      "harness.approvals.notice.new",
    );
    expect(root.querySelector('[role="list"]')).not.toBeNull();
    expect(byTestId(root, "approval-pending-count")?.textContent).toContain("1");

    stream.handlers.onRequested?.({
      id: "ap-sse",
      request: approvalRequest({
        id: "ap-sse",
        args: { previewDigest: "digest-2" },
      }),
      tool,
    });
    await settle(fixture);

    expect(root.querySelectorAll('[data-approval-id="ap-sse"]')).toHaveLength(1);
    expect(row(root, "ap-sse")?.textContent).toContain("digest-2");
    expect(fixture.componentInstance.pending()).toHaveLength(1);

    const decision: HarnessApprovalDecision = {
      id: "ap-sse",
      approved: false,
      actor: "operator",
      reason: "too risky",
      at: T0,
    };
    const resolvedEvent: HarnessApprovalResolvedEvent = {
      id: "ap-sse",
      request: approvalRequest({ id: "ap-sse" }),
      tool,
      decision,
    };
    stream.handlers.onResolved?.(resolvedEvent);
    await settle(fixture);

    expect(row(root, "ap-sse")).toBeNull();
    expect(byTestId(root, "approval-pending-count")?.textContent).toContain("0");
    expect(byTestId(root, "approval-notice")?.textContent).toContain(
      "harness.approvals.notice.rejected",
    );
  });

  it("reports stream connecting, live, error, and closed states", async () => {
    const { api, streams } = createMockApi({
      approvals: [],
      deferStreamReady: true,
    });
    const { fixture, component, root } = await mount(api);

    expect(component.streamState()).toBe("connecting");
    expect(byTestId(root, "approval-stream-state")?.textContent).toContain(
      "harness.approvals.stream.connecting",
    );

    streams[0].resolveReady();
    await settle(fixture);
    expect(component.streamState()).toBe("live");

    streams[0].handlers.onError?.(new Error("stream dropped"));
    await settle(fixture);
    expect(component.streamState()).toBe("error");

    streams[0].handlers.onClose?.();
    await settle(fixture);
    expect(component.streamState()).toBe("error");
  });

  it("aborts the stream on destroy and ignores late events", async () => {
    const { api, streams } = createMockApi({ approvals: [] });
    const { fixture, component } = await mount(api);
    const stream = streams[0];

    expect(stream.controller.signal.aborted).toBe(false);
    fixture.destroy();

    expect(stream.controller.signal.aborted).toBe(true);
    expect(component.pending()).toEqual([]);

    stream.handlers.onRequested?.({
      id: "ap-late",
      request: approvalRequest({ id: "ap-late" }),
      tool: { name: "creator.apply" },
    });
    stream.handlers.onResolved?.({
      id: "ap-late",
      request: approvalRequest({ id: "ap-late" }),
      tool: { name: "creator.apply" },
      decision: { id: "ap-late", approved: true, actor: "x", at: T0 },
    });
    expect(component.pending()).toEqual([]);
  });
});

describe("ApprovalBrokerComponent errors and load failures", () => {
  it("removes a row and reports 409 already-resolved", async () => {
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval.mockRejectedValue(
      new HarnessError("Approval already resolved", "ApprovalConflictError", 409),
    );
    const { fixture, root } = await mount(api);

    button(row(root, "ap-1") as HTMLElement, "harness.approvals.approve").click();
    await settle(fixture);

    expect(row(root, "ap-1")).toBeNull();
    const error = byTestId(root, "approval-error");
    expect(error?.textContent).toContain("harness.approvals.errors.resolved");
    expect(error?.textContent).toContain("Approval already resolved");
  });

  it("removes a row and reports 404 missing", async () => {
    const request = approvalRequest();
    const { api } = createMockApi({ approvals: [request] });
    api.respondApproval.mockRejectedValue(
      new HarnessError("Approval was not found", "ApprovalNotFoundError", 404),
    );
    const { fixture, root } = await mount(api);

    button(row(root, "ap-1") as HTMLElement, "harness.approvals.deny").click();
    await settle(fixture);

    expect(row(root, "ap-1")).toBeNull();
    const error = byTestId(root, "approval-error");
    expect(error?.textContent).toContain("harness.approvals.errors.missing");
    expect(error?.textContent).toContain("Approval was not found");
  });

  it("keeps the row for APPROVAL_UNAVAILABLE and generic failures", async () => {
    const unavailableRequest = approvalRequest({ id: "ap-unavailable" });
    const { api } = createMockApi({ approvals: [unavailableRequest] });
    api.respondApproval.mockRejectedValueOnce(
      new HarnessError("APPROVAL_UNAVAILABLE", "HarnessHttpError", 503),
    );
    const first = await mount(api);

    button(
      row(first.root, "ap-unavailable") as HTMLElement,
      "harness.approvals.approve",
    ).click();
    await settle(first.fixture);

    expect(row(first.root, "ap-unavailable")).not.toBeNull();
    expect(byTestId(first.root, "approval-error")?.textContent).toContain(
      "harness.creatorConsole.errors.approval-unavailable",
    );

    TestBed.resetTestingModule();
    const genericRequest = approvalRequest({ id: "ap-generic" });
    const secondApi = createMockApi({ approvals: [genericRequest] }).api;
    secondApi.respondApproval.mockRejectedValueOnce(
      new HarnessError("network down", "HarnessHttpError", 500),
    );
    const second = await mount(secondApi);

    button(
      row(second.root, "ap-generic") as HTMLElement,
      "harness.approvals.deny",
    ).click();
    await settle(second.fixture);

    expect(row(second.root, "ap-generic")).not.toBeNull();
    expect(byTestId(second.root, "approval-error")?.textContent).toContain(
      "harness.approvals.errors.respond",
    );
  });

  it("shows disabled on 404, error plus retry on other load failures", async () => {
    const disabledApi = createMockApi().api;
    disabledApi.approvals.mockRejectedValue(
      new HarnessError("not mounted", "HarnessHttpError", 404),
    );
    const disabled = await mount(disabledApi);
    expect(disabled.component.state()).toBe("disabled");
    expect(disabled.root.textContent).toContain("harness.approvals.disabled");
    expect(disabled.root.querySelector('[role="list"]')).toBeNull();

    TestBed.resetTestingModule();
    const failingApi = createMockApi().api;
    failingApi.approvals
      .mockRejectedValueOnce(new HarnessError("boom", "HarnessHttpError", 500))
      .mockResolvedValue([approvalRequest()]);
    const failed = await mount(failingApi);
    expect(failed.component.state()).toBe("error");
    const alert = failed.root.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("harness.approvals.errors.load");

    button(failed.root, "harness.approvals.refresh").click();
    await settle(failed.fixture);
    expect(failingApi.approvals).toHaveBeenCalledTimes(2);
    expect(failed.component.state()).toBe("ready");
    expect(row(failed.root, "ap-1")).not.toBeNull();
  });

  it("merges refreshed approvals with rows received over the stream", async () => {
    const { api, streams } = createMockApi({ approvals: [] });
    const { fixture, root } = await mount(api);

    streams[0].handlers.onRequested?.({
      id: "ap-stream",
      request: approvalRequest({ id: "ap-stream" }),
      tool: { name: "creator.apply" },
    });
    await settle(fixture);

    api.approvals.mockResolvedValueOnce([approvalRequest({ id: "ap-api" })]);
    fixture.componentInstance.refresh();
    await settle(fixture);

    expect(row(root, "ap-stream")).not.toBeNull();
    expect(row(root, "ap-api")).not.toBeNull();
    expect(fixture.componentInstance.pending()).toHaveLength(2);
  });
});
