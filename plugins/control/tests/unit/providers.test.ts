import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import {
  allowAllPolicy,
  captureRejection,
  createCommandHarness,
  createControl,
  createHostSettings,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function dateAt(value: string): number {
  return Date.parse(value);
}

describe("control board request providers (op and slash command)", () => {
  it("summarizes costs for a project through usage.cost.summary and /costs", async () => {
    const costRows = [
      {
        projectId: "proj_alpha",
        projectName: "Alpha Project",
        model: "model-a",
        totalCost: 2.5,
        calls: 3,
        inputTokens: 100,
        outputTokens: 50,
        currency: "USD",
      },
      {
        projectId: "proj_beta",
        model: "model-b",
        totalCost: 9,
        calls: 1,
        inputTokens: 10,
        outputTokens: 10,
        currency: "USD",
      },
    ];
    const cost = {
      groups: vi.fn(async () => costRows),
      saved: vi.fn(async () => costRows),
    };
    const projects = {
      list: vi.fn(async () => [
        { id: "proj_alpha", key: "ALP", name: "Alpha Project" },
        { id: "proj_beta", key: "BET", name: "Beta Project" },
      ]),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": projects,
    });
    const controlHarness = createControl();
    const commandHarness = createCommandHarness(controlHarness.control);
    try {
      const direct = await executeControl(controlHarness.control, {
        surface: "usage",
        op: "usage.cost.summary",
        args: {
          project: "Alpha Project",
          from: "2026-01-01",
          to: "2026-01-31",
        },
      });
      expect(direct.ok).toBe(true);
      expect(projects.list).toHaveBeenCalled();
      expect(cost.groups).toHaveBeenCalledWith("2026-01-01", "2026-01-31");
      expect(direct.result).toMatchObject({
        total: 2.5,
        currency: "USD",
        range: { from: "2026-01-01", to: "2026-01-31" },
        calls: 3,
        tokens: { input: 100, output: 50 },
        projectRef: "s:project:proj_alpha",
      });
      expect(direct.result.groups).toHaveLength(1);
      expect(direct.result.groups[0]).toMatchObject({
        projectId: "proj_alpha",
        model: "model-a",
        calls: 3,
        tokens: 150,
        cost: 2.5,
      });

      cost.groups.mockClear();
      cost.saved.mockClear();
      const execution = await commandHarness.dispatcher.executeLine(
        "session-1",
        '/costs "Alpha Project" 2026-02-01 2026-02-28'
      );
      expect(execution.result.kind).toBe("success");
      const payload = JSON.parse(
        (execution.result as { text: string }).text
      ) as Record<string, any>;
      expect(payload.projectRef).toBe("s:project:proj_alpha");
      expect(payload.total).toBe(2.5);
      expect(cost.saved).toHaveBeenCalledWith(
        "2026-02-01",
        "2026-02-28",
        "session-1"
      );
      expect(commandHarness.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
      const done = commandHarness.events[1];
      expect(done.payload.result.kind).toBe("success");
    } finally {
      commandHarness.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("merges interactions and inbox items for inbox.list and /pending questions", async () => {
    const pendingInteractions = [
      {
        id: "q-1",
        kind: "question",
        sessionId: "session-1",
        payload: { title: "Which environment?" },
        createdAt: "2026-01-03T00:00:00.000Z",
      },
      {
        id: "appr-1",
        kind: "approval",
        sessionId: "session-1",
        payload: { title: "Approve deploy?" },
        createdAt: "2026-01-02T00:00:00.000Z",
      },
    ];
    const inboxRows = [
      {
        id: "q-1",
        category: "interaction",
        refId: "q-1",
        kind: "question",
        title: "Duplicate question row",
        sessionId: "session-1",
        status: "pending",
        occurredAt: dateAt("2026-01-03T00:00:00.000Z"),
      },
      {
        id: "q-2",
        category: "interaction",
        refId: "q-2",
        kind: "question",
        title: "Which branch?",
        sessionId: "session-1",
        status: "pending",
        occurredAt: dateAt("2026-01-04T00:00:00.000Z"),
      },
      {
        id: "notice-1",
        category: "notice",
        kind: "notice",
        title: "Build finished",
        sessionId: "session-1",
        status: "read",
        occurredAt: dateAt("2026-01-01T00:00:00.000Z"),
      },
    ];
    const interactions = {
      listPending: vi.fn(async (session?: string) =>
        session ? pendingInteractions.filter((row) => row.sessionId === session) : pendingInteractions
      ),
    };
    const inbox = {
      list: vi.fn(async (filter: Record<string, any>) =>
        inboxRows.filter((row) => {
          if (filter.status && row.status !== filter.status) return false;
          if (filter.category && row.category !== filter.category) return false;
          if (filter.kind && row.kind !== filter.kind) return false;
          if (filter.sessionId && row.sessionId !== filter.sessionId) return false;
          return true;
        })
      ),
      markRead: vi.fn(async () => ({ status: "read" })),
    };
    const host = stubHostServices({
      "harness-interactions": interactions,
      "harness-inbox-projection": inbox,
    });
    const controlHarness = createControl();
    const commandHarness = createCommandHarness(controlHarness.control);
    try {
      const merged = await queryControl(controlHarness.control, {
        surface: "inbox",
        query: "inbox.list",
        args: { category: "interaction" },
        session: "session-1",
      });
      expect(merged.ok).toBe(true);
      expect(merged.result.count).toBe(3);
      const ids = merged.result.items.map((item: any) => item.id);
      expect(ids).toContain("q-1");
      expect(ids).toContain("q-2");
      expect(ids).toContain("appr-1");
      expect(ids.filter((id: string) => id === "q-1")).toHaveLength(1);
      expect(
        merged.result.items.find((item: any) => item.id === "q-1")
      ).toMatchObject({
        ref: "s:interaction:q-1",
        category: "interaction",
        title: "Which environment?",
      });

      const readOnly = await queryControl(controlHarness.control, {
        surface: "inbox",
        query: "inbox.list",
        args: { status: "read" },
        session: "session-1",
      });
      expect(readOnly.result.items).toHaveLength(1);
      expect(readOnly.result.items[0]).toMatchObject({
        id: "notice-1",
        status: "read",
      });
      expect(interactions.listPending).toHaveBeenCalledWith("session-1");

      const execution = await commandHarness.dispatcher.executeLine(
        "session-1",
        "/pending questions"
      );
      expect(execution.result.kind).toBe("success");
      const payload = JSON.parse(
        (execution.result as { text: string }).text
      ) as Record<string, any>;
      expect(payload.items.map((item: any) => item.id).sort()).toEqual([
        "q-1",
        "q-2",
      ]);
      expect(payload.items.every((item: any) => item.kind === "question")).toBe(
        true
      );
      expect(commandHarness.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
    } finally {
      commandHarness.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("creates sessions in a workspace or project, rejects both, and serves /new", async () => {
    const created: Array<Record<string, unknown>> = [];
    const sessions = {
      create: vi.fn(async (body: Record<string, unknown>) => {
        created.push(body);
        return {
          sessionId: `sess_${created.length}`,
          title: body.title,
          ...(body.workspaceId ? { workspaceId: body.workspaceId } : {}),
          ...(body.projectId ? { projectId: body.projectId } : {}),
        };
      }),
      list: vi.fn(async () => []),
      get: vi.fn(),
    };
    const workspaces = {
      list: vi.fn(async () => [
        { id: "ws_alpha", title: "Alpha Workspace", path: "/tmp/alpha" },
      ]),
      baseline: vi.fn(async () => ({ activeWorkspaceId: "ws_alpha" })),
      select: vi.fn(),
    };
    const projects = {
      list: vi.fn(async () => [
        { id: "proj_alpha", key: "ALP", name: "Alpha Project" },
      ]),
    };
    const host = stubHostServices({
      "harness-session-api": sessions,
      "harness-workspace-registry": workspaces,
      "harness-projects": projects,
    });
    const controlHarness = createControl();
    const commandHarness = createCommandHarness(controlHarness.control);
    try {
      const inWorkspace = await executeControl(controlHarness.control, {
        surface: "session",
        op: "session.create",
        args: { workspace: "Alpha Workspace", title: "New chat" },
      });
      expect(inWorkspace.ok).toBe(true);
      expect(sessions.create).toHaveBeenLastCalledWith({
        workspaceId: "ws_alpha",
        title: "New chat",
      });
      expect(inWorkspace.result).toMatchObject({
        sessionRef: "s:session:sess_1",
        sessionId: "sess_1",
        title: "New chat",
        workspaceRef: "s:workspace:ws_alpha",
      });

      const inProject = await executeControl(controlHarness.control, {
        surface: "session",
        op: "session.create",
        args: { project: "ALP" },
      });
      expect(inProject.ok).toBe(true);
      expect(sessions.create).toHaveBeenLastCalledWith({
        projectId: "proj_alpha",
      });
      expect(inProject.result).toMatchObject({
        sessionRef: "s:session:sess_2",
        projectRef: "s:project:proj_alpha",
      });

      const both = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "session",
          op: "session.create",
          args: { workspace: "ws_alpha", project: "ALP" },
        })
      );
      expect(both.controlCode).toBe("VALIDATION");
      expect(sessions.create).toHaveBeenCalledTimes(2);

      const missing = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "session",
          op: "session.create",
          args: { workspace: "Missing Workspace" },
        })
      );
      expect(missing.controlCode).toBe("NOT_FOUND");

      const defaultActive = await executeControl(controlHarness.control, {
        surface: "session",
        op: "session.create",
        args: {},
      });
      expect(defaultActive.result.workspaceRef).toBe("s:workspace:ws_alpha");
      expect(sessions.create).toHaveBeenLastCalledWith({
        workspaceId: "ws_alpha",
      });

      sessions.create.mockClear();
      const execution = await commandHarness.dispatcher.executeLine(
        "session-1",
        '/new "Alpha Workspace" My chat'
      );
      expect(execution.result.kind).toBe("success");
      expect(sessions.create).toHaveBeenCalledWith({
        workspaceId: "ws_alpha",
        title: "My chat",
      });
      expect(commandHarness.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
    } finally {
      commandHarness.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });

  it("describes and sets typed settings with revision CAS, idempotency and protected denial", async () => {
    const settings = createHostSettings({
      securityMode: "strict",
      approvalRequired: true,
      retries: 3,
      flag: true,
      list: ["a"],
      meta: { x: 1 },
    });
    const host = stubHostServices(settings.values);
    const controlHarness = createControl();
    const commandHarness = createCommandHarness(controlHarness.control);
    try {
      const described = await queryControl(controlHarness.control, {
        surface: "settings",
        query: "settings.describe",
        args: { prefix: "general" },
      });
      expect(described.ok).toBe(true);
      const items = described.result.items as Array<Record<string, any>>;
      const byKey = Object.fromEntries(items.map((item) => [item.key, item]));
      expect(byKey["general.workDetail"]).toMatchObject({
        key: "general.workDetail",
        type: "enum",
        values: ["standard", "detailed", "verbose"],
        controlWritable: true,
        protected: false,
      });
      expect(byKey["general.securityMode"]).toMatchObject({
        key: "general.securityMode",
        controlWritable: false,
        protected: true,
      });
      expect(byKey["general.retries"].type).toBe("number");
      expect(byKey["general.flag"].type).toBe("boolean");
      expect(byKey["general.list"].type).toBe("array");
      expect(byKey["general.meta"].type).toBe("object");

      const staleBefore = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.workDetail", value: "detailed" },
          expect: { rev: 0 },
        })
      );
      expect(staleBefore.controlCode).toBe("STALE_REVISION");
      expect(staleBefore.details).toMatchObject({
        rev: 1,
        current: { key: "general.workDetail", rev: 1, value: "standard" },
      });
      expect(settings.general.service.save).not.toHaveBeenCalled();

      const invalid = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.workDetail", value: "loud" },
        })
      );
      expect(invalid.controlCode).toBe("VALIDATION");
      expect(settings.general.service.save).not.toHaveBeenCalled();

      const wrote = await executeControl(controlHarness.control, {
        surface: "settings",
        op: "settings.set",
        args: { key: "general.workDetail", value: "detailed" },
        expect: { rev: 1 },
      });
      expect(wrote.ok).toBe(true);
      expect(wrote.result).toEqual({
        ref: "s:setting:general.workDetail",
        key: "general.workDetail",
        value: "detailed",
        rev: 2,
      });
      expect(settings.general.service.save).toHaveBeenCalledWith({
        workDetail: "detailed",
      });

      const staleAfter = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.workDetail", value: "verbose" },
          expect: { rev: 1 },
        })
      );
      expect(staleAfter.controlCode).toBe("STALE_REVISION");
      expect(staleAfter.details).toMatchObject({
        rev: 2,
        current: { key: "general.workDetail", value: "detailed" },
      });

      const numberCoercion = await executeControl(controlHarness.control, {
        surface: "settings",
        op: "settings.set",
        args: { key: "general.retries", value: "7" },
      });
      expect(numberCoercion.result.value).toBe(7);
      const badNumber = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.retries", value: "seven" },
        })
      );
      expect(badNumber.controlCode).toBe("VALIDATION");

      const boolCoercion = await executeControl(controlHarness.control, {
        surface: "settings",
        op: "settings.set",
        args: { key: "general.flag", value: "false" },
      });
      expect(boolCoercion.result.value).toBe(false);
      const badBool = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.flag", value: "yes" },
        })
      );
      expect(badBool.controlCode).toBe("VALIDATION");

      const badArray = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.list", value: "not-an-array" },
        })
      );
      expect(badArray.controlCode).toBe("VALIDATION");
      const badObject = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.meta", value: [] },
        })
      );
      expect(badObject.controlCode).toBe("VALIDATION");

      const unknown = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.missing", value: "x" },
        })
      );
      expect(unknown.controlCode).toBe("CAPABILITY_NOT_ALLOWED");

      settings.general.service.save.mockClear();
      const idemArgs = { key: "general.language", value: "pt" };
      const firstIdem = await executeControl(controlHarness.control, {
        surface: "settings",
        op: "settings.set",
        args: idemArgs,
        idem: "set-language-1",
      });
      expect(firstIdem.ok).toBe(true);
      expect(firstIdem.replayed).toBeUndefined();
      expect(settings.general.service.save).toHaveBeenCalledTimes(1);

      const replay = await executeControl(controlHarness.control, {
        surface: "settings",
        op: "settings.set",
        args: idemArgs,
        idem: "set-language-1",
      });
      expect(replay.ok).toBe(true);
      expect(replay.replayed).toBe(true);
      expect(replay.result).toEqual(firstIdem.result);
      expect(settings.general.service.save).toHaveBeenCalledTimes(1);

      const conflict = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.language", value: "en" },
          idem: "set-language-1",
        })
      );
      expect(conflict.controlCode).toBe("CONFLICT");

      controlHarness.control.replacePolicy(allowAllPolicy());
      const protectedWrite = await captureRejection(() =>
        executeControl(controlHarness.control, {
          surface: "settings",
          op: "settings.set",
          args: { key: "general.securityMode", value: "open" },
        })
      );
      expect(protectedWrite.controlCode).toBe("POLICY_DENIED");
      expect(protectedWrite.details?.reasonCode).toBe("PROTECTED_SETTING");

      settings.general.service.save.mockClear();
      const slash = await commandHarness.dispatcher.executeLine(
        "session-1",
        "/setting general.workDetail verbose"
      );
      expect(slash.result.kind).toBe("success");
      const payload = JSON.parse((slash.result as { text: string }).text) as Record<
        string,
        any
      >;
      expect(payload).toMatchObject({
        key: "general.workDetail",
        value: "verbose",
      });
      expect(settings.general.service.save).toHaveBeenCalledWith({
        workDetail: "verbose",
      });
      expect(commandHarness.events.map((event) => event.type)).toEqual([
        "command/run",
        "command/done",
      ]);
    } finally {
      commandHarness.dispose();
      controlHarness.dispose();
      host.restore();
    }
  });
});
