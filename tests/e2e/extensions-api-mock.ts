// Deterministic harness REST fixture for the M5 extensions surfaces
// (marketplace, creator console, inbox, audit).
//
// It builds on the shared `mockHarnessApi` fixture (plugins/skills/sessions/
// settings/contribution catalog) and layers stateful routes for the four
// plugin-backed surfaces on top. Playwright matches the most recently added
// route first, so the surface routes below win over the shared catch-all while
// everything else keeps answering from the base fixture.
//
// Each surface can be driven into `ready` / `disabled` (HTTP 404) / `error`
// (HTTP 500) and optionally *deferred* so a spec can observe the panel's
// loading state before releasing the response.

import type { Page, Route } from "@playwright/test";
import { mockHarnessApi, type HarnessApiMock } from "./harness-api-mock";

export type SurfaceMode = "ready" | "disabled" | "error";
export type SurfaceName = "marketplace" | "inbox" | "audit" | "creator";

export interface SurfaceControl {
  /** Response mode for the surface's initial list/catalog request. */
  mode?: SurfaceMode;
  /** Hold the first list/catalog request until {@link ExtensionsApi.release}. */
  defer?: boolean;
}

type Json = Record<string, any>;

export interface ExtensionsApiOptions {
  /** Installed plugin list (`GET /plugins`) — drives the plugins page tabs. */
  plugins?: Json[];
  marketplace?: SurfaceControl & { entries?: Json[] };
  inbox?: SurfaceControl & { items?: Json[] };
  audit?: SurfaceControl & { entries?: Json[] };
  creator?: SurfaceControl & { requests?: Json[] };
  /** Pending approval broker requests returned by `GET /approvals`. */
  approvals?: Json[];
}

export interface ExtensionsCall {
  readonly method: string;
  /** Request path relative to the harness API base (`/inbox`, `/creator/...`). */
  readonly path: string;
  readonly url: URL;
  readonly body: unknown;
}

export interface ExtensionsApi {
  /** The layered base fixture (plugins/skills/sessions endpoints). */
  readonly base: HarnessApiMock;
  /** Every request handled by a layered surface route, in order. */
  readonly calls: ExtensionsCall[];
  /** Mutated in place so specs can assert the fixture reacted to a mutation. */
  readonly state: {
    readonly plugins: Json[];
    readonly marketplace: Json[];
    readonly inbox: Json[];
    readonly audit: Json[];
    readonly creator: Json[];
    readonly approvals: Json[];
  };
  requestsFor(prefix: string): ExtensionsCall[];
  callsOf(method: string, path: string): ExtensionsCall[];
  /** Resolve once the surface has issued its deferred initial request. */
  waitForRequest(surface: SurfaceName): Promise<void>;
  /** Release a deferred surface so its held request can answer. */
  release(surface: SurfaceName): void;
}

// --- fixtures ---------------------------------------------------------------

export const SURFACE_PLUGINS: Json[] = [
  {
    name: "@decaf-ts/harness-extensions-marketplace",
    version: "0.1.0",
    directory: "/plugins/extensions-marketplace",
    bundles: ["base", "web-app"],
    enabled: true,
  },
  {
    name: "@decaf-ts/harness-creator",
    version: "0.1.0",
    directory: "/plugins/creator",
    bundles: ["base"],
    enabled: true,
    approvalChannel: "interactive",
  },
  {
    name: "@decaf-ts/harness-inbox",
    version: "0.1.0",
    directory: "/plugins/inbox",
    bundles: ["base"],
    enabled: true,
  },
  {
    name: "@decaf-ts/harness-audit",
    version: "0.1.0",
    directory: "/plugins/audit",
    bundles: ["base"],
    enabled: true,
  },
  {
    name: "@decaf-ts/harness-files",
    version: "0.1.0",
    directory: "/plugins/files",
    bundles: ["base", "web-app"],
    enabled: true,
  },
];

function installDescriptor(npm: string) {
  return { approvalGated: true, tool: "harness_plugins", action: "install", npm };
}

