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
import { ActivatedRoute } from "@angular/router";
import { HarnessError } from "../../../../src/core/errors";
import { HarnessApiClient } from "../../../../src/client/app/services/harness-api.client";
import type {
  HarnessApprovalSession,
  HarnessCreatorAuditEvent,
  HarnessCreatorRequest,
  HarnessPluginStatus,
} from "../../../../src/client/app/services/harness-api.client";
import { CreatorConsoleComponent } from "../../../../src/client/app/pages/plugins/creator-console.component";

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

function pluginStatus(
  approvalChannel: HarnessPluginStatus["approvalChannel"],
): HarnessPluginStatus {
  return {
    name: "@decaf-ts/harness-terminal",
    version: "0.1.0",
    directory: "/plugins/terminal",
    bundles: ["base"],
    enabled: true,
    ...(approvalChannel ? { approvalChannel } : {}),
  };
}

function creatorRequest(
  overrides: Partial<HarnessCreatorRequest> = {},
): HarnessCreatorRequest {
  const id = overrides.id ?? "req-1";
  const digest = "preview-digest-1";
  return {
    id,
    prompt: "Install the demo plugin",
    action: "install",
    target: "@decaf-ts/harness-demo",
    status: "preview",
    plan: {
      version: 1,
      action: "install",
      pluginName: "@decaf-ts/harness-demo",
      sourceKind: "files",
      filesDigest: "files-digest-1",
      summary: "Scaffold and install the demo plugin",
      steps: [{ id: "step-1", title: "Scaffold the plugin package" }],
      risks: ["requires network access"],
      secretReferences: [],
      createdAt: T0,
      planHash: "plan-hash-1",
    },
    preview: {
      pluginName: "@decaf-ts/harness-demo",
      version: "0.1.0",
      sourceKind: "files",
      baseState: "not-installed",
      files: [{ path: "index.js", size: 10, sha256: "file-sha-a" }],
      fileCount: 1,
      truncated: false,
      secretScan: { found: false, kinds: [], secretReferences: [] },
      summary: "Preview built",
      digest,
      build: {
        commands: [
          {
            script: "test",
            argv: ["npm", "test"],
            exitCode: 0,
            durationMs: 120,
            stdoutTail: "tests passed",
            stderrTail: "empty stderr",
            timedOut: false,
          },
        ],
        note: "build note",
        durationMs: 150,
      },
      policy: { allowed: true, violations: [], checkedFiles: 3 },
      generatedAt: T0,
    },
    diff: {
      base: "not-installed",
      action: "install",
      entries: [
        {
          path: "index.js",
          kind: "changed",
          beforeSha256: "before-sha",
          afterSha256: "after-sha",
        },
      ],
      added: 1,
      removed: 0,
      changed: 1,
      truncated: false,
      summary: "1 file changed",
      generatedAt: T0,
    },
    approval: {
      approved: true,
      actor: "creator-console",
      note: "approved manually",
      previewDigest: digest,
      at: T0,
    },
    apply: {
      status: "applied",
      action: "install",
      pluginName: "@decaf-ts/harness-demo",
      plugin: {
        name: "@decaf-ts/harness-demo",
        version: "0.1.0",
        enabled: true,
        bundles: ["base"],
      },
      appliedVersion: "0.1.0",
      noop: false,
      rollbackAvailable: true,
      idempotencyKey: "apply-key",
      at: T0,
    },
    rollbackAvailable: true,
    sourceFiles: [{ path: "src/index.ts", size: 42, sha256: "file-sha-1" }],
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

const AUDIT_EVENTS: HarnessCreatorAuditEvent[] = [
  {
    id: "audit-1",
    requestId: "req-1",
    stage: "approve",
    action: "install",
    outcome: "ok",
    message: "Approved the preview",
    metadata: { digest: "preview-digest-1", actor: "creator-console" },
    createdAt: T0,
  },
];

interface MockApi {
  creatorRequests: jest.Mock;
  createCreatorRequest: jest.Mock;
  creatorRequestAudit: jest.Mock;
  planCreatorRequest: jest.Mock;
  buildCreatorRequest: jest.Mock;
  applyCreatorRequest: jest.Mock;
  rollbackCreatorRequest: jest.Mock;
  cancelCreatorRequest: jest.Mock;
  approveCreatorRequest: jest.Mock;
  plugins: jest.Mock;
  approvals: jest.Mock;
  approvalSession: jest.Mock;
  startApprovalStream: jest.Mock;
  respondApproval: jest.Mock;
}

function createMockApi(overrides: Partial<MockApi> = {}): MockApi {
  return {
    creatorRequests: jest.fn().mockResolvedValue([creatorRequest()]),
    createCreatorRequest: jest.fn(),
    creatorRequestAudit: jest.fn().mockResolvedValue(AUDIT_EVENTS),
    planCreatorRequest: jest.fn(),
    buildCreatorRequest: jest.fn(),
    applyCreatorRequest: jest.fn(),
    rollbackCreatorRequest: jest.fn(),
    cancelCreatorRequest: jest.fn(),
    approveCreatorRequest: jest.fn(),
    plugins: jest.fn().mockResolvedValue([pluginStatus("interactive")]),
    approvals: jest.fn().mockResolvedValue([]),
    approvalSession: jest.fn().mockResolvedValue(approvalSession()),
    startApprovalStream: jest.fn(() => ({
      controller: new AbortController(),
      ready: Promise.resolve(),
    })),
    respondApproval: jest.fn(),
    ...overrides,
  };
}

async function settle(fixture: ComponentFixture<CreatorConsoleComponent>): Promise<void> {
  await new Promise((done) => setTimeout(done, 0));
  for (let index = 0; index < 5; index += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
}

async function mount(
  api: MockApi,
  options: {
    query?: Record<string, string>;
    requests?: HarnessCreatorRequest[];
  } = {},
): Promise<{
  fixture: ComponentFixture<CreatorConsoleComponent>;
  component: CreatorConsoleComponent;
  root: HTMLElement;
}> {
  if (options.requests) {
    api.creatorRequests.mockResolvedValue(options.requests);
  }
  TestBed.configureTestingModule({
    imports: [CreatorConsoleComponent],
    providers: [
      { provide: HarnessApiClient, useValue: api },
      {
        provide: ActivatedRoute,
        useValue: {
          snapshot: {
            queryParamMap: {
              get: (key: string) => options.query?.[key] ?? null,
            },
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(CreatorConsoleComponent);
  const component = fixture.componentInstance;
  fixture.detectChanges();
  await settle(fixture);
  return {
    fixture,
    component,
    root: fixture.nativeElement as HTMLElement,
  };
}

async function openRequest(
  fixture: ComponentFixture<CreatorConsoleComponent>,
  request: HarnessCreatorRequest,
): Promise<void> {
  fixture.componentInstance.open(request);
  fixture.detectChanges();
  await settle(fixture);
}

function byTestId<T extends HTMLElement = HTMLElement>(
  root: HTMLElement,
  testId: string,
): T | null {
  return root.querySelector(`[data-testid="${testId}"]`) as T | null;
}

function button(root: HTMLElement, text: string): HTMLButtonElement {
  const match = Array.from(root.querySelectorAll("button")).find((candidate) =>
    (candidate.textContent ?? "").includes(text),
  );
  if (!match) throw new Error(`button containing "${text}" was not found`);
  return match as HTMLButtonElement;
}

function click(root: HTMLElement, text: string): void {
  button(root, text).click();
}

async function enterBrokerCredential(
  fixture: ComponentFixture<CreatorConsoleComponent>,
  root: HTMLElement,
  kind: "approval-token" | "desktop-secret" | "nonce",
  value: string,
): Promise<void> {
  const select = byTestId<HTMLSelectElement>(root, "approval-credential-kind");
  expect(select).not.toBeNull();
  select!.value = kind;
  select!.dispatchEvent(new Event("change", { bubbles: true }));
  const input = byTestId<HTMLInputElement>(root, "approval-credential-input");
  expect(input).not.toBeNull();
  input!.value = value;
  input!.dispatchEvent(new Event("input", { bubbles: true }));
  fixture.detectChanges();
  const submit = byTestId<HTMLButtonElement>(root, "approval-authenticate");
  expect(submit).not.toBeNull();
  expect(submit?.disabled).toBe(false);
  submit!.click();
  await settle(fixture);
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

describe("CreatorConsoleComponent diagnostics and approval channel", () => {
  it("loads plugin diagnostics and renders the interactive channel without a warning", async () => {
    const api = createMockApi();
    const { root } = await mount(api);

    const diagnostics = byTestId(root, "creator-diagnostics");
    const channel = byTestId(root, "creator-approval-channel");
    expect(diagnostics).not.toBeNull();
    expect(channel?.getAttribute("data-approval-channel")).toBe("interactive");
    expect(byTestId(root, "creator-approval-warning")).toBeNull();
    expect(api.plugins).toHaveBeenCalledWith({ quiet: true });
  });

  it("shows the approvalChannel unavailable warning and disables apply", async () => {
    const api = createMockApi({
      plugins: jest.fn().mockResolvedValue([pluginStatus("unavailable")]),
    });
    const request = creatorRequest({ status: "preview" });
    const { fixture, component, root } = await mount(api, {
      requests: [request],
    });
    await openRequest(fixture, request);

    expect(
      byTestId(root, "creator-approval-channel")?.getAttribute(
        "data-approval-channel",
      ),
    ).toBe("unavailable");
    const warning = byTestId(root, "creator-approval-warning");
    expect(warning).not.toBeNull();
    expect(warning?.textContent).toContain(
      "harness.creatorConsole.approvalChannel.unavailable",
    );
    expect(component.canApply(request)).toBe(false);

    const apply = byTestId<HTMLButtonElement>(root, "creator-apply");
    expect(apply).not.toBeNull();
    expect(apply?.disabled).toBe(true);
    expect(apply?.getAttribute("aria-disabled")).toBe("true");
  });

  it("keeps diagnostics hidden when plugins cannot report a channel", async () => {
    const api = createMockApi({
      plugins: jest.fn().mockRejectedValue(new Error("diagnostics down")),
    });
    const { component, root } = await mount(api);

    expect(component.approvalChannel()).toBe("unknown");
    expect(byTestId(root, "creator-diagnostics")).toBeNull();
    expect(byTestId(root, "creator-approval-warning")).toBeNull();
  });
});

describe("CreatorConsoleComponent request detail rendering", () => {
  it("renders plan, preview, policy, build, diff, approval, result, and audit details", async () => {
    const request = creatorRequest({ status: "applied" });
    const api = createMockApi();
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    expect(byTestId(root, "creator-plan-source-kind")?.textContent).toContain(
      "files",
    );
    expect(root.textContent).toContain("files-digest-1");
    expect(root.textContent).toContain("requires network access");
    expect(root.textContent).toContain("src/index.ts");
    expect(root.textContent).toContain("file-sha-1");

    expect(byTestId(root, "creator-preview-source-kind")?.textContent).toContain(
      "files",
    );
    expect(byTestId(root, "creator-preview-digest")?.textContent).toContain(
      "preview-digest-1",
    );

    const policy = byTestId(root, "creator-policy");
    expect(policy?.textContent).toContain(
      "harness.creatorConsole.policy.allowed",
    );
    expect(policy?.textContent).toContain("3");

    const build = byTestId(root, "creator-build");
    expect(build?.textContent).toContain("build note");
    expect(build?.textContent).toContain("150 ms");
    expect(build?.textContent).toContain("test");
    expect(build?.textContent).toContain("npm test");
    expect(build?.textContent).toContain("120 ms");
    expect(build?.textContent).toContain("tests passed");
    expect(build?.textContent).toContain("empty stderr");
    expect(build?.querySelector("[data-build-script='test']")).not.toBeNull();

    expect(root.textContent).toContain("before-sha");
    expect(root.textContent).toContain("after-sha");

    const approval = byTestId(root, "creator-approval");
    expect(approval?.textContent).toContain("creator-console");
    expect(approval?.textContent).toContain("approved manually");
    expect(byTestId(root, "creator-approval-digest")?.textContent).toContain(
      "preview-digest-1",
    );
    expect(byTestId(root, "creator-approval-digest-mismatch")).toBeNull();

    expect(
      byTestId(root, "creator-rollback-availability")?.textContent,
    ).toContain("harness.creatorConsole.rollback.available");
    expect(byTestId<HTMLButtonElement>(root, "creator-rollback")?.disabled).toBe(
      false,
    );
    expect(root.textContent).toContain("harness.creatorConsole.result.title");

    const auditDetails = root.querySelector("details.plugin-details");
    expect(auditDetails?.textContent).toContain("harness.creatorConsole.audit.title");
    expect(auditDetails?.textContent).toContain("Approved the preview");
    expect(auditDetails?.textContent).toContain('"digest": "preview-digest-1"');
  });

  it("renders policy violations, failed build output, and a digest mismatch warning", async () => {
    const base = creatorRequest({ status: "preview" });
    const request = creatorRequest({
      status: "preview",
      preview: {
        ...base.preview!,
        digest: "new-preview-digest",
        policy: {
          allowed: false,
          violations: ["secret-path", "disallowed-command"],
          checkedFiles: 2,
        },
        build: {
          commands: [
            {
              script: "build",
              argv: ["npm", "run", "build"],
              exitCode: 1,
              durationMs: 80,
              stdoutTail: "",
              stderrTail: "compile failed",
              timedOut: true,
            },
          ],
        },
      },
      approval: {
        approved: true,
        actor: "creator-console",
        previewDigest: "old-preview-digest",
        at: T0,
      },
    });
    const api = createMockApi();
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    const policy = byTestId(root, "creator-policy");
    expect(policy?.textContent).toContain(
      "harness.creatorConsole.policy.rejected",
    );
    expect(policy?.textContent).toContain("secret-path");
    expect(policy?.textContent).toContain("disallowed-command");

    const build = byTestId(root, "creator-build");
    expect(build?.textContent).toContain("harness.creatorConsole.build.timedOut");
    expect(build?.textContent).toContain("compile failed");
    expect(build?.textContent).toContain("80 ms");

    const mismatch = byTestId(root, "creator-approval-digest-mismatch");
    expect(mismatch).not.toBeNull();
    expect(mismatch?.textContent).toContain(
      "harness.creatorConsole.approval.digestMismatch",
    );
    expect(byTestId(root, "creator-approval-digest")?.textContent).toContain(
      "old-preview-digest",
    );
    expect(byTestId(root, "creator-preview-digest")?.textContent).toContain(
      "new-preview-digest",
    );
  });

  it("shows the empty build state when no commands or note are present", async () => {
    const base = creatorRequest({ status: "preview" });
    const request = creatorRequest({
      status: "preview",
      preview: { ...base.preview!, build: { commands: [] } },
    });
    const api = createMockApi();
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    expect(byTestId(root, "creator-build")?.textContent).toContain(
      "harness.creatorConsole.build.none",
    );
  });

  it("truncates oversized audit metadata before rendering it", async () => {
    const request = creatorRequest({ status: "preview" });
    const huge = Object.fromEntries(
      Array.from({ length: 200 }, (_, index) => [`key${index}`, "x".repeat(30)]),
    );
    const api = createMockApi({
      creatorRequestAudit: jest
        .fn()
        .mockResolvedValue([{ ...AUDIT_EVENTS[0], metadata: huge }]),
    });
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    const pre = root.querySelector("details.plugin-details pre");
    expect(pre?.textContent?.length).toBeLessThanOrEqual(2001);
    expect(pre?.textContent?.endsWith("…")).toBe(true);
  });
});

describe("CreatorConsoleComponent explicit confirmation and rollback state", () => {
  it("requires explicit confirmation before approve and sends previewDigest", async () => {
    const request = creatorRequest({ status: "preview", approval: undefined });
    const approved = creatorRequest({ status: "approved" });
    const api = createMockApi({
      approveCreatorRequest: jest.fn().mockResolvedValue(approved),
    });
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    click(root, "harness.creatorConsole.stage.approve");
    fixture.detectChanges();
    expect(byTestId(root, "creator-confirm")?.getAttribute("data-confirm-kind")).toBe(
      "approve",
    );
    expect(api.approveCreatorRequest).not.toHaveBeenCalled();

    click(root, "harness.creatorConsole.confirm.cancel");
    fixture.detectChanges();
    expect(byTestId(root, "creator-confirm")).toBeNull();
    expect(api.approveCreatorRequest).not.toHaveBeenCalled();

    click(root, "harness.creatorConsole.stage.approve");
    fixture.detectChanges();
    expect(byTestId(root, "creator-confirm")?.textContent).toContain(
      "harness.creatorConsole.confirm.approve",
    );
    expect(byTestId(root, "creator-confirm")?.textContent).toContain(
      "preview-digest-1",
    );

    click(root, "harness.creatorConsole.confirm.confirm.approve");
    await settle(fixture);

    expect(api.approveCreatorRequest).toHaveBeenCalledTimes(1);
    expect(api.approveCreatorRequest).toHaveBeenCalledWith("req-1", {
      approved: true,
      previewDigest: "preview-digest-1",
    });
    const body = api.approveCreatorRequest.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty("actor");
    expect(api.approveCreatorRequest.mock.calls[0][2]).toBeUndefined();
  });

  it("confirmation is also required for reject and does not send previewDigest", async () => {
    const request = creatorRequest({ status: "preview", approval: undefined });
    const api = createMockApi({
      approveCreatorRequest: jest.fn().mockResolvedValue(request),
    });
    const { fixture, root } = await mount(api, { requests: [request] });
    await openRequest(fixture, request);

    click(root, "harness.creatorConsole.stage.reject");
    fixture.detectChanges();
    expect(byTestId(root, "creator-confirm")?.getAttribute("data-confirm-kind")).toBe(
      "reject",
    );
    expect(api.approveCreatorRequest).not.toHaveBeenCalled();

    click(root, "harness.creatorConsole.confirm.confirm.reject");
    await settle(fixture);

    expect(api.approveCreatorRequest).toHaveBeenCalledWith("req-1", {
      approved: false,
    });
    const body = api.approveCreatorRequest.mock.calls[0][1] as Record<
      string,
      unknown
    >;
    expect(body).not.toHaveProperty("actor");
    expect(body).not.toHaveProperty("previewDigest");
  });

  it("keeps apply disabled until approval.approved and requires confirm before apply", async () => {
    const unapproved = creatorRequest({
      status: "preview",
      approval: undefined,
    });
    const approved = creatorRequest({
      status: "preview",
      approval: {
        approved: true,
        actor: "creator-console",
        previewDigest: "preview-digest-1",
        at: T0,
      },
    });
    const api = createMockApi({
      applyCreatorRequest: jest
        .fn()
        .mockResolvedValue(creatorRequest({ status: "applied" })),
    });

    const first = await mount(api, { requests: [unapproved] });
    await openRequest(first.fixture, unapproved);
    expect(
      byTestId<HTMLButtonElement>(first.root, "creator-apply")?.disabled,
    ).toBe(true);
    first.fixture.destroy();

    TestBed.resetTestingModule();
    const second = await mount(api, { requests: [approved] });
    await openRequest(second.fixture, approved);
    const apply = byTestId<HTMLButtonElement>(second.root, "creator-apply");
    expect(apply?.disabled).toBe(false);

    click(second.root, "harness.creatorConsole.stage.apply");
    second.fixture.detectChanges();
    expect(
      byTestId(second.root, "creator-confirm")?.getAttribute("data-confirm-kind"),
    ).toBe("apply");
    expect(api.applyCreatorRequest).not.toHaveBeenCalled();

    click(second.root, "harness.creatorConsole.confirm.confirm.apply");
    await settle(second.fixture);
    expect(api.applyCreatorRequest).toHaveBeenCalledWith("req-1");
  });

  it("requires confirmation before rollback and disables unavailable rollback", async () => {
    const applied = creatorRequest({ status: "applied" });
    const api = createMockApi({
      rollbackCreatorRequest: jest
        .fn()
        .mockResolvedValue(
          creatorRequest({ status: "rolled_back", rollbackAvailable: false }),
        ),
    });
    const { fixture, root } = await mount(api, { requests: [applied] });
    await openRequest(fixture, applied);

    click(root, "harness.creatorConsole.stage.rollback");
    fixture.detectChanges();
    expect(byTestId(root, "creator-confirm")?.getAttribute("data-confirm-kind")).toBe(
      "rollback",
    );
    expect(api.rollbackCreatorRequest).not.toHaveBeenCalled();

    click(root, "harness.creatorConsole.confirm.confirm.rollback");
    await settle(fixture);
    expect(api.rollbackCreatorRequest).toHaveBeenCalledWith("req-1");

    TestBed.resetTestingModule();
    const unavailable = creatorRequest({
      status: "applied",
      rollbackAvailable: false,
    });
    const second = await mount(createMockApi(), { requests: [unavailable] });
    await openRequest(second.fixture, unavailable);
    expect(
      byTestId<HTMLButtonElement>(second.root, "creator-rollback")?.disabled,
    ).toBe(true);
    expect(
      byTestId(second.root, "creator-rollback-unavailable"),
    ).not.toBeNull();
    expect(
      byTestId(second.root, "creator-rollback-availability")?.textContent,
    ).toContain("harness.creatorConsole.rollback.unavailable");
    expect(second.component.rollbackAvailable(unavailable)).toBe(false);
  });

  it("treats apply.rollbackAvailable=false and rolled_back as unavailable", async () => {
    const api = createMockApi();
    const { component } = await mount(api);

    const applyUnavailable = creatorRequest({
      status: "applied",
      rollbackAvailable: undefined,
      apply: {
        ...creatorRequest().apply!,
        rollbackAvailable: false,
      },
    });
    expect(component.rollbackAvailable(applyUnavailable)).toBe(false);
    expect(
      component.rollbackAvailable(
        creatorRequest({ status: "rolled_back", rollbackAvailable: true }),
      ),
    ).toBe(false);
    expect(component.rollbackAvailable(creatorRequest())).toBe(true);
  });
});

describe("CreatorConsoleComponent approval authentication", () => {
  it("blocks approve, reject, apply, and rollback and disables controls when unauthenticated", async () => {
    clearCredentialGlobals();
    const request = creatorRequest({ status: "preview", approval: undefined });
    const api = createMockApi();
    const mounted = await mount(api, { requests: [request] });
    await openRequest(mounted.fixture, request);

    const { component, root } = mounted;
    expect(
      byTestId(root, "creator-approval-auth-warning")?.textContent,
    ).toContain("harness.creatorConsole.approvalAuth.required");
    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    expect(
      button(root, "harness.creatorConsole.stage.approve").disabled,
    ).toBe(true);
    expect(button(root, "harness.creatorConsole.stage.reject").disabled).toBe(
      true,
    );
    expect(
      byTestId<HTMLButtonElement>(root, "creator-apply")?.disabled,
    ).toBe(true);

    await component.approve(request, true);
    expect(component.actionError()?.kind).toBe("unauthorized");
    await component.approve(request, false);
    expect(component.actionError()?.kind).toBe("unauthorized");
    await component.stage(request, "apply");
    expect(component.actionError()?.kind).toBe("unauthorized");
    expect(api.approveCreatorRequest).not.toHaveBeenCalled();
    expect(api.applyCreatorRequest).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    clearCredentialGlobals();
    const applied = creatorRequest({ status: "applied" });
    const secondApi = createMockApi();
    const second = await mount(secondApi, { requests: [applied] });
    await openRequest(second.fixture, applied);
    expect(
      byTestId<HTMLButtonElement>(second.root, "creator-rollback")?.disabled,
    ).toBe(true);
    await second.component.stage(applied, "rollback");
    expect(second.component.actionError()?.kind).toBe("unauthorized");
    expect(secondApi.rollbackCreatorRequest).not.toHaveBeenCalled();
  });

  it("uses a manually entered broker credential for approve and passes it as the access argument", async () => {
    clearCredentialGlobals();
    const request = creatorRequest({ status: "preview", approval: undefined });
    const approved = creatorRequest({ status: "approved" });
    const api = createMockApi({
      approveCreatorRequest: jest.fn().mockResolvedValue(approved),
    });
    const { fixture, component, root } = await mount(api, {
      requests: [request],
    });
    await openRequest(fixture, request);

    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    await enterBrokerCredential(
      fixture,
      root,
      "approval-token",
      "manual-token",
    );

    expect(api.approvalSession).toHaveBeenCalledWith({
      approvalToken: "manual-token",
    });
    expect(component.approvalAccess.ready()).toBe(true);
    expect(byTestId(root, "approval-auth-required")).toBeNull();

    click(root, "harness.creatorConsole.stage.approve");
    fixture.detectChanges();
    click(root, "harness.creatorConsole.confirm.confirm.approve");
    await settle(fixture);

    expect(api.approveCreatorRequest).toHaveBeenCalledWith(
      "req-1",
      { approved: true, previewDigest: "preview-digest-1" },
      { credential: { approvalToken: "manual-token" } },
    );
  });

  it("uses a one-time nonce entered in the broker for apply without minting a session and consumes it", async () => {
    clearCredentialGlobals();
    const request = creatorRequest({
      status: "preview",
      approval: {
        approved: true,
        actor: "creator-console",
        previewDigest: "preview-digest-1",
        at: T0,
      },
    });
    const applied = creatorRequest({ status: "applied" });
    const api = createMockApi({
      applyCreatorRequest: jest.fn().mockResolvedValue(applied),
    });
    const { fixture, component, root } = await mount(api, {
      requests: [request],
    });
    await openRequest(fixture, request);

    await enterBrokerCredential(fixture, root, "nonce", "once-apply");

    expect(api.approvalSession).not.toHaveBeenCalled();
    expect(component.approvalAccess.ready()).toBe(true);
    click(root, "harness.creatorConsole.stage.apply");
    fixture.detectChanges();
    click(root, "harness.creatorConsole.confirm.confirm.apply");
    await settle(fixture);

    expect(api.applyCreatorRequest).toHaveBeenCalledWith("req-1", {
      credential: { nonce: "once-apply" },
    });
    expect(component.approvalAccess.ready()).toBe(false);
    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
  });

  it("passes a manually entered broker credential to rollbackCreatorRequest", async () => {
    clearCredentialGlobals();
    const applied = creatorRequest({ status: "applied" });
    const rolledBack = creatorRequest({
      status: "rolled_back",
      rollbackAvailable: false,
    });
    const api = createMockApi({
      rollbackCreatorRequest: jest.fn().mockResolvedValue(rolledBack),
    });
    const { fixture, root } = await mount(api, { requests: [applied] });
    await openRequest(fixture, applied);

    await enterBrokerCredential(
      fixture,
      root,
      "approval-token",
      "manual-rollback",
    );
    click(root, "harness.creatorConsole.stage.rollback");
    fixture.detectChanges();
    click(root, "harness.creatorConsole.confirm.confirm.rollback");
    await settle(fixture);

    expect(api.rollbackCreatorRequest).toHaveBeenCalledWith("req-1", {
      credential: { approvalToken: "manual-rollback" },
    });
  });

  it("maps an expired 401 to unauthorized action-error and blocks actions until re-auth", async () => {
    const request = creatorRequest({ status: "preview" });
    const api = createMockApi({
      approveCreatorRequest: jest
        .fn()
        .mockRejectedValue(
          new HarnessError("Approval nonce expired", "HarnessHttpError", 401),
        ),
    });
    const { fixture, component, root } = await mount(api, {
      requests: [request],
    });
    await openRequest(fixture, request);

    click(root, "harness.creatorConsole.stage.approve");
    fixture.detectChanges();
    click(root, "harness.creatorConsole.confirm.confirm.approve");
    await settle(fixture);

    const banner = byTestId(root, "creator-action-error");
    expect(banner?.getAttribute("data-error-kind")).toBe("unauthorized");
    expect(banner?.textContent).toContain(
      "harness.creatorConsole.errors.unauthorized",
    );
    expect(banner?.textContent).toContain("Approval nonce expired");
    expect(component.approvalAccess.ready()).toBe(false);
    expect(byTestId(root, "creator-approval-auth-warning")).not.toBeNull();
    expect(byTestId(root, "approval-auth-required")).not.toBeNull();
    expect(byTestId(root, "approval-auth-error")?.textContent).toContain(
      "harness.approvals.auth.errors.expired",
    );
    const approve = button(root, "harness.creatorConsole.stage.approve");
    expect(approve.disabled).toBe(true);

    await component.approve(request, true);
    expect(api.approveCreatorRequest).toHaveBeenCalledTimes(1);
  });
});

describe("CreatorConsoleComponent errors and load states", () => {
  async function approveError(error: unknown) {
    const request = creatorRequest({ status: "preview" });
    const api = createMockApi({
      approveCreatorRequest: jest.fn().mockRejectedValue(error),
    });
    const mounted = await mount(api, { requests: [request] });
    await openRequest(mounted.fixture, request);
    click(mounted.root, "harness.creatorConsole.stage.approve");
    mounted.fixture.detectChanges();
    click(mounted.root, "harness.creatorConsole.confirm.confirm.approve");
    await settle(mounted.fixture);
    return mounted;
  }

  it.each([
    {
      label: "409 digest mismatch",
      error: new HarnessError(
        "Preview digest mismatch (CreatorPreviewDigestMismatch)",
        "HarnessHttpError",
        409,
      ),
      kind: "digest-mismatch",
      text: [
        "harness.creatorConsole.errors.digest-mismatch",
        "harness.creatorConsole.errors.digestMismatchHint",
      ],
    },
    {
      label: "409 conflict",
      error: new HarnessError(
        "Request already applied",
        "HarnessHttpError",
        409,
      ),
      kind: "conflict",
      text: ["harness.creatorConsole.errors.conflict"],
    },
    {
      label: "APPROVAL_UNAVAILABLE",
      error: new HarnessError(
        "APPROVAL_UNAVAILABLE",
        "HarnessHttpError",
        503,
      ),
      kind: "approval-unavailable",
      text: [
        "harness.creatorConsole.errors.approval-unavailable",
        "harness.creatorConsole.approvalChannel.unavailable",
      ],
    },
    {
      label: "401 unauthorized",
      error: new HarnessError(
        "valid human approval credential required",
        "HarnessHttpError",
        401,
      ),
      kind: "unauthorized",
      text: [
        "harness.creatorConsole.errors.unauthorized",
        "harness.creatorConsole.errors.unauthorizedHint",
      ],
    },
    {
      label: "403 forbidden",
      error: new HarnessError("Forbidden", "HarnessHttpError", 403),
      kind: "unauthorized",
      text: [
        "harness.creatorConsole.errors.unauthorized",
        "harness.creatorConsole.errors.unauthorizedHint",
      ],
    },
    {
      label: "generic failure",
      error: new HarnessError("network down", "HarnessHttpError", 500),
      kind: "error",
      text: ["harness.creatorConsole.errors.error"],
    },
  ])("maps an approval $label into the action error banner", async (entry) => {
    const { root } = await approveError(entry.error);

    const banner = byTestId(root, "creator-action-error");
    expect(banner).not.toBeNull();
    expect(banner?.getAttribute("data-error-kind")).toBe(entry.kind);
    for (const expected of entry.text) {
      expect(banner?.textContent).toContain(expected);
    }
  });

  it("shows the disabled state on 404 and the retry alert on other load failures", async () => {
    const notFound = createMockApi({
      creatorRequests: jest
        .fn()
        .mockRejectedValue(new HarnessError("not mounted", "HarnessHttpError", 404)),
    });
    const disabled = await mount(notFound);
    expect(disabled.component.state()).toBe("disabled");
    expect(disabled.root.textContent).toContain(
      "harness.creatorConsole.disabled",
    );
    expect(disabled.root.querySelector('[role="alert"]')).toBeNull();

    TestBed.resetTestingModule();
    const failing = createMockApi({
      creatorRequests: jest
        .fn()
        .mockRejectedValueOnce(new HarnessError("boom", "HarnessHttpError", 500))
        .mockResolvedValue([creatorRequest()]),
    });
    const error = await mount(failing);
    expect(error.component.state()).toBe("error");
    const alert = error.root.querySelector('[role="alert"]') as HTMLElement;
    expect(alert.textContent).toContain("harness.creatorConsole.error");
    button(error.root, "harness.plugins.retry").click();
    await settle(error.fixture);
    expect(failing.creatorRequests).toHaveBeenCalledTimes(2);
    expect(error.component.state()).toBe("ready");
  });

  it("prefills prompt, target, and action from ready query params", async () => {
    const api = createMockApi();
    const { component } = await mount(api, {
      query: {
        prompt: "Update the files plugin",
        target: "@decaf-ts/harness-files",
        action: "update",
      },
    });

    expect(component.prompt()).toBe("Update the files plugin");
    expect(component.target()).toBe("@decaf-ts/harness-files");
    expect(component.action()).toBe("update");
  });
});
