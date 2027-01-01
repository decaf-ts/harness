import "reflect-metadata";
import {
  Body,
  Controller,
  Get,
  Headers,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { describe, expect, it, vi } from "vitest";
import { ControllerRouteRegistry } from "../../../../src/backend/server/ControllerRouteRegistry.js";
import { harnessControllers } from "../../../../src/backend/server/module.js";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { registerContributionProvider } from "../../src/backend/providers/contributions/index.js";
import { registerControllerRouteProvider } from "../../src/backend/providers/controllers/index.js";
import { ControlService } from "../../src/backend/services/ControlService.js";
import {
  allowAllPolicy,
  approvalBinding,
  approvalBroker,
  approvedSnapshot,
  captureRejection,
  createControl,
  denyPolicy,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function rawControl(): ControlService {
  const control = new ControlService();
  control.configure({
    environment: {},
    config: {},
    context: undefined,
  });
  return control;
}

function surfaceOf(
  described: Record<string, any>,
  id: string
): Record<string, any> | undefined {
  return described.result.surfaces.find((entry: any) => entry.id === id);
}

function missingOps(
  surface: Record<string, any> | undefined,
  expected: string[]
): string[] {
  const ops = Object.keys(surface?.ops ?? {});
  return expected.filter((name) => !ops.includes(name));
}

function controllerHarness() {
  const routes = new ControllerRouteRegistry();
  for (const controller of harnessControllers(true)) {
    routes.register("harness", controller);
  }
  const host = stubHostServices({
    "harness-controller-routes": routes,
  });
  const harness = createControl();
  return {
    routes,
    control: harness.control,
    dispose(): void {
      harness.dispose();
      host.restore();
    },
  };
}

@Controller("probe")
class ProbeController {
  static calls: string[] = [];

  @Get("items")
  list(@Headers() headers: Record<string, unknown>) {
    ProbeController.calls.push("list");
    return { items: [], headers };
  }

  @Post("items")
  create(@Body() body: Record<string, unknown>) {
    ProbeController.calls.push("create");
    return { created: body };
  }

  @Get("secure")
  secure(@Headers() headers: Record<string, unknown>) {
    ProbeController.calls.push("secure");
    if (!headers.authorization) {
      const error = new Error("credential required") as Error & {
        statusCode?: number;
      };
      error.statusCode = 401;
      throw error;
    }
    return { authorization: headers.authorization };
  }

  @Post("settings")
  saveSettings(@Body() body: Record<string, unknown>) {
    ProbeController.calls.push("settings");
    return { saved: true, keys: Object.keys(body ?? {}) };
  }

  @Get("credentials/:id")
  redacted(@Param("id") id: string) {
    ProbeController.calls.push("redacted");
    return {
      id,
      key: "OPENAI_API_KEY",
      secretRef: "secretRef:OPENAI_API_KEY",
      value: "sk-live-secret",
      secretValue: "sk-live-secret",
      nested: { secret: "hidden", label: "kept" },
    };
  }
}

@Controller("plugins")
class PluginsController {
  @Post(":id/enable")
  enable(@Param("id") id: string) {
    return { enabled: id };
  }

  @Post(":id/disable")
  disable(@Param("id") id: string) {
    return { disabled: id };
  }

  @Post(":id/config")
  updateConfig(@Param("id") id: string, @Body() body: Record<string, unknown>) {
    return { configured: id, body };
  }
}

@Controller()
class CredentialsController {
  @Get("credentials/:id")
  get(@Param("id") id: string) {
    return {
      id,
      key: "OPENAI_API_KEY",
      secretRef: "secretRef:OPENAI_API_KEY",
      value: "sk-live-secret",
      secretValue: "sk-live-secret",
      nested: { secret: "hidden", label: "kept" },
    };
  }
}

@Controller("terminal")
class TerminalController {
  @Get("pty/sessions")
  ptySessions() {
    return [];
  }

  @Post("pty/sessions")
  ptyOpen(@Body() body: Record<string, unknown>) {
    return body;
  }

  @Post("interactions/:id/answer")
  answer(@Param("id") id: string) {
    return { id };
  }

  @Post("interactions/:id/cancel")
  cancel(@Param("id") id: string) {
    return { id };
  }
}

@Controller("browser")
class BrowserController {
  @Get("session")
  view() {
    return { view: true };
  }
}

@Controller("git")
class GitController {
  @Get("status")
  status() {
    return { clean: true };
  }
}

@Controller("memory")
class MemoryController {
  @Get("search")
  search() {
    return [];
  }
}

@Controller("hooks")
class HooksController {
  @Get("list")
  list() {
    return [];
  }
}

@Controller("creator")
class CreatorRequestsController {
  @Post("requests/:id/approve")
  approve(@Param("id") id: string) {
    return { id };
  }

  @Post("requests/:id/apply")
  apply(@Param("id") id: string) {
    return { id };
  }

  @Post("requests/:id/rollback")
  rollback(@Param("id") id: string) {
    return { id };
  }

  @Post("unlock")
  unlock() {
    return { unlocked: true };
  }

  @Post("lock")
  lock() {
    return { locked: true };
  }
}

@Controller("remote")
class RemoteController {
  @Post("requests/:id")
  decide(@Param("id") id: string) {
    return { id };
  }

  @Put("pin")
  setPin() {
    return { pin: true };
  }

  @Put("tunnel-token")
  setTunnelToken() {
    return { token: true };
  }

  @Get("state")
  state() {
    return { state: "on" };
  }
}

@Controller("workspace-settings")
class WorkspaceSettingsController {
  @Get()
  get() {
    return {};
  }

  @Post("pin/check")
  check() {
    return { ok: true };
  }

  @Put("pin")
  setPin() {
    return { ok: true };
  }
}

@Controller("session-auto-resume")
class SessionAutoResumeController {
  @Post("decide")
  decide() {
    return { ok: true };
  }

  @Get("status")
  status() {
    return { ok: true };
  }
}

describe("controller-route backed core domain surfaces", () => {
  it("derives the full required core op matrix and default risk/arg shapes", async () => {
    const harness = controllerHarness();
    try {
      harness.control.replacePolicy(allowAllPolicy());
      const descriptorOf = (id: string): Record<string, any> =>
        harness.control.registryRef().getSurface(id)!.descriptor;
      const surfaceOfDescriptor = (id: string) => {
        const descriptor = descriptorOf(id);
        return { ...descriptor, ops: descriptor.ops ?? {} };
      };

      const expected: Record<string, string[]> = {
        project: [
          "list",
          "get",
          "create",
          "update",
          "delete",
          "assign-workspace",
          "clear-workspace",
        ],
        workspace: [
          "create",
          "update",
          "delete",
          "index",
          "order",
          "activity",
          "picker-list",
          "picker-create",
          "archive-session",
          "unarchive-session",
          "pin-session",
          "unpin-session",
          "mark-read",
          "mark-unread",
          "assign-project",
          "unassign-project",
          "attach-session",
          "detach-session",
          "select",
          "branch",
          "status",
        ],
        session: [
          "create",
          "list",
          "get",
          "detail",
          "update",
          "patch",
          "delete",
          "rename",
          "fork",
          "get-context",
          "set-context",
          "set-settings",
          "permission",
          "select-permission",
          "approvals",
          "graph",
          "events",
          "get-goal",
          "edit-goal",
          "pause-goal",
          "resume-goal",
          "clear-goal",
          "history",
          "list-commands",
          "dispatch-command",
          "export-session",
          "record-session-feedback",
          "send",
          "cancel",
          "cancel-turn",
          "connectors",
          "instructions",
          "tasks",
        ],
        credential: [
          "list-organization",
          "create-organization",
          "get",
          "update",
          "delete",
          "effective-organization",
          "list-project",
          "create-project",
          "effective-project",
          "list-workspace",
          "create-workspace",
          "effective-workspace",
        ],
        settings: ["get", "update"],
        agent: ["start", "create", "get", "cancel"],
        skill: [
          "list",
          "library",
          "candidates",
          "refresh",
          "consolidate",
          "remove",
          "import",
          "source",
          "invoke",
        ],
        plugin: [
          "list",
          "detail",
          "enable",
          "disable",
          "update-config",
          "ui-contributions",
          "ui-module",
          "theme",
        ],
        budget: ["get", "update"],
        integration: [
          "list-organization",
          "create-organization",
          "get",
          "update",
          "delete",
          "effective-organization",
          "list-project",
          "create-project",
          "effective-project",
          "list-workspace",
          "create-workspace",
          "effective-workspace",
        ],
        attachment: ["upload", "list", "get", "content", "remove"],
        files: ["read", "list", "raw", "meta"],
      };
      for (const [surfaceId, ops] of Object.entries(expected)) {
        const surface = surfaceOfDescriptor(surfaceId);
        expect(surface, `surface ${surfaceId}`).toBeDefined();
        expect(
          missingOps(surface, ops.map((name) => `${surfaceId}.${name}`)),
          `missing ${surfaceId} ops`
        ).toEqual([]);
      }

      const inbox = surfaceOfDescriptor("inbox");
      expect(
        missingOps(inbox, [
          "inbox.pending",
          "inbox.snapshot",
          "inbox.list",
          "inbox.markRead",
        ])
      ).toEqual([]);
      const ai = surfaceOfDescriptor("ai");
      expect(
        missingOps(ai, ["ai.providers", "ai.routing-plan", "ai.set-routing"])
      ).toEqual([]);
      const usage = surfaceOfDescriptor("usage");
      expect(
        missingOps(usage, [
          "usage.cost.summary",
          "usage.rows",
          "usage.groups",
          "usage.page",
          "usage.days",
          "usage.totals",
        ])
      ).toEqual([]);
      const workflow = surfaceOfDescriptor("workflow");
      expect(
        missingOps(workflow, [
          "workflow.publish",
          "workflow.run",
          "workflow.create",
          "workflow.list",
          "workflow.update",
          "workflow.remove",
        ])
      ).toEqual([]);
      const board = surfaceOfDescriptor("board");
      expect(
        missingOps(board, [
          "board.view",
          "board.list-sources",
          "board.intake",
          "board.graph",
          "board.validate",
        ])
      ).toEqual([]);

      const project = surfaceOfDescriptor("project");
      expect(project.ops["project.list"]).toMatchObject({
        kind: "query",
        risk: "read",
        tier: "read",
      });
      expect(project.ops["project.create"]).toMatchObject({
        kind: "execute",
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
      });
      expect(project.ops["project.get"].args).toMatchObject({
        type: "object",
        required: ["id"],
        additionalProperties: false,
      });
      expect(project.ops["project.get"].args.properties).toHaveProperty("query");
      expect(project.ops["project.create"].args.properties).toHaveProperty("body");
    } finally {
      harness.dispose();
    }
  });

  it("never exposes human-only approval or security routes in the core manifest", async () => {
    const harness = controllerHarness();
    try {
      harness.control.replacePolicy(allowAllPolicy());
      const described = (await harness.control.describe(
        { detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const forbidden = [
        ["inbox", "inbox.answer"],
        ["inbox", "inbox.cancel"],
        ["approval", "approval.respond"],
        ["approval", "approval.create-session"],
      ] as const;
      for (const [surfaceId, op] of forbidden) {
        const surface = surfaceOf(described, surfaceId);
        expect(surface?.ops?.[op], op).toBeUndefined();
      }
      const summaries = Object.values(described.result.surfaces)
        .flatMap((surface: any) => Object.values(surface.ops ?? {}))
        .map((op: any) => String(op.summary));
      for (const needle of [
        "InteractionsController.answer",
        "InteractionsController.cancel",
        "ApprovalsController.respond",
        "ApprovalsController.createSession",
      ]) {
        expect(
          summaries.some((summary) => summary.includes(needle)),
          needle
        ).toBe(false);
      }
    } finally {
      harness.dispose();
    }
  });

  it("exposes credential metadata reads and read-only approvals under the default policy while hiding credential mutations and answers", async () => {
    const harness = controllerHarness();
    try {
      const defaultDescribed = (await harness.control.describe(
        { detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const credential = surfaceOf(defaultDescribed, "credential")!;
      for (const op of [
        "credential.list-organization",
        "credential.get",
        "credential.effective-organization",
        "credential.list-project",
        "credential.effective-project",
        "credential.list-workspace",
        "credential.effective-workspace",
      ]) {
        expect(credential.ops[op], op).toBeDefined();
      }
      expect(credential.ops["credential.create-organization"]).toBeUndefined();
      expect(credential.ops["credential.update"]).toBeUndefined();
      expect(credential.ops["credential.delete"]).toBeUndefined();

      const session = surfaceOf(defaultDescribed, "session")!;
      expect(session.ops["session.approvals"]).toBeDefined();
      const approval = surfaceOf(defaultDescribed, "approval")!;
      expect(approval.ops["approval.list"]).toBeDefined();
      expect(approval.ops["approval.get"]).toBeDefined();
      expect(approval.ops["approval.respond"]).toBeUndefined();
      expect(approval.ops["approval.create-session"]).toBeUndefined();

      harness.control.replacePolicy(allowAllPolicy());
      const allDescribed = (await harness.control.describe(
        { detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const allCredential = surfaceOf(allDescribed, "credential")!;
      expect(allCredential.ops["credential.create-organization"]).toBeDefined();
      expect(allCredential.ops["credential.update"]).toBeDefined();
      expect(allCredential.ops["credential.delete"]).toBeDefined();
    } finally {
      harness.dispose();
    }
  });
});

describe("controller-route policy, approval, header forwarding and boundaries", () => {
  function probeHarness(services: Record<string, unknown> = {}) {
    const routes = new ControllerRouteRegistry();
    routes.register("harness", ProbeController);
    routes.register("harness", PluginsController);
    routes.register("harness", CredentialsController);
    const host = stubHostServices({
      "harness-controller-routes": routes,
      ...services,
    });
    const harness = createControl();
    return {
      routes,
      control: harness.control,
      dispose(): void {
        harness.dispose();
        host.restore();
      },
    };
  }

  it("allows reads and denies guarded mutations under the default policy, auditing both", async () => {
    ProbeController.calls = [];
    const harness = probeHarness();
    try {
      const read = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.list",
        args: {},
      });
      expect(read.ok).toBe(true);
      expect(read.result).toMatchObject({ items: [] });
      expect(ProbeController.calls).toEqual(["list"]);

      const invite = vi.spyOn(harness.routes, "invoke");
      const denied = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "probe",
          op: "probe.create",
          args: { body: { name: "blocked" } },
        })
      );
      expect(denied.controlCode).toBe("POLICY_DENIED");
      expect(invite).not.toHaveBeenCalled();
      expect(ProbeController.calls).toEqual(["list"]);

      const probeDescriptor = harness.control
        .registryRef()
        .getSurface("probe")!.descriptor;
      expect(probeDescriptor.ops!["probe.create"]).toMatchObject({
        kind: "execute",
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
      });

      const credentialRead = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.redacted",
        args: { id: "cred-default" },
      });
      expect(credentialRead.ok).toBe(true);
      expect(credentialRead.result).toEqual({
        id: "cred-default",
        key: "OPENAI_API_KEY",
        secretRef: "secretRef:OPENAI_API_KEY",
        nested: { label: "kept" },
      });

      const audit = JSON.stringify(harness.control.audit.all());
      expect(audit).toContain("probe.list");
      expect(audit).toContain("probe.create");
      expect(audit).toContain('"decision":"deny"');
    } finally {
      harness.dispose();
    }
  });

  it("still requires host approval for guarded ops under allow-all, and blocks under a denied policy", async () => {
    ProbeController.calls = [];
    const harness = probeHarness({
      "harness-approval-broker": approvalBroker({
        "approval-probe-create": approvedSnapshot(
          approvalBinding({
            surface: "probe",
            op: "probe.create",
            args: { body: { name: "approved" } },
          })
        ),
      }),
    });
    try {
      harness.control.replacePolicy(allowAllPolicy());

      const approvalRequired = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "probe",
          op: "probe.create",
          args: { body: { name: "needs-approval" } },
        })
      );
      expect(approvalRequired.controlCode).toBe("APPROVAL_REQUIRED");
      expect(approvalRequired.details).toMatchObject({
        approvalRequired: true,
        surface: "probe",
        op: "probe.create",
        risk: "guarded",
        tier: "admin",
        approvalSurface: "host",
      });
      expect(ProbeController.calls).toEqual([]);

      const stillRequired = await captureRejection(() =>
        executeControl(
          harness.control,
          {
            surface: "probe",
            op: "probe.create",
            args: { body: { name: "approved" } },
          },
          { approvalSatisfied: true }
        )
      );
      expect(stillRequired.controlCode).toBe("APPROVAL_REQUIRED");
      expect(ProbeController.calls).toEqual([]);

      const approved = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.create",
        args: { body: { name: "approved" } },
        approvalId: "approval-probe-create",
      });
      expect(approved.ok).toBe(true);
      expect(approved.result).toEqual({ created: { name: "approved" } });
      expect(ProbeController.calls).toEqual(["create"]);

      harness.control.replacePolicy(denyPolicy("probe.list"));
      const denied = await captureRejection(() =>
        queryControl(harness.control, {
          surface: "probe",
          query: "probe.list",
          args: {},
        })
      );
      expect(denied.controlCode).toBe("POLICY_DENIED");
      expect(ProbeController.calls).toEqual(["create"]);

      const audit = harness.control.audit.all();
      expect(
        audit.some(
          (entry: any) =>
            entry.op === "probe.create" &&
            entry.decision === "deny" &&
            entry.reasonCode === "NOT_ALLOWED"
        )
      ).toBe(true);
    } finally {
      harness.dispose();
    }
  });

  it("forwards caller authorization/approval headers into the controller and fails closed without them", async () => {
    ProbeController.calls = [];
    const harness = probeHarness();
    try {
      harness.control.replacePolicy(allowAllPolicy());
      const headers = {
        authorization: "Bearer host-token",
        "x-harness-approval-token": "approval-token",
        "x-harness-approval-pin": "1234",
      };

      const forwarded = await executeControl(
        harness.control,
        { surface: "probe", op: "probe.list", args: {} },
        { requestHeaders: headers }
      );
      expect(forwarded.result).toEqual({
        items: [],
        headers: {
          authorization: "Bearer host-token",
          "x-harness-approval-token": "approval-token",
          "x-harness-approval-pin": "1234",
        },
      });

      const toolChannel = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.list",
        args: {},
      });
      expect(toolChannel.result.headers).toEqual({});

      const closed = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "probe",
          op: "probe.secure",
          args: {},
        })
      );
      expect(closed.controlCode).toBe("POLICY_DENIED");

      const authorized = await executeControl(
        harness.control,
        { surface: "probe", op: "probe.secure", args: {} },
        { requestHeaders: { authorization: "Bearer host-token" } }
      );
      expect(authorized.result).toEqual({ authorization: "Bearer host-token" });

      const audit = JSON.stringify(harness.control.audit.all());
      expect(audit).not.toContain("host-token");
      expect(audit).not.toContain("approval-token");
      expect(audit).not.toContain("1234");
      expect(JSON.stringify(harness.control.describe({ detail: "full" }) as any)).not.toContain(
        "requestHeaders"
      );
    } finally {
      harness.dispose();
    }
  });

  it("denies protected settings keys, control plugin config changes and redacts credential results", async () => {
    const settingsBodies = [
      { security: { mode: "open" } },
      { approval: { required: false } },
      { policy: { mode: "all" } },
      { auth: { token: "x" } },
      { tenant: "other" },
      { rls: { enabled: false } },
      { nested: { securityMode: "open" } },
    ];
    const benignBody = { values: { apiKey: "sk-live", model: "m1" } };
    const pluginCases: Array<[string, Record<string, unknown>]> = [
      ["plugin.enable", { id: "control" }],
      ["plugin.disable", { id: "control" }],
      [
        "plugin.update-config",
        { id: "control", body: { values: { policy: {} } } },
      ],
    ];
    const terminalEnableArgs = { id: "terminal" };
    const snapshots: Record<string, Record<string, any>> = {};
    settingsBodies.forEach((body, index) => {
      snapshots[`approval-settings-${index}`] = approvedSnapshot(
        approvalBinding({
          surface: "probe",
          op: "probe.save-settings",
          args: { body },
        })
      );
    });
    snapshots["approval-settings-benign"] = approvedSnapshot(
      approvalBinding({
        surface: "probe",
        op: "probe.save-settings",
        args: { body: benignBody },
      })
    );
    pluginCases.forEach(([op, args], index) => {
      snapshots[`approval-plugin-${index}`] = approvedSnapshot(
        approvalBinding({ surface: "plugin", op, args })
      );
    });
    snapshots["approval-plugin-terminal"] = approvedSnapshot(
      approvalBinding({
        surface: "plugin",
        op: "plugin.enable",
        args: terminalEnableArgs,
      })
    );

    const harness = probeHarness({
      "harness-approval-broker": approvalBroker(snapshots),
    });
    try {
      harness.control.replacePolicy(allowAllPolicy());

      for (const [index, body] of settingsBodies.entries()) {
        const denied = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "probe",
            op: "probe.save-settings",
            args: { body },
            approvalId: `approval-settings-${index}`,
          })
        );
        expect(denied.controlCode).toBe("POLICY_DENIED");
      }

      const benign = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.save-settings",
        args: { body: benignBody },
        approvalId: "approval-settings-benign",
      });
      expect(benign.ok).toBe(true);

      for (const [index, [op, args]] of pluginCases.entries()) {
        const denied = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "plugin",
            op,
            args,
            approvalId: `approval-plugin-${index}`,
          })
        );
        expect(denied.controlCode).toBe("POLICY_DENIED");
      }
      const otherPlugin = await executeControl(harness.control, {
        surface: "plugin",
        op: "plugin.enable",
        args: terminalEnableArgs,
        approvalId: "approval-plugin-terminal",
      });
      expect(otherPlugin.result).toEqual({ enabled: "terminal" });

      const credential = await executeControl(harness.control, {
        surface: "probe",
        op: "probe.redacted",
        args: { id: "cred-1" },
      });
      expect(credential.result).toEqual({
        id: "cred-1",
        key: "OPENAI_API_KEY",
        secretRef: "secretRef:OPENAI_API_KEY",
        nested: { label: "kept" },
      });
      expect(JSON.stringify(credential.result)).not.toContain("sk-live-secret");
    } finally {
      harness.dispose();
    }
  });
});

