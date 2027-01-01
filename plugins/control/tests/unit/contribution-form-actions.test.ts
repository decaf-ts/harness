import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { ControlUiBridgeService } from "../../../core/src/backend/services/ControlUiBridgeService.js";
import { ContributionRegistry } from "../../../../src/backend/plugins/contributions/ContributionRegistry.js";
import { registerContributionProvider } from "../../src/backend/providers/contributions/index.js";
import { ControlService } from "../../src/backend/services/ControlService.js";
import {
  allowAllPolicy,
  approvalBinding,
  approvalBroker,
  approvedSnapshot,
  captureRejection,
  executeControl,
  queryControl,
  stubHostServices,
} from "./support.js";

function formActionHarness() {
  const control = new ControlService();
  control.configure({ environment: {}, config: {}, context: undefined });
  control.replacePolicy(allowAllPolicy());
  const contributions = new ContributionRegistry();
  const bridge = new ControlUiBridgeService();
  const requests: Array<Record<string, any>> = [];
  const detach = bridge.attach("ui-1", (request) => {
    requests.push(request as unknown as Record<string, any>);
    let result: unknown;
    if (request.op === "ui.form.fill") {
      result = {
        form: request.args.form,
        filled: ["title"],
        valid: true,
      };
    } else if (request.op === "ui.form.submit") {
      result = {
        form: request.args.form,
        submitted: true,
        valid: true,
        result: { saved: true },
      };
    } else if (request.op === "ui.action.trigger") {
      result = {
        action: request.args.action,
        triggered: true,
        result: { clicked: true },
      };
    }
    queueMicrotask(() => {
      bridge.resolveResult({
        clientId: "ui-1",
        id: request.id,
        ok: true,
        result,
      });
    });
  });
  const disposeContribution = registerContributionProvider(control, {
    contributions,
    uiBridge: bridge,
  });
  return {
    control,
    contributions,
    bridge,
    requests,
    detach,
    dispose(): void {
      detach();
      disposeContribution();
      control.deactivate();
    },
  };
}

describe("contribution-backed forms and actions through the host UI bridge", () => {
  it("round-trips forms.list, action.trigger, form.fill and form.submit through an attached UI", async () => {
    const harness = formActionHarness();
    const host = stubHostServices({
      "harness-approval-broker": approvalBroker({
        "approval-fill": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.form.fill",
            args: { form: "demo.form", values: { title: "hello" } },
          })
        ),
        "approval-submit": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.form.submit",
            args: { form: "demo.form", values: { title: "hello" } },
          })
        ),
        "approval-action": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.action.trigger",
            args: { action: "demo.action", args: { item: 1 } },
          })
        ),
        "approval-detached": approvedSnapshot(
          approvalBinding({
            surface: "demo",
            op: "demo.form.fill",
            args: { form: "demo.form", values: { title: "x" } },
          })
        ),
      }),
    });
    try {
      harness.contributions.register(
        {
          kind: "control",
          id: "demo",
          pluginId: "demo",
          data: {
            surface: "demo",
            actions: { "demo.action": { requiresApproval: true } },
          },
        },
        { pluginId: "demo" }
      );
      harness.contributions.registerPanel(
        {
          kind: "panel",
          id: "demo.form",
          title: "Demo form",
          description: "A contributed form panel",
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
      harness.contributions.register(
        {
          kind: "toolbarAction",
          id: "demo.action",
          title: "Demo action",
          description: "A contributed action",
          pluginId: "demo",
          data: { title: "Demo action" },
        },
        { pluginId: "demo" }
      );

      const described = await harness.control.describe(
        { surface: "demo", detail: "full" },
        { principal: "tester", channel: "tool" }
      );
      const surface = (described.result as Record<string, any>).surfaces.find(
        (entry: any) => entry.id === "demo"
      );
      for (const op of [
        "demo.forms.list",
        "demo.actions.list",
        "demo.action.trigger",
        "demo.form.fill",
        "demo.form.submit",
      ]) {
        expect(surface.ops[op], op).toBeDefined();
      }
      expect(surface.ops["demo.action.trigger"]).toMatchObject({
        risk: "guarded",
        tier: "admin",
        requiresApproval: true,
      });

      const forms = await queryControl(harness.control, {
        surface: "demo",
        query: "demo.forms.list",
        args: {},
      });
     expect(forms.result[0]).toMatchObject({
        id: "demo.form",
        source: { kind: "panel", id: "demo.form" },
      });
      expect(forms.result[0].fields.map((field: any) => field.name)).toEqual([
        "title",
        "count",
      ]);

      // Guarded form/action ops require approval even under allow-all.
      for (const [op, args] of [
        ["demo.action.trigger", { action: "demo.action", args: { item: 1 } }],
        ["demo.form.fill", { form: "demo.form", values: { title: "x" } }],
        ["demo.form.submit", { form: "demo.form", values: { title: "x" } }],
      ] as const) {
        const error = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "demo",
            op,
            args: args as Record<string, unknown>,
          })
        );
        expect(error.controlCode).toBe("APPROVAL_REQUIRED");
      }
      expect(harness.requests).toEqual([]);

      const fill = await executeControl(harness.control, {
        surface: "demo",
        op: "demo.form.fill",
        args: { form: "demo.form", values: { title: "hello" } },
        approvalId: "approval-fill",
      });
      expect(fill.ok).toBe(true);
      expect(fill.result).toMatchObject({ form: "demo.form", valid: true });
      expect(harness.requests.at(-1)).toMatchObject({
        op: "ui.form.fill",
        args: expect.objectContaining({
          plugin: "demo",
          form: "demo.form",
          values: { title: "hello" },
        }),
      });

      const submit = await executeControl(harness.control, {
        surface: "demo",
        op: "demo.form.submit",
        args: { form: "demo.form", values: { title: "hello" } },
        approvalId: "approval-submit",
      });
      expect(submit.ok).toBe(true);
      expect(submit.result).toMatchObject({
        form: "demo.form",
        submitted: true,
        result: { saved: true },
      });
      expect(harness.requests.at(-1)).toMatchObject({
        op: "ui.form.submit",
        args: expect.objectContaining({
          plugin: "demo",
          form: "demo.form",
        }),
      });

      const action = await executeControl(harness.control, {
        surface: "demo",
        op: "demo.action.trigger",
        args: { action: "demo.action", args: { item: 1 } },
        approvalId: "approval-action",
      });
      expect(action.ok).toBe(true);
      expect(action.result).toMatchObject({
        action: "demo.action",
        triggered: true,
      });
      expect(harness.requests.at(-1)).toMatchObject({
        op: "ui.action.trigger",
        args: expect.objectContaining({
          plugin: "demo",
          action: "demo.action",
        }),
      });
      expect(
        harness.requests.filter((request) => request.op === "ui.form.fill")
      ).toHaveLength(1);
      expect(
        harness.requests.filter((request) => request.op === "ui.form.submit")
      ).toHaveLength(1);
      expect(
        harness.requests.filter((request) => request.op === "ui.action.trigger")
      ).toHaveLength(1);

      // No UI attached fails cleanly with CAPABILITY_UNAVAILABLE.
      harness.detach();
      const detached = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "demo",
          op: "demo.form.fill",
          args: { form: "demo.form", values: { title: "x" } },
          approvalId: "approval-detached",
        })
      );
      expect(detached.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    } finally {
      host.restore();
      harness.dispose();
    }
  });
});