export const MARKETPLACE_ENTRIES: Json[] = [
  {
    id: "files",
    packageName: "@decaf-ts/harness-files",
    name: "Workspace files",
    description: "Search workspace files and reference them with @path",
    category: "work",
    npm: "@decaf-ts/harness-files",
    source: "bundled",
    homepage: "https://example.test/files",
    bundled: true,
    tags: ["files", "search"],
    installed: true,
    enabled: true,
    detailPath: "/plugins/@decaf-ts%2Fharness-files/detail",
    install: installDescriptor("@decaf-ts/harness-files"),
  },
  {
    id: "terminal",
    packageName: "@decaf-ts/harness-terminal",
    name: "Terminal",
    description: "Run shell commands in a PTY",
    category: "experience",
    npm: "@decaf-ts/harness-terminal",
    source: "bundled",
    bundled: true,
    tags: ["terminal", "shell"],
    installed: false,
    enabled: false,
    detailPath: "/plugins/@decaf-ts%2Fharness-terminal/detail",
    install: installDescriptor("@decaf-ts/harness-terminal"),
  },
  {
    id: "memory",
    packageName: "@decaf-ts/harness-memory",
    name: "Memory",
    description: "Layer working, project, and cross-session memory",
    category: "context",
    npm: "@decaf-ts/harness-memory",
    source: "bundled",
    bundled: true,
    tags: ["memory", "context"],
    installed: false,
    enabled: false,
    detailPath: "/plugins/@decaf-ts%2Fharness-memory/detail",
    install: installDescriptor("@decaf-ts/harness-memory"),
  },
  {
    id: "gen-ui",
    packageName: "@decaf-ts/harness-genui",
    name: "Generative UI",
    description: "Render UI fences generated by the model",
    category: "studio",
    npm: "@decaf-ts/harness-genui",
    source: "bundled",
    bundled: true,
    tags: ["ui", "model"],
    installed: false,
    enabled: false,
    detailPath: "/plugins/@decaf-ts%2Fharness-genui/detail",
    install: installDescriptor("@decaf-ts/harness-genui"),
  },
];

const T0 = Date.parse("2026-12-01T09:00:00.000Z");

export const INBOX_ITEMS: Json[] = [
  {
    id: "inbox-alpha",
    kind: "interaction/approval",
    title: "Approval needed for shell",
    body: "The shell tool needs approval to run the build.",
    severity: "warning",
    status: "unread",
    category: "interaction",
    occurredAt: T0 + 3_000,
  },
  {
    id: "inbox-beta",
    kind: "workflow/step",
    title: "Workflow step failed",
    severity: "error",
    status: "unread",
    category: "workflow",
    occurredAt: T0 + 2_000,
  },
  {
    id: "inbox-gamma",
    kind: "task/created",
    title: "Task created",
    severity: "info",
    status: "unread",
    category: "task",
    occurredAt: T0 + 1_000,
  },
  {
    id: "inbox-delta",
    kind: "session/started",
    title: "Session started",
    severity: "success",
    status: "read",
    category: "session",
    occurredAt: T0,
    readAt: T0 + 500,
  },
];

export const AUDIT_ENTRIES: Json[] = [
  {
    id: "audit-1",
    at: T0 + 3_000,
    category: "interaction",
    action: "interaction.answer",
    summary: "Approved shell command",
    actor: "board",
    severity: "success",
  },
  {
    id: "audit-2",
    at: T0 + 2_000,
    category: "workflow",
    action: "workflow.step.failed",
    summary: "Workflow step failed",
    actor: "system",
    severity: "error",
  },
  {
    id: "audit-3",
    at: T0 + 1_000,
    category: "plugin",
    action: "plugin.enabled",
    summary: "Enabled the inbox plugin",
    actor: "operator",
  },
  {
    id: "audit-4",
    at: T0,
    category: "session",
    action: "session.created",
    summary: "Created a session",
    actor: "operator",
  },
];