describe("plugin controller routes and inferred layer composition", () => {
  function pluginContributionHarness() {
    const routes = new ControllerRouteRegistry();
    const contributions = new ContributionRegistry();
    const host = stubHostServices({
      "harness-controller-routes": routes,
    });
    const controlHarness = createControl();
    const disposeContribution = registerContributionProvider(
      controlHarness.control,
      {
        contributions,
        controllerRoutes: routes,
      }
    );
    return {
      routes,
      contributions,
      control: controlHarness.control,
      dispose(): void {
        disposeContribution();
        controlHarness.dispose();
        host.restore();
      },
    };
  }

  it("exposes enabled plugin controller routes as kebab-case <plugin>.<handler> ops and drops human-only ones", async () => {
    const harness = pluginContributionHarness();
    try {
      for (const [id, label] of [
        ["terminal", "Terminal"],
        ["browser", "Browser"],
        ["git", "Git"],
        ["memory", "Memory"],
        ["hooks", "Hooks"],
        ["creator", "Creator"],
        ["remote", "Remote"],
        ["workspaces", "Workspaces"],
        ["session-auto-resume", "Session auto resume"],
      ]) {
        harness.contributions.registerPanel(
          {
            kind: "panel",
            id: `${id}.panel`,
            title: `${label} panel`,
            description: `${label} panel`,
            slot: "sidebar",
          },
          { pluginId: id }
        );
      }
      harness.routes.register("terminal", TerminalController);
      harness.routes.register("browser", BrowserController);
      harness.routes.register("git", GitController);
      harness.routes.register("memory", MemoryController);
      harness.routes.register("hooks", HooksController);
      harness.routes.register("creator", CreatorRequestsController);
      harness.routes.register("remote", RemoteController);
      harness.routes.register("workspaces", WorkspaceSettingsController);
      harness.routes.register("session-auto-resume", SessionAutoResumeController);

      harness.control.replacePolicy(allowAllPolicy());
      const described = (await harness.control.describe(
        { detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;

      const expected: Record<string, string[]> = {
        terminal: ["terminal.pty-sessions", "terminal.pty-open"],
        browser: ["browser.view"],
        git: ["git.status"],
        memory: ["memory.search"],
        hooks: ["hooks.list"],
        remote: ["remote.state"],
        "session-auto-resume": ["session-auto-resume.status"],
      };
      for (const [surfaceId, ops] of Object.entries(expected)) {
        const surface = surfaceOf(described, surfaceId);
        expect(surface, `surface ${surfaceId}`).toBeDefined();
        expect(missingOps(surface, ops), `missing ${surfaceId} ops`).toEqual([]);
      }
      const excludedRoutes: Array<[string, string, string]> = [
        ["terminal", "terminal", "answer"],
        ["terminal", "terminal", "cancel"],
        ["creator", "creator.approve", "approve"],
        ["creator", "creator.apply", "apply"],
        ["creator", "creator.rollback", "rollback"],
        ["creator", "creator.unlock", "unlock"],
        ["creator", "creator.lock", "lock"],
        ["remote", "remote.decide", "decide"],
        ["remote", "remote.set-pin", "setPin"],
        ["remote", "remote.set-tunnel-token", "setTunnelToken"],
        ["workspaces", "workspaces.check", "check"],
        ["workspaces", "workspaces.set-pin", "setPin"],
        ["session-auto-resume", "session-auto-resume.decide", "decide"],
      ];
      const summaries = described.result.surfaces.flatMap((surface: any) =>
        Object.entries(surface.ops ?? {}).map(([name, op]: [string, any]) => ({
          name,
          summary: String(op.summary ?? ""),
          backing: String(op.backing?.provider ?? ""),
        }))
      );
      for (const [surfaceId, routeController, handler] of excludedRoutes) {
        expect(
          summaries.some(
            (entry: any) =>
              entry.name.startsWith(`${surfaceId}.`) &&
              entry.summary.includes(`(${routeController}.${handler})`)
          ),
          `${surfaceId} route ${handler} should not be exposed`
        ).toBe(false);
      }
      // A built-in human-only provider op may exist, but it must not be the route-derived one.
      const approve = surfaceOf(described, "creator")?.ops?.["creator.approve"];
      if (approve) {
        expect(approve.summary).not.toContain("CreatorRequestsController.approve");
        expect(approve.backing?.provider).not.toBe("harness-controller-routes");
      }
    } finally {
      harness.dispose();
    }
  });

  it("removes and reloads plugin controller route ops without restart and on plugin disable", async () => {
    const harness = pluginContributionHarness();
    try {
      const disposePanel = harness.contributions.registerPanel(
        {
          kind: "panel",
          id: "terminal.panel",
          title: "Terminal panel",
          description: "Terminal panel",
          slot: "sidebar",
        },
        { pluginId: "terminal" }
      );
      const disposeController = harness.routes.register(
        "terminal",
        TerminalController
      );
      harness.control.replacePolicy(allowAllPolicy());

      const readSurface = async () =>
        surfaceOf(
          (await harness.control.describe(
            { surface: "terminal", detail: "full" },
            { principal: "tester", channel: "tool" }
          )) as Record<string, any>,
          "terminal"
        );

      expect((await readSurface())?.ops?.["terminal.pty-open"]).toBeDefined();
      disposeController();
      expect((await readSurface())?.ops?.["terminal.pty-open"]).toBeUndefined();
      expect((await readSurface())?.ops?.["terminal.pty-sessions"]).toBeUndefined();

      disposePanel();
      expect(await readSurface()).toBeUndefined();
      expect(harness.control.hasSurface("terminal")).toBe(false);
    } finally {
      harness.dispose();
    }
  });

  it("merges route ops onto explicit and inferred layers on shared surface ids and disposes cleanly", async () => {
    const routes = new ControllerRouteRegistry();
    routes.register("harness", ProbeController);
    const control = rawControl();
    try {
      control.replacePolicy(allowAllPolicy());
      const disposeExplicit = control.registerSurface(
        {
          id: "probe",
          title: "Explicit probe",
          version: 1,
          ops: {
            "probe.list": {
              kind: "query",
              risk: "read",
              tier: "read",
              version: 1,
              summary: "explicit list",
              args: { type: "object", properties: {}, additionalProperties: false },
            },
            "probe.explicit": {
              kind: "execute",
              risk: "read",
              tier: "read",
              version: 1,
              summary: "explicit only",
              args: { type: "object", properties: {}, additionalProperties: false },
            },
          },
        },
        {
          ops: {
            "probe.list": () => ({ source: "explicit" }),
            "probe.explicit": () => ({ source: "explicit-only" }),
          },
        }
      );
      const disposeRoutes = registerControllerRouteProvider(control, routes);
      const described = (await control.describe(
        { surface: "probe", detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const surface = surfaceOf(described, "probe")!;
      expect(surface.title).toBe("Explicit probe");
      expect(surface.ops["probe.list"].summary).toBe("explicit list");
      expect(surface.ops["probe.explicit"]).toBeDefined();
      expect(surface.ops["probe.create"]).toBeDefined();
      expect(surface.ops["probe.save-settings"]).toBeDefined();

      disposeRoutes();
      const afterRoutes = (await control.describe(
        { surface: "probe", detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const restored = surfaceOf(afterRoutes, "probe")!;
      expect(restored.ops["probe.list"].summary).toBe("explicit list");
      expect(restored.ops["probe.explicit"]).toBeDefined();
      expect(restored.ops["probe.create"]).toBeUndefined();
      disposeExplicit();
    } finally {
      control.deactivate();
    }
  });

  it("composes multiple inferred layers per surface id (plugin inferred + core route inferred)", async () => {
    const routes = new ControllerRouteRegistry();
    routes.register("harness", ProbeController);
    const control = rawControl();
    try {
      control.replacePolicy(allowAllPolicy());
      const disposePluginLayer = control.registerInferredSurface(
        "probe-plugin",
        {
          id: "probe",
          title: "Probe plugin",
          version: 1,
          ops: {
            "probe.ping": {
              kind: "query",
              risk: "read",
              tier: "read",
              version: 1,
              summary: "plugin ping",
              args: { type: "object", properties: {}, additionalProperties: false },
            },
          },
        },
        { ops: { "probe.ping": () => ({ pong: true }) } }
      );
      const disposeRoutes = registerControllerRouteProvider(control, routes);
      const described = (await control.describe(
        { surface: "probe", detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const surface = surfaceOf(described, "probe")!;
      expect(surface.ops["probe.ping"]).toBeDefined();
      expect(surface.ops["probe.list"]).toBeDefined();
      expect(surface.ops["probe.create"]).toBeDefined();

      disposeRoutes();
      const afterRouteDispose = (await control.describe(
        { surface: "probe", detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const remaining = surfaceOf(afterRouteDispose, "probe")!;
      expect(remaining.ops["probe.ping"]).toBeDefined();
      expect(remaining.ops["probe.list"]).toBeUndefined();
      disposePluginLayer();
    } finally {
      control.deactivate();
    }
  });

  it("merges core route ops onto built-in surfaces without dropping built-in ops", async () => {
    const harness = controllerHarness();
    try {
      harness.control.replacePolicy(allowAllPolicy());
      const described = (await harness.control.describe(
        { detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      expect(surfaceOf(described, "inbox")!.ops["inbox.list"]).toBeDefined();
      expect(surfaceOf(described, "inbox")!.ops["inbox.pending"]).toBeDefined();
      expect(surfaceOf(described, "usage")!.ops["usage.cost.summary"]).toBeDefined();
      expect(surfaceOf(described, "usage")!.ops["usage.rows"]).toBeDefined();
      expect(surfaceOf(described, "workflow")!.ops["workflow.publish"]).toBeDefined();
      expect(surfaceOf(described, "workflow")!.ops["workflow.create"]).toBeDefined();
      expect(surfaceOf(described, "board")!.ops["board.view"]).toBeDefined();
      expect(surfaceOf(described, "files")!.ops["files.list"]).toBeDefined();
    } finally {
      harness.dispose();
    }
  });
});

describe("plugin controller surface route ops (stubbed fixture router)", () => {
  it("builds plugin surfaces from routes even when the plugin has only controller routes", async () => {
    const routes = new ControllerRouteRegistry();
    routes.register("terminal", TerminalController);
    const contributions = new ContributionRegistry();
    const host = stubHostServices({
      "harness-controller-routes": routes,
    });
    const controlHarness = createControl();
    const disposeContribution = registerContributionProvider(
      controlHarness.control,
      {
        contributions,
        controllerRoutes: routes,
        loader: { enabledPluginIds: () => ["terminal"] },
      }
    );
    try {
      controlHarness.control.replacePolicy(allowAllPolicy());
      const described = (await controlHarness.control.describe(
        { surface: "terminal", detail: "full" },
        { principal: "tester", channel: "tool" }
      )) as Record<string, any>;
      const surface = surfaceOf(described, "terminal")!;
      expect(surface).toBeDefined();
      expect(surface.ops["terminal.pty-open"]).toBeDefined();
      expect(surface.ops["terminal.pty-sessions"].risk).toBe("read");
      expect(surface.ops["terminal.pty-open"].requiresApproval).toBe(true);
      expect(surface.ops["terminal.answer"]).toBeUndefined();
    } finally {
      disposeContribution();
      controlHarness.dispose();
      host.restore();
    }
  });
});
