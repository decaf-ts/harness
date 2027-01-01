import "reflect-metadata";
import { describe, expect, it, vi } from "vitest";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry.js";
import {
  ControlBatchTool,
  ControlDescribeTool,
  ControlExecuteTool,
  ControlQueryTool,
  ControlSubscribeTool,
  ControlWaitTool,
  createControlTools,
} from "../../src/backend/tools/control.tools.js";
import {
  TestAssertionError,
  allowAllPolicy,
  approvalBinding,
  approvedSnapshot,
  captureRejection,
  createControl,
  createHostSettings,
  stubHostServices,
} from "./support.js";

const TOOL_NAMES = [
  "control_batch",
  "control_describe",
  "control_execute",
  "control_query",
  "control_subscribe",
  "control_wait",
];

function toolByName(name: string): any {
  const tool = createControlTools().find((entry) => entry.name === name);
  if (!tool) throw new TestAssertionError(`missing tool ${name}`);
  return tool;
}

describe("control meta-tools", () => {
  it("registers all six tools through ToolRegistry with approval hooks", () => {
    const registry = new ToolRegistry();
    const disposers = createControlTools().map((tool) =>
      registry.register(tool as never)
    );
    try {
      expect(registry.list().map((entry) => entry.name).sort()).toEqual(
        TOOL_NAMES
      );
      for (const name of TOOL_NAMES) {
        expect(registry.has(name)).toBe(true);
      }
      const execute = registry.get("control_execute");
      const batch = registry.get("control_batch");
      const query = registry.get("control_query");
      expect(typeof execute?.requiresApprovalFor).toBe("function");
      expect(typeof batch?.requiresApprovalFor).toBe("function");
      expect(typeof query?.requiresApprovalFor).toBe("function");
    } finally {
      for (const dispose of disposers) dispose();
      expect(registry.list()).toEqual([]);
    }
  });

  it("requiresApprovalFor maps guarded ops, read ops, queries and batch steps", () => {
    const controlHarness = createControl();
    const host = stubHostServices({
      "harness-control": controlHarness.control,
      ...createHostSettings().values,
    });
    try {
      const execute = toolByName("control_execute");
      const query = toolByName("control_query");
      const batch = toolByName("control_batch");

      // Default policy denies workflow.publish, so no approval prompt is requested.
      expect(
        execute.requiresApprovalFor({
          surface: "workflow",
          op: "workflow.publish",
        })
      ).toBe(false);

      controlHarness.control.replacePolicy(allowAllPolicy());
      expect(
        execute.requiresApprovalFor({
          surface: "workflow",
          op: "workflow.publish",
        })
      ).toBe(true);
      expect(
        execute.requiresApprovalFor({
          surface: "creator",
          op: "creator.approve",
        })
      ).toBe(true);
      expect(
        execute.requiresApprovalFor({
          surface: "usage",
          op: "usage.cost.summary",
        })
      ).toBe(false);
      expect(
        query.requiresApprovalFor({
          surface: "session",
          query: "session.state",
        })
      ).toBe(false);
      expect(
        batch.requiresApprovalFor({
          steps: [
            { surface: "system", query: "system.health" },
            { surface: "workflow", op: "workflow.publish", args: { id: "wf" } },
          ],
        })
      ).toBe(true);
      expect(
        batch.requiresApprovalFor({
          steps: [{ surface: "system", query: "system.health" }],
        })
      ).toBe(false);
    } finally {
      host.restore();
      controlHarness.dispose();
    }
  });

  it("returns APPROVAL_REQUIRED pointing at the host approval surface and never self-resolves", async () => {
    const workflows = {
      list: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      validate: vi.fn(),
      publish: vi.fn(async (id: string) => ({ id, version: 1 })),
      run: vi.fn(),
      resume: vi.fn(),
      cancelRun: vi.fn(),
    };
    const pendingBroker = {
      get: vi.fn((id: string) =>
        id === "approval-pending"
          ? { status: "pending", request: { args: {} } }
          : id === "approval-denied"
            ? { status: "rejected", request: { args: {} } }
            : id === "approval-mismatch"
              ? approvedSnapshot(
                  approvalBinding({
                    surface: "workflow",
                    op: "workflow.publish",
                    args: { id: "other" },
                    target: null,
                    channel: "tool",
                    principal: "agent",
                  })
                )
              : undefined
      ),
    };
    const controlHarness = createControl();
    const host = stubHostServices({
      "harness-control": controlHarness.control,
      "harness-workflows": workflows,
      "harness-approval-broker": pendingBroker,
    });
    try {
      controlHarness.control.replacePolicy(allowAllPolicy());

      const serviceError = await captureRejection(() =>
        controlHarness.control.execute(
          {
            v: "dcp-1",
            kind: "execute",
            surface: "workflow",
            op: "workflow.publish",
            args: { id: "wf-1" },
          },
          { principal: "tester", channel: "tool" }
        )
      );
      expect(serviceError.controlCode).toBe("APPROVAL_REQUIRED");
      expect(serviceError.details).toMatchObject({
        approvalRequired: true,
        approvalSurface: "host",
        surface: "workflow",
        op: "workflow.publish",
        channel: "tool",
        tool: "control_execute",
      });
      expect(workflows.publish).not.toHaveBeenCalled();

      // An agent-supplied envelope flag cannot satisfy approval.
      const forged = await captureRejection(() =>
        controlHarness.control.execute(
          {
            v: "dcp-1",
            kind: "execute",
            surface: "workflow",
            op: "workflow.publish",
            args: { id: "wf-1" },
            approvalSatisfied: true,
          },
          { principal: "agent", channel: "tool" }
        )
      );
      expect(forged.controlCode).toBe("APPROVAL_REQUIRED");
      expect(workflows.publish).not.toHaveBeenCalled();

      const tool = toolByName("control_execute");
      const output = await tool.execute(
        {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
        },
        { sessionId: "session-1" }
      );
      expect(output).toMatchObject({ isError: true });
      expect(output.error).toMatchObject({ code: "APPROVAL_REQUIRED" });
      const content = JSON.parse(output.content) as Record<string, any>;
      expect(content.code).toBe("APPROVAL_REQUIRED");
      expect(content.details?.approvalSurface).toBe("host");
      expect(workflows.publish).not.toHaveBeenCalled();

      for (const [approvalId, code] of [
        ["approval-pending", "APPROVAL_REQUIRED"],
        ["approval-denied", "APPROVAL_DENIED"],
        ["approval-mismatch", "APPROVAL_DENIED"],
        ["approval-missing", "APPROVAL_DENIED"],
      ] as const) {
        const error = await captureRejection(() =>
          controlHarness.control.execute(
            {
              v: "dcp-1",
              kind: "execute",
              surface: "workflow",
              op: "workflow.publish",
              args: { id: "wf-1" },
              approvalId,
            },
            { principal: "agent", channel: "tool" }
          )
        );
        expect(error.controlCode).toBe(code);
        expect(workflows.publish).not.toHaveBeenCalled();
      }

      const approvedBroker = {
        get: vi.fn(() =>
          approvedSnapshot(
            approvalBinding({
              surface: "workflow",
              op: "workflow.publish",
              args: { id: "wf-1" },
              target: null,
              channel: "tool",
              principal: "host",
            })
          )
        ),
      };
      host.restore();
      const approvedHost = stubHostServices({
        "harness-control": controlHarness.control,
        "harness-workflows": workflows,
        "harness-approval-broker": approvedBroker,
      });
      try {
        const approved = await controlHarness.control.execute(
          {
            v: "dcp-1",
            kind: "execute",
            surface: "workflow",
            op: "workflow.publish",
            args: { id: "wf-1" },
            approvalId: "approval-approved",
          },
          { principal: "host", channel: "tool" }
        );
        expect(approved.ok).toBe(true);
        expect(workflows.publish).toHaveBeenCalledWith(
          "wf-1",
          expect.anything()
        );
      } finally {
        approvedHost.restore();
      }
    } finally {
      host.restore();
      controlHarness.dispose();
    }
  });

  it("stops a batch at a guarded step and returns APPROVAL_REQUIRED without running later steps", async () => {
    const workflows = {
      list: vi.fn(),
      get: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
      validate: vi.fn(),
      publish: vi.fn(),
      run: vi.fn(),
      resume: vi.fn(),
      cancelRun: vi.fn(),
    };
    const cost = {
      groups: vi.fn(async () => []),
      saved: vi.fn(async () => []),
    };
    const controlHarness = createControl();
    const host = stubHostServices({
      "harness-control": controlHarness.control,
      "harness-workflows": workflows,
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    try {
      controlHarness.control.replacePolicy(allowAllPolicy());

      const batch = toolByName("control_batch");
      const output = await batch.execute(
        {
          steps: [
            { surface: "system", query: "system.health" },
            {
              surface: "workflow",
              op: "workflow.publish",
              args: { id: "wf-1" },
            },
            { surface: "usage", query: "usage.cost.summary", args: {} },
          ],
        },
        { sessionId: "session-1" }
      );
      expect(output).toMatchObject({ isError: true });
      expect(output.error).toMatchObject({ code: "APPROVAL_REQUIRED" });
      expect(output.meta?.control).toMatchObject({
        ok: false,
        approvalRequired: {
          stepIndex: 1,
          surface: "workflow",
          op: "workflow.publish",
        },
      });
      expect(output.meta?.control?.result).toMatchObject({
        ok: false,
        completed: 1,
        partial: true,
        approvalRequired: {
          stepIndex: 1,
          surface: "workflow",
          op: "workflow.publish",
        },
      });
      expect(workflows.publish).not.toHaveBeenCalled();
      expect(cost.groups).not.toHaveBeenCalled();

      const guardedFirst = await controlHarness.control.batch(
        {
          v: "dcp-1",
          kind: "batch",
          steps: [
            {
              surface: "workflow",
              op: "workflow.publish",
              args: { id: "wf-1" },
            },
          ],
        },
        { principal: "tester", channel: "tool" }
      );
      expect(guardedFirst.ok).toBe(false);
      expect(guardedFirst.approvalRequired).toMatchObject({
        stepIndex: 0,
        op: "workflow.publish",
      });
      expect(guardedFirst.result).toMatchObject({ completed: 0 });
      expect(workflows.publish).not.toHaveBeenCalled();
    } finally {
      host.restore();
      controlHarness.dispose();
    }
  });

  it("runs describe, query, subscribe and wait tools against the control service", async () => {
    const costRows = [
      {
        projectId: "proj_1",
        model: "m1",
        totalCost: 4,
        calls: 1,
        inputTokens: 2,
        outputTokens: 2,
        currency: "USD",
      },
    ];
    const cost = {
      groups: vi.fn(async () => costRows),
      saved: vi.fn(async () => costRows),
    };
    const controlHarness = createControl();
    const host = stubHostServices({
      "harness-control": controlHarness.control,
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    try {
      const describe = toolByName("control_describe");
      const described = await describe.execute(
        { surface: "usage", detail: "compact" },
        { sessionId: "session-1" }
      );
      expect(described.isError).toBeUndefined();
      const manifest = JSON.parse(described.content) as Record<string, any>;
      expect(manifest.surfaces.map((entry: any) => entry.id)).toEqual(["usage"]);

      const query = toolByName("control_query");
      const queried = await query.execute(
        {
          surface: "usage",
          query: "usage.cost.summary",
          args: {},
        },
        { sessionId: "session-1" }
      );
      expect(queried.isError).toBeUndefined();
      expect(JSON.parse(queried.content).total).toBe(4);

      const execute = toolByName("control_execute");
      const denied = await execute.execute(
        {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
        },
        { sessionId: "session-1" }
      );
      expect(denied.isError).toBe(true);
      expect(denied.error).toMatchObject({ code: "POLICY_DENIED" });

      const subscribe = toolByName("control_subscribe");
      const subscribed = await subscribe.execute(
        { surface: "storyboard", event: "step.shown" },
        { sessionId: "session-1" }
      );
      expect(subscribed.isError).toBeUndefined();
      const subscription = JSON.parse(subscribed.content) as Record<string, any>;
      expect(typeof subscription.subscription).toBe("string");
      expect(typeof subscription.cursor).toBe("string");

      controlHarness.control.publishEvent(
        "storyboard",
        "step.shown",
        { run: "run-1", step: "step-1", rev: 2 },
        "run-1"
      );
      const wait = toolByName("control_wait");
      const waited = await wait.execute(
        {
          surface: "storyboard",
          event: "step.shown",
          after: subscription.cursor,
          timeoutMs: 100,
        },
        { sessionId: "session-1" }
      );
      expect(waited.isError).toBeUndefined();
      const waitedPayload = JSON.parse(waited.content) as Record<string, any>;
      expect(waitedPayload.events).toHaveLength(1);
      expect(waitedPayload.events[0]).toMatchObject({
        name: "step.shown",
        surface: "storyboard",
        target: "run-1",
      });
    } finally {
      host.restore();
      controlHarness.dispose();
    }
  });

  it("exposes the expected concrete meta-tool classes", () => {
    const tools = createControlTools();
    expect(tools[0]).toBeInstanceOf(ControlDescribeTool);
    expect(tools[1]).toBeInstanceOf(ControlQueryTool);
    expect(tools[2]).toBeInstanceOf(ControlExecuteTool);
    expect(tools[3]).toBeInstanceOf(ControlBatchTool);
    expect(tools[4]).toBeInstanceOf(ControlSubscribeTool);
    expect(tools[5]).toBeInstanceOf(ControlWaitTool);
  });
});