export function creatorPlan(id: string, action = "install"): Json {
  return {
    version: 1,
    action,
    pluginName: "@decaf-ts/harness-terminal",
    sourceKind: "files",
    filesDigest: `files-digest-${id}`,
    summary: "Scaffold and install the plugin",
    steps: [{ id: "step-1", title: "Scaffold the plugin package" }],
    risks: ["Runs build scripts in the sandbox"],
    secretReferences: [],
    createdAt: T0,
    planHash: `hash-${id}`,
  };
}

export function creatorPreview(id: string): Json {
  return {
    pluginName: "@decaf-ts/harness-terminal",
    version: "0.1.0",
    sourceKind: "files",
    baseState: "not-installed",
    files: [{ path: "index.js", size: 10, sha256: `sha-${id}` }],
    fileCount: 1,
    truncated: false,
    secretScan: { found: false, kinds: [], secretReferences: [] },
    summary: "Preview built",
    digest: `digest-${id}`,
    build: {
      commands: [
        {
          script: "test",
          argv: ["npm", "test"],
          exitCode: 0,
          durationMs: 42,
          stdoutTail: "tests passed",
          stderrTail: "",
          timedOut: false,
        },
      ],
      durationMs: 50,
    },
    policy: { allowed: true, violations: [], checkedFiles: 1 },
    generatedAt: T0,
  };
}

export function creatorDiff(id: string, action = "install"): Json {
  return {
    base: "not-installed",
    action,
    entries: [
      {
        path: "index.js",
        kind: "added",
        afterSha256: `after-sha-${id}`,
        afterSize: 10,
      },
    ],
    added: 1,
    removed: 0,
    changed: 0,
    truncated: false,
    summary: "1 file added",
    generatedAt: T0,
  };
}

export function creatorApprovalRequest(overrides: Json = {}): Json {
  const id = String(overrides.id ?? "approval-1");
  return {
    id,
    tool: "creator.apply",
    args: {
      previewDigest: `digest-${id}`,
      diff: "+ added index.js",
      surfaces: ["workspace", "files"],
    },
    sessionId: "session-approval-1",
    createdAt: T0,
    ...overrides,
  };
}

