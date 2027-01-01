import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { createDefaultPolicy } from "@decaf-ts/integrations/control";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { registerContributionProvider } from "../../src/backend/providers/contributions/index.js";
import {
  allowAllPolicy,
  approvalBinding,
  approvalBroker,
  approvedSnapshot,
  captureRejection,
  createControl,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function harness(options: Record<string, unknown> = {}) {
  const controlHarness = createControl();
  const contributions = new ContributionRegistry();
  const disposeProvider = registerContributionProvider(
    controlHarness.control,
    { contributions, ...options }
  );
  return {
    control: controlHarness.control,
    contributions,
    dispose(): void {
      disposeProvider();
      controlHarness.dispose();
    },
  };
}

function manifestSurface(manifest: Record<string, any>, id: string): any {
  return manifest.surfaces.find((entry: any) => entry.id === id);
}

describe("contribution-backed control surfaces", () => {
  it("auto-registers a control surface for a plugin that only makes normal contributions", async () => {
    const h = harness();
    try {
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.panel",
          title: "Demo panel",
          description: "A contributed panel",
          slot: "sidebar.right.pane.tab",
        },
        { pluginId: "demo" }
      );
      h.contributions.registerPage(
        {
          kind: "page",
          id: "demo.page",
          title: "Demo page",
          description: "A contributed page",
          path: "/demo",
        },
        { pluginId: "demo" }
      );
      h.contributions.registerSurface(
        {
          surface: "tool",
          id: "demo_tool",
          label: "Demo tool",
          description: "A contributed tool",
          location: "demo_tool",
          type: "tool",
        },
        { pluginId: "demo" }
      );
      h.contributions.registerSurface(
        {
          surface: "controller",
          id: "DemoController",
          label: "Demo controller",
          description: "A contributed controller",
          location: "DemoController",
          type: "controller",
        },
        { pluginId: "demo" }
      );

      expect(h.control.hasSurface("demo")).toBe(true);
      const described = await h.control.describe(
        { surface: "demo", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const surface = manifestSurface(
        described.result as Record<string, any>,
        "demo"
      );
      expect(surface).toBeDefined();
      for (const op of [
        "demo.catalogue",
        "demo.panels.list",
        "demo.pages.list",
        "demo.routes.list",
        "demo.forms.list",
        "demo.actions.list",
        "demo.tools.list",
        "demo.controllers.list",
      ]) {
        expect(surface.ops[op]).toBeDefined();
      }
      expect(surface.events["catalog.changed"]).toBeDefined();

      const catalogue = await executeControl(h.control, {
        surface: "demo",
        op: "demo.catalogue",
        args: {},
      });
      expect(catalogue.result.plugin).toBe("demo");
      expect(catalogue.result.surface).toBe("demo");
      expect(
        catalogue.result.panels.map((entry: any) => entry.id)
      ).toContain("demo.panel");
      expect(catalogue.result.pages.map((entry: any) => entry.id)).toContain(
        "demo.page"
      );
      expect(catalogue.result.tools.map((entry: any) => entry.id)).toContain(
        "demo_tool"
      );
      expect(
        catalogue.result.controllers.map((entry: any) => entry.id)
      ).toContain("DemoController");

      const panels = await queryControl(h.control, {
        surface: "demo",
        query: "demo.panels.list",
        args: {},
      });
      expect(panels.result.map((entry: any) => entry.id)).toEqual([
        "demo.panel",
      ]);
    } finally {
      h.dispose();
    }
  });

  it("removes and refreshes the inferred surface on disable, reload and re-enable", async () => {
    const h = harness();
    try {
      const disposePanel = h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.panel",
          title: "Demo panel",
          description: "First revision",
          slot: "sidebar.right.pane.tab",
        },
        { pluginId: "demo" }
      );
      expect(h.control.hasSurface("demo")).toBe(true);
      let described = await h.control.describe(
        { surface: "demo" },
        { principal: "tester", channel: "tool" }
      );
      expect(manifestSurface(described.result as any, "demo")).toBeDefined();

      disposePanel();
      expect(h.control.hasSurface("demo")).toBe(false);
      described = await h.control.describe(
        { surface: "demo" },
        { principal: "tester", channel: "tool" }
      );
      expect(manifestSurface(described.result as any, "demo")).toBeUndefined();

      const disposeReloaded = h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.panel",
          title: "Demo panel reloaded",
          description: "Reloaded revision",
          slot: "sidebar.right.pane.tab",
        },
        { pluginId: "demo" }
      );
      expect(h.control.hasSurface("demo")).toBe(true);
      const panels = await queryControl(h.control, {
        surface: "demo",
        query: "demo.panels.list",
      });
      expect(panels.result[0].title).toBe("Demo panel reloaded");
      disposeReloaded();
      expect(h.control.hasSurface("demo")).toBe(false);
    } finally {
      h.dispose();
    }
  });

  it("merges an explicit surface with inferred entries, preferring the explicit entries without duplicate ids", async () => {
    const h = harness();
    const explicitArgs = {
      type: "object",
      properties: { panel: { type: "string" } },
      additionalProperties: false,
    };
    try {
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.panel",
          title: "Demo panel",
          description: "Panel",
          slot: "sidebar",
        },
        { pluginId: "demo" }
      );
      const explicitHandler = vi.fn(async () => ({ opened: "explicit" }));
      const disposeExplicit = h.control.registerSurface(
        {
          id: "demo",
          title: "Explicit demo surface",
          version: 1,
          ops: {
            "demo.panel.open": {
              kind: "execute",
              risk: "read",
              tier: "read",
              version: 1,
              summary: "Explicit override",
              args: explicitArgs,
            },
            "demo.explicit": {
              kind: "execute",
              risk: "read",
              tier: "read",
              version: 1,
              summary: "Explicit only",
              args: { type: "object", properties: {}, additionalProperties: false },
            },
          },
        },
        { ops: { "demo.panel.open": explicitHandler, "demo.explicit": () => ({ ok: true }) } }
      );
      expect(h.control.listSurfaces().filter((id) => id === "demo")).toHaveLength(
        1
      );
      const described = await h.control.describe(
        { surface: "demo", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const surface = manifestSurface(
        described.result as Record<string, any>,
        "demo"
      );
      expect(surface.title).toBe("Explicit demo surface");
      expect(surface.ops["demo.panel.open"].summary).toBe("Explicit override");
      expect(surface.ops["demo.explicit"]).toBeDefined();
      expect(surface.ops["demo.catalogue"]).toBeDefined();
      expect(surface.ops["demo.panels.list"]).toBeDefined();

      const opened = await executeControl(h.control, {
        surface: "demo",
        op: "demo.panel.open",
        args: { panel: "demo.panel" },
      });
      expect(opened.result).toEqual({ opened: "explicit" });
      expect(explicitHandler).toHaveBeenCalled();
      disposeExplicit();
    } finally {
      h.dispose();
    }
  });

  it("merges plugin control metadata and closes disabled or unclassified mutations by default", async () => {
    const h = harness();
    try {
      h.contributions.register(
        {
          kind: "control",
          id: "demo",
          pluginId: "demo",
          data: {
            surface: "demo",
            title: "Classified demo",
            ops: {
              "demo.panel.focus": { enabled: false },
            },
            commands: {
              "demo.echo": {
                risk: "read",
                tier: "read",
                requiresApproval: false,
              },
            },
          },
        },
        { pluginId: "demo" }
      );
      h.contributions.register(
        {
          kind: "command",
          id: "demo.echo",
          title: "Echo",
          description: "Echo command",
          pluginId: "demo",
          data: { name: "echo" },
        },
        { pluginId: "demo" }
      );
      h.contributions.register(
        {
          kind: "command",
          id: "demo.danger",
          title: "Danger",
          description: "Not allowlisted command",
          pluginId: "demo",
          data: { name: "danger" },
        },
        { pluginId: "demo" }
      );
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.form",
          title: "Demo form",
          description: "A form panel",
          slot: "sidebar",
          props: {
            fields: [
              { name: "title", type: "string", required: true },
              { name: "count", type: "number" },
            ],
          },
        },
        { pluginId: "demo" }
      );

      const described = await h.control.describe(
        { surface: "demo", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const surface = manifestSurface(
        described.result as Record<string, any>,
        "demo"
      );
      expect(surface.title).toBe("Classified demo");
      const descriptor = h.control.registryRef().getSurface("demo")!.descriptor;
      expect(descriptor.ops!["demo.panel.focus"]).toBeUndefined();
      expect(descriptor.ops!["demo.command.demo-echo"]).toBeDefined();
      expect(descriptor.ops!["demo.command.demo-echo"].tier).toBe("read");
      expect(descriptor.ops!["demo.command.demo-danger"]).toBeUndefined();
      // Form mutations default to tier admin + approval, so the default policy denies them.
      expect(descriptor.ops!["demo.form.submit"].tier).toBe("admin");
      expect(descriptor.ops!["demo.form.submit"].requiresApproval).toBe(true);
      expect(descriptor.ops!["demo.tool.invoke"].tier).toBe("admin");
      // No blind auto-exposure of controller/service CRUD methods.
      expect(
        Object.keys(descriptor.ops!).filter((name) =>
          /controller\.(create|update|delete)|service\./.test(name)
        )
      ).toEqual([]);

      const denied = await captureRejection(() =>
        executeControl(h.control, {
          surface: "demo",
          op: "demo.form.submit",
          args: { form: "demo.form", values: { title: "x" } },
        })
      );
      expect(denied.name).toBe("ControlError");
      expect(denied.controlCode).toBe("POLICY_DENIED");

      const forms = await queryControl(h.control, {
        surface: "demo",
        query: "demo.forms.list",
      });
      expect(forms.result[0]).toMatchObject({
        id: "demo.form",
        source: { kind: "panel", id: "demo.form" },
      });
      expect(forms.result[0].fields.map((field: any) => field.name)).toEqual([
        "title",
        "count",
      ]);
      expect(forms.result[0].schema.properties.title.type).toBe("string");
      expect(forms.result[0].schema.required).toContain("title");
    } finally {
      h.dispose();
    }
  });

  it("reuses the command, tool, skill and UI planes for allowlisted invocations", async () => {
    const dispatcher = {
      dispatch: vi.fn(async (id: string) => ({
        commandId: id,
        result: { kind: "success", text: "ok" },
      })),
    };
    const tools = {
      list: vi.fn(() => [
        {
          name: "demo_tool",
          description: "Demo tool",
          parameters: {
            type: "object",
            properties: { value: { type: "string" } },
            required: ["value"],
          },
        },
      ]),
      execute: vi.fn(async () => [
        { callId: "c1", name: "demo_tool", content: "tool-ok", isError: false },
      ]),
    };
    const skills = {
      load: vi.fn(async (name: string) => ({
        name,
        content: "skill-body",
      })),
    };
    const uiBridge = {
      invoke: vi.fn(async (op: string, args: Record<string, unknown>) => ({
        op,
        args,
      })),
    };
    const h = harness({
      commandDispatcher: dispatcher,
      toolRegistry: tools,
      skillRegistry: skills,
      uiBridge,
    });
    try {
      h.control.replacePolicy(allowAllPolicy());
      h.contributions.register(
        {
          kind: "control",
          id: "demo",
          pluginId: "demo",
          data: {
            surface: "demo",
            commands: {
              "demo.echo": { requiresApproval: false },
            },
            tools: {
              demo_tool: { requiresApproval: false },
            },
            skills: {
              "demo-skill": {},
            },
            actions: {
              "demo.action": { requiresApproval: false },
            },
            ops: {
              "demo.command.invoke": { requiresApproval: false },
              "demo.tool.invoke": { requiresApproval: false },
              "demo.skill.invoke": { requiresApproval: false },
              "demo.form.fill": { requiresApproval: false },
              "demo.form.submit": { requiresApproval: false },
              "demo.action.trigger": { requiresApproval: false },
            },
          },
        },
        { pluginId: "demo" }
      );
      h.contributions.register(
        {
          kind: "command",
          id: "demo.echo",
          title: "Echo",
          description: "Echo command",
          pluginId: "demo",
          data: { name: "echo" },
        },
        { pluginId: "demo" }
      );
      h.contributions.registerSurface(
        {
          surface: "tool",
          id: "demo_tool",
          label: "Demo tool",
          description: "A contributed tool",
          location: "demo_tool",
          type: "tool",
        },
        { pluginId: "demo" }
      );
      h.contributions.registerSurface(
        {
          surface: "skill",
          id: "demo-skill",
          label: "Demo skill",
          description: "A contributed skill",
          location: "demo-skill",
          type: "skill",
        },
        { pluginId: "demo" }
      );
      h.contributions.register(
        {
          kind: "toolbarAction",
          id: "demo.action",
          title: "Demo action",
          description: "A contributed action",
          pluginId: "demo",
          data: { title: "Demo action", commandId: "demo.echo" },
        },
        { pluginId: "demo" }
      );
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.form",
          title: "Demo form",
          description: "A form panel",
          slot: "sidebar",
          props: { fields: [{ name: "title", type: "string" }] },
        },
        { pluginId: "demo" }
      );

      const described = await h.control.describe(
        { surface: "demo", detail: "schema" },
        { principal: "tester", channel: "tool" }
      );
      const surface = manifestSurface(
        described.result as Record<string, any>,
        "demo"
      );
      expect(surface.ops["demo.tool.demo-tool"].args.properties.value.type).toBe(
        "string"
      );

      const command = await executeControl(h.control, {
        surface: "demo",
        op: "demo.command.demo-echo",
        args: { args: "hello" },
      });
      expect(command.ok).toBe(true);
      expect(dispatcher.dispatch).toHaveBeenCalledWith("demo.echo", {
        args: "hello",
      });

      const genericCommand = await executeControl(h.control, {
        surface: "demo",
        op: "demo.command.invoke",
        args: { command: "demo.echo", args: "again" },
      });
      expect(genericCommand.ok).toBe(true);
      expect(dispatcher.dispatch).toHaveBeenCalledTimes(2);

      const tool = await executeControl(h.control, {
        surface: "demo",
        op: "demo.tool.invoke",
        args: {
          tool: "demo_tool",
          args: { value: "x" },
          sessionId: "session-1",
        },
      });
      expect(tool.result.content).toBe("tool-ok");
      expect(tools.execute).toHaveBeenCalledWith(
        "session-1",
        [
          expect.objectContaining({
            name: "demo_tool",
            args: { value: "x" },
          }),
        ],
        expect.objectContaining({ toolNames: ["demo_tool"] })
      );

      const skill = await executeControl(h.control, {
        surface: "demo",
        op: "demo.skill.invoke",
        args: { skill: "demo-skill" },
      });
      expect(skill.result).toMatchObject({
        name: "demo-skill",
        content: "skill-body",
      });
      expect(skills.load).toHaveBeenCalledWith("demo-skill");

      const fill = await executeControl(h.control, {
        surface: "demo",
        op: "demo.form.fill",
        args: { form: "demo.form", values: { title: "hello" } },
      });
      expect(fill.ok).toBe(true);
      expect(uiBridge.invoke).toHaveBeenCalledWith(
        "ui.form.fill",
        expect.objectContaining({
          plugin: "demo",
          form: "demo.form",
          values: { title: "hello" },
        }),
        expect.any(Object)
      );

      const submit = await executeControl(h.control, {
        surface: "demo",
        op: "demo.form.submit",
        args: { form: "demo.form", values: { title: "hello" } },
      });
      expect(submit.ok).toBe(true);
      expect(uiBridge.invoke).toHaveBeenCalledWith(
        "ui.form.submit",
        expect.objectContaining({ plugin: "demo", form: "demo.form" }),
        expect.any(Object)
      );

      const action = await executeControl(h.control, {
        surface: "demo",
        op: "demo.action.demo-action",
        args: {},
      });
      expect(action.result.commandId).toBe("demo.echo");
      expect(dispatcher.dispatch).toHaveBeenCalledTimes(3);
    } finally {
      h.dispose();
    }
  });

  it("keeps policy, human approval and audit intact for inferred invocations", async () => {
    const dispatcher = {
      dispatch: vi.fn(async (id: string) => ({ commandId: id, result: {} })),
    };
    const h = harness({ commandDispatcher: dispatcher });
    const host = stubHostServices({
      "harness-approval-broker": approvalBroker({
        "approval-echo": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.command.demo-echo",
            args: { args: "x" },
          })
        ),
        "approval-invoke": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.command.invoke",
            args: { command: "demo.other" },
          })
        ),
      }),
    });
    try {
      h.contributions.register(
        {
          kind: "control",
          id: "demo",
          pluginId: "demo",
          data: { surface: "demo", commands: { "demo.echo": {} } },
        },
        { pluginId: "demo" }
      );
      h.contributions.register(
        {
          kind: "command",
          id: "demo.echo",
          title: "Echo",
          description: "Echo command",
          pluginId: "demo",
          data: { name: "echo" },
        },
        { pluginId: "demo" }
      );

      // Default policy denies the unclassified mutation tier.
      const policyDenied = await captureRejection(() =>
        executeControl(h.control, {
          surface: "demo",
          op: "demo.command.demo-echo",
          args: { args: "x" },
        })
      );
      expect(policyDenied.controlCode).toBe("POLICY_DENIED");

      // Even when policy allows the tier, the surface's default approval stays mandatory.
      h.control.replacePolicy(allowAllPolicy());
      const approvalRequired = await captureRejection(() =>
        executeControl(h.control, {
          surface: "demo",
          op: "demo.command.demo-echo",
          args: { args: "x" },
        })
      );
      expect(approvalRequired.controlCode).toBe("APPROVAL_REQUIRED");
      expect(dispatcher.dispatch).not.toHaveBeenCalled();

      const stillRequired = await captureRejection(() =>
        executeControl(
          h.control,
          {
            surface: "demo",
            op: "demo.command.demo-echo",
            args: { args: "x" },
          },
          { approvalSatisfied: true }
        )
      );
      expect(stillRequired.controlCode).toBe("APPROVAL_REQUIRED");
      expect(dispatcher.dispatch).not.toHaveBeenCalled();

      const approved = await executeControl(h.control, {
        surface: "demo",
        op: "demo.command.demo-echo",
        args: { args: "x" },
        approvalId: "approval-echo",
      });
      expect(approved.ok).toBe(true);
      expect(dispatcher.dispatch).toHaveBeenCalledTimes(1);

      const records = h.control.audit.all();
      expect(
        records.some(
          (record: any) =>
            record.surface === "demo" &&
            String(record.op).includes("demo.command.demo-echo") &&
            record.decision === "deny"
        )
      ).toBe(true);
      expect(
        records.some(
          (record: any) =>
            record.surface === "demo" &&
            String(record.op).includes("demo.command.demo-echo") &&
            record.decision === "allow"
        )
      ).toBe(true);

      // A non-allowlisted command is refused even when policy allows everything.
      await h.contributions.register(
        {
          kind: "command",
          id: "demo.other",
          title: "Other",
          description: "Other command",
          pluginId: "demo",
          data: { name: "other" },
        },
        { pluginId: "demo" }
      );
      const notAllowed = await captureRejection(() =>
        executeControl(h.control, {
          surface: "demo",
          op: "demo.command.invoke",
          args: { command: "demo.other" },
          approvalId: "approval-invoke",
        })
      );
      expect(notAllowed.controlCode).toBe("CAPABILITY_NOT_ALLOWED");

      // Fail closed for a surface the metadata explicitly closes.
      h.contributions.register(
        {
          kind: "control",
          id: "closed",
          pluginId: "closed",
          data: { surface: "closed", disabled: true },
        },
        { pluginId: "closed" }
      );
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "closed.panel",
          title: "Closed panel",
          description: "Should stay hidden",
          slot: "sidebar",
        },
        { pluginId: "closed" }
      );
      expect(h.control.hasSurface("closed")).toBe(false);
    } finally {
      host.restore();
      h.dispose();
    }
  });

  it("uses the default policy from createDefaultPolicy for unclassified reads", async () => {
    const h = harness();
    try {
      h.control.replacePolicy(createDefaultPolicy());
      h.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.panel",
          title: "Demo panel",
          description: "Panel",
          slot: "sidebar",
        },
        { pluginId: "demo" }
      );
      const result = await executeControl(h.control, {
        surface: "demo",
        op: "demo.catalogue",
        args: {},
      });
      expect(result.ok).toBe(true);
    } finally {
      h.dispose();
    }
  });
});