export function creatorRequest(overrides: Json = {}): Json {
  const id = String(overrides.id ?? "req-draft");
  return {
    id,
    prompt: "Install the terminal plugin",
    action: "install",
    target: "@decaf-ts/harness-terminal",
    status: "draft",
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

// --- deferred gate ----------------------------------------------------------

interface Gate {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  started: boolean;
  waiters: Array<() => void>;
}

function makeGate(): Gate {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((res) => {
    resolve = res;
  });
  return { promise, resolve, started: false, waiters: [] };
}

// --- installer --------------------------------------------------------------

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function readBody(route: Route): unknown {
  const request = route.request();
  if (request.method() === "GET" || request.method() === "HEAD") return undefined;
  try {
    return request.postDataJSON();
  } catch {
    return request.postData();
  }
}

/**
 * Install the extensions surface fixture on one page.
 *
 * Call before `page.goto`. Returns a controller used to drive deferred loading
 * and to inspect the requests the panels issued.
 */
export async function installExtensionsApi(
  page: Page,
  options: ExtensionsApiOptions = {},
): Promise<ExtensionsApi> {
  const base = await mockHarnessApi(page, {
    plugins: options.plugins ?? clone(SURFACE_PLUGINS),
  });

  const state = {
    plugins: base ? clone(options.plugins ?? SURFACE_PLUGINS) : [],
    marketplace: clone(options.marketplace?.entries ?? MARKETPLACE_ENTRIES),
    inbox: clone(options.inbox?.items ?? INBOX_ITEMS),
    audit: clone(options.audit?.entries ?? AUDIT_ENTRIES),
    creator: clone(
      options.creator?.requests ?? [creatorRequest()],
    ),
    approvals: clone(options.approvals ?? []),
  };

  const controls: Record<SurfaceName, SurfaceControl> = {
    marketplace: options.marketplace ?? {},
    inbox: options.inbox ?? {},
    audit: options.audit ?? {},
    creator: options.creator ?? {},
  };

  const gates = new Map<SurfaceName, Gate>();
  const calls: ExtensionsCall[] = [];
  const audits = new Map<string, Json[]>();
  let createdCounter = 0;

  function gate(surface: SurfaceName): Gate {
    let value = gates.get(surface);
    if (!value) {
      value = makeGate();
      gates.set(surface, value);
    }
    return value;
  }

  async function hold(surface: SurfaceName): Promise<void> {
    if (!controls[surface].defer) return;
    const current = gate(surface);
    current.started = true;
    current.waiters.splice(0).forEach((resolver) => resolver());
    await current.promise;
  }

  function record(route: Route): ExtensionsCall {
    const url = new URL(route.request().url());
    const call: ExtensionsCall = {
      method: route.request().method(),
      path: url.pathname.replace(/^\/harness-api/, ""),
      url,
      body: readBody(route),
    };
    calls.push(call);
    return call;
  }

  function json(route: Route, status: number, body: unknown): Promise<void> {
    return route.fulfill({
      status,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  }

  function unreadBadge(): Json {
    return {
      unread: state.inbox.filter((item) => item.status === "unread").length,
      total: state.inbox.length,
    };
  }

  function applyStage(row: Json, stage: string, body: unknown): void {
    const now = Date.now();
    const payload = (body ?? {}) as Json;
    if (stage === "plan") {
      row.status = "planned";
      row.plan = creatorPlan(row.id, row.action);
      row.sourceFiles = [{ path: "index.js", size: 10, sha256: `sha-${row.id}` }];
    } else if (stage === "build") {
      row.status = "preview";
      row.preview = creatorPreview(row.id);
      row.diff = creatorDiff(row.id, row.action);
    } else if (stage === "approve") {
      const approved = payload.approved === true;
      const previewDigest =
        typeof payload.previewDigest === "string"
          ? payload.previewDigest
          : row.preview?.digest;
      row.approval = {
        approved,
        actor: payload.actor ?? "creator-console",
        ...(previewDigest ? { previewDigest } : {}),
        ...(typeof payload.note === "string" ? { note: payload.note } : {}),
        at: now,
      };
      row.status = approved ? "approved" : "preview";
    } else if (stage === "apply") {
      row.status = "applied";
      row.rollbackAvailable = true;
      row.apply = {
        status: "applied",
        action: row.action,
        pluginName: row.target ?? "plugin",
        plugin: {
          name: row.target ?? "plugin",
          version: "0.1.0",
          enabled: true,
          bundles: ["base"],
        },
        appliedVersion: "0.1.0",
        noop: false,
        rollbackAvailable: true,
        idempotencyKey: `apply-${row.id}`,
        at: now,
      };
    } else if (stage === "rollback") {
      row.status = "rolled_back";
      row.rollbackAvailable = false;
      row.rollback = {
        status: "rolled_back",
        action: row.action,
        pluginName: row.target ?? "plugin",
        idempotencyKey: `rollback-${row.id}`,
        at: now,
      };
    } else if (stage === "cancel") {
      row.status = "cancelled";
    }
    row.updatedAt = now;
  }

  function pushAudit(id: string, stage: string, action: string, outcome: string, message: string): void {
    const events = audits.get(id) ?? [];
    events.push({
      id: `audit-${id}-${events.length + 1}`,
      requestId: id,
      stage,
      action,
      outcome,
      message,
      createdAt: Date.now(),
    });
    audits.set(id, events);
  }

  // --- marketplace --------------------------------------------------------
  await page.route("**/harness-api/marketplace/**", async (route) => {
    const call = record(route);
    const mode = controls.marketplace.mode ?? "ready";
    if (call.path.startsWith("/marketplace/catalog")) {
      await hold("marketplace");
      if (mode === "disabled") {
        return json(route, 404, { message: "The marketplace plugin is not mounted" });
      }
      if (mode === "error") {
        return json(route, 500, { message: "The marketplace catalog failed" });
      }
      return json(route, 200, {
        catalogRevision: 7,
        entries: state.marketplace,
      });
    }
    return json(route, 404, { message: "Unknown marketplace route" });
  });

  // --- inbox --------------------------------------------------------------
  await page.route("**/harness-api/inbox**", async (route) => {
    const call = record(route);
    const mode = controls.inbox.mode ?? "ready";
    const { method, path } = call;

    if (path === "/inbox" && method === "GET") {
      await hold("inbox");
      if (mode === "disabled") return json(route, 404, { message: "The inbox plugin is not mounted" });
      if (mode === "error") return json(route, 500, { message: "The inbox projection failed" });
      const status = call.url.searchParams.get("status");
      const category = call.url.searchParams.get("category");
      const limit = Number(call.url.searchParams.get("limit") ?? 200);
      const items = state.inbox.filter(
        (item) =>
          (!status || item.status === status) &&
          (!category || item.category === category),
      );
      return json(route, 200, items.slice(0, limit));
    }

    if (path === "/inbox/badge" && method === "GET") {
      return json(route, 200, mode === "ready" ? unreadBadge() : { unread: 0 });
    }

    if (path === "/inbox/read-all" && method === "POST") {
      let updated = 0;
      for (const item of state.inbox) {
        if (item.status === "unread") {
          item.status = "read";
          item.readAt = Date.now();
          updated += 1;
        }
      }
      return json(route, 200, { updated });
    }

    const toggle = /^\/inbox\/([^/]+)\/(read|unread)$/.exec(path);
    if (toggle && method === "POST") {
      const id = decodeURIComponent(toggle[1]);
      const item = state.inbox.find((entry) => entry.id === id);
      if (!item) return json(route, 404, { message: "Inbox item not found" });
      if (toggle[2] === "read") {
        item.status = "read";
        item.readAt = Date.now();
      } else {
        item.status = "unread";
        delete item.readAt;
      }
      return json(route, 200, item);
    }

    return json(route, 404, { message: "Unknown inbox route" });
  });

  // --- audit --------------------------------------------------------------
  await page.route("**/harness-api/audit**", async (route) => {
    const call = record(route);
    const mode = controls.audit.mode ?? "ready";
    const { method, path } = call;

    if (path === "/audit" && method === "GET") {
      await hold("audit");
      if (mode === "disabled") return json(route, 404, { message: "The audit plugin is not mounted" });
      if (mode === "error") return json(route, 500, { message: "The audit trail failed" });
      const category = call.url.searchParams.get("category");
      const limit = Number(call.url.searchParams.get("limit") ?? 200);
      const entries = state.audit.filter((entry) => !category || entry.category === category);
      return json(route, 200, entries.slice(0, limit));
    }

    if (path === "/audit/count" && method === "GET") {
      if (mode !== "ready") return json(route, 200, { total: 0, byCategory: {} });
      const category = call.url.searchParams.get("category");
      const entries = state.audit.filter((entry) => !category || entry.category === category);
      const byCategory: Json = {};
      for (const entry of entries) {
        byCategory[entry.category] = (byCategory[entry.category] ?? 0) + 1;
      }
      return json(route, 200, { total: entries.length, byCategory });
    }

    return json(route, 404, { message: "Audit entry not found" });
  });

  // --- approval broker ----------------------------------------------------
  await page.route("**/harness-api/sse/approvals/stream", async (route) => {
    record(route);
    return route.fulfill({
      status: 200,
      contentType: "text/event-stream",
      body: "",
    });
  });

  await page.route("**/harness-api/approvals**", async (route) => {
    const call = record(route);
    const { method, path } = call;

    if (path === "/approvals" && method === "GET") {
      return json(route, 200, state.approvals);
    }

    const respond = /^\/approvals\/([^/]+)$/.exec(path);
    if (respond) {
      const id = decodeURIComponent(respond[1]);
      const index = state.approvals.findIndex((entry) => entry["id"] === id);
      const item = index >= 0 ? state.approvals[index] : undefined;
      if (!item) {
        return json(route, 404, {
          message: `Approval request "${id}" was not found`,
        });
      }
      if (method === "GET") {
        return json(route, 200, {
          id,
          status: "pending",
          request: item,
          tool: { name: String(item["tool"] ?? "tool") },
        });
      }
      if (method === "POST") {
        const payload = (call.body ?? {}) as Json;
        if (typeof payload["approved"] !== "boolean") {
          return json(route, 400, {
            code: "ApprovalValidationError",
            message: "Approval responses require an explicit boolean approved flag",
          });
        }
        state.approvals.splice(index, 1);
        return json(route, 200, {
          id,
          status: payload["approved"] ? "approved" : "rejected",
          request: item,
          tool: { name: String(item["tool"] ?? "tool") },
          decision: {
            id,
            approved: payload["approved"],
            actor: payload["actor"] ?? "web-human",
            ...(typeof payload["reason"] === "string"
              ? { reason: payload["reason"] }
              : {}),
            at: Date.now(),
          },
        });
      }
    }

    return json(route, 404, { message: "Unknown approval route" });
  });

  // --- creator console ----------------------------------------------------
  await page.route("**/harness-api/creator/requests**", async (route) => {
    const call = record(route);
    const mode = controls.creator.mode ?? "ready";
    const { method, path } = call;

    if (path === "/creator/requests") {
      if (method === "GET") {
        await hold("creator");
        if (mode === "disabled") return json(route, 404, { message: "The creator console is not mounted" });
        if (mode === "error") return json(route, 500, { message: "The creator pipeline failed" });
        return json(route, 200, state.creator);
      }
      if (method === "POST") {
        const body = (call.body ?? {}) as Json;
        createdCounter += 1;
        const id = `req-created-${createdCounter}`;
        const now = Date.now();
        const row: Json = {
          id,
          prompt: String(body.prompt ?? ""),
          action: body.action || "install",
          status: "draft",
          createdAt: now,
          updatedAt: now,
          ...(body.target ? { target: body.target } : {}),
        };
        state.creator.unshift(row);
        pushAudit(id, "create", String(row.action), "ok", "Request created");
        return json(route, 201, row);
      }
    }

    const stage = /^\/creator\/requests\/([^/]+)\/(plan|build|approve|apply|rollback|cancel)$/.exec(path);
    if (stage && method === "POST") {
      const id = decodeURIComponent(stage[1]);
      const row = state.creator.find((entry) => entry.id === id);
      if (!row) return json(route, 404, { message: "Creator request not found" });
      applyStage(row, stage[2], call.body);
      pushAudit(id, stage[2], String(row.action), "ok", `${stage[2]} completed`);
      return json(route, 200, row);
    }

    const auditRoute = /^\/creator\/requests\/([^/]+)\/audit$/.exec(path);
    if (auditRoute && method === "GET") {
      const id = decodeURIComponent(auditRoute[1]);
      return json(route, 200, audits.get(id) ?? []);
    }

    const single = /^\/creator\/requests\/([^/]+)$/.exec(path);
    if (single && method === "GET") {
      const id = decodeURIComponent(single[1]);
      const row = state.creator.find((entry) => entry.id === id);
      return row ? json(route, 200, row) : json(route, 404, { message: "Creator request not found" });
    }

    return json(route, 404, { message: "Unknown creator route" });
  });

  return {
    base,
    calls,
    state,
    requestsFor: (prefix) => calls.filter((call) => call.path.startsWith(prefix)),
    callsOf: (method, path) =>
      calls.filter((call) => call.method === method && call.path === path),
    waitForRequest: (surface) => {
      const current = gate(surface);
      if (current.started) return Promise.resolve();
      return new Promise<void>((resolve) => current.waiters.push(resolve));
    },
    release: (surface) => gate(surface).resolve(),
  };
}
