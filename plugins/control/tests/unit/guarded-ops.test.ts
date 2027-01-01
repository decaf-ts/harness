import "reflect-metadata";
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  allowAllPolicy,
  approvalBinding,
  approvedSnapshot,
  captureRejection,
  createControl,
  executeControl,
  stubHostServices,
} from "./support.js";

function workflowsStub() {
  return {
    list: vi.fn(async () => []),
    get: vi.fn(),
    update: vi.fn(),
    create: vi.fn(),
    validate: vi.fn(),
    publish: vi.fn(async (id: string) => ({ id, version: 1 })),
    run: vi.fn(),
    resume: vi.fn(),
    cancelRun: vi.fn(),
  };
}

function creatorStub() {
  return {
    list: vi.fn(async () => []),
    get: vi.fn(),
    create: vi.fn(),
    plan: vi.fn(),
    build: vi.fn(),
  };
}

function approvedBroker(
  op: string,
  args: Record<string, unknown>,
  surface = "workflow",
  options: {
    id?: string;
    principal?: string;
    channel?: string;
    target?: string | null;
  } = {}
) {
  const id = options.id ?? "approved-1";
  return {
    get: vi.fn((requested: string) =>
      requested === id
        ? approvedSnapshot(
            approvalBinding({
              surface,
              op,
              args,
              target: options.target ?? null,
              channel: options.channel ?? "tool",
              principal: options.principal ?? "tester",
            })
          )
        : undefined
    ),
  };
}

describe("workflow and creator guarded operations", () => {
  it("default-denies workflow.publish and creator.approve/apply/rollback before any host call", async () => {
    const workflows = workflowsStub();
    const creator = creatorStub();
    const host = stubHostServices({
      "harness-workflows": workflows,
      "harness-creator-pipeline": creator,
    });
    const harness = createControl();
    try {
      const publish = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
        })
      );
      expect(publish.controlCode).toBe("POLICY_DENIED");

      for (const op of [
        "creator.approve",
        "creator.apply",
        "creator.rollback",
      ]) {
        const error = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "creator",
            op,
            args: { id: "cr-1" },
          })
        );
        expect(error.controlCode).toBe("POLICY_DENIED");
      }
      expect(workflows.publish).not.toHaveBeenCalled();
      for (const spy of Object.values(creator)) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      harness.dispose();
      host.restore();
    }
  });

  it("explicitly allowed workflow.publish still requires host approval and never invents one", async () => {
    const workflows = workflowsStub();
    let host = stubHostServices({
      "harness-workflows": workflows,
      "harness-approval-broker": {
        get: vi.fn((id: string) =>
          id === "pending-1"
            ? { status: "pending", request: { args: {} } }
            : undefined
        ),
      },
    });
    const harness = createControl();
    try {
      harness.control.replacePolicy(allowAllPolicy());

      const required = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
        })
      );
      expect(required.controlCode).toBe("APPROVAL_REQUIRED");
      expect(required.details).toMatchObject({
        approvalRequired: true,
        approvalSurface: "host",
        surface: "workflow",
        op: "workflow.publish",
        risk: "guarded",
        tier: "workflow",
        channel: "tool",
        tool: "control_execute",
      });
      expect(workflows.publish).not.toHaveBeenCalled();

      const pending = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
          approvalId: "pending-1",
        })
      );
      expect(pending.controlCode).toBe("APPROVAL_REQUIRED");
      expect(pending.details).toMatchObject({
        approvalSurface: "host",
        approvalId: "pending-1",
      });
      expect(workflows.publish).not.toHaveBeenCalled();

      const missing = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
          approvalId: "missing-1",
        })
      );
      expect(missing.controlCode).toBe("APPROVAL_DENIED");
      expect(workflows.publish).not.toHaveBeenCalled();

      host.restore();
      host = stubHostServices({
        "harness-workflows": workflows,
        "harness-approval-broker": approvedBroker("workflow.publish", {
          id: "wf-1",
        }),
      });

      const published = await executeControl(harness.control, {
        surface: "workflow",
        op: "workflow.publish",
        args: { id: "wf-1" },
        approvalId: "approved-1",
      });
      expect(published.ok).toBe(true);
      expect(published.result).toEqual({ id: "wf-1", version: 1 });
      expect(workflows.publish).toHaveBeenCalledTimes(1);
      expect(workflows.publish).toHaveBeenCalledWith("wf-1", expect.anything());

      host.restore();
      host = stubHostServices({
        "harness-workflows": workflows,
        "harness-approval-broker": approvedBroker(
          "workflow.publish",
          { id: "wf-1" },
          "workflow",
          { id: "approved-mismatch" }
        ),
      });
      const mismatch = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-2" },
          approvalId: "approved-mismatch",
        })
      );
      expect(mismatch.controlCode).toBe("APPROVAL_DENIED");
      expect(workflows.publish).toHaveBeenCalledTimes(1);

      // Host service unavailable is surfaced, never faked as success.
      host.restore();
      host = stubHostServices({
        "harness-workflows": undefined,
        "harness-approval-broker": approvedBroker(
          "workflow.publish",
          { id: "wf-1" },
          "workflow",
          { id: "approved-unavailable" }
        ),
      });
      const unavailable = await captureRejection(() =>
        executeControl(harness.control, {
          surface: "workflow",
          op: "workflow.publish",
          args: { id: "wf-1" },
          approvalId: "approved-unavailable",
        })
      );
      expect(unavailable.controlCode).toBe("CAPABILITY_UNAVAILABLE");
    } finally {
      host.restore();
      harness.dispose();
    }
  });

  it("explicitly allowed creator.approve/apply/rollback require approval then refuse as human-only", async () => {
    const creator = creatorStub();
    let host = stubHostServices({
      "harness-creator-pipeline": creator,
      "harness-approval-broker": { get: vi.fn(() => undefined) },
    });
    const harness = createControl();
    try {
      harness.control.replacePolicy(allowAllPolicy());

      for (const op of [
        "creator.approve",
        "creator.apply",
        "creator.rollback",
      ]) {
        const required = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "creator",
            op,
            args: { id: "cr-1" },
          })
        );
        expect(required.controlCode).toBe("APPROVAL_REQUIRED");
        expect(required.details?.approvalSurface).toBe("host");
      }
      for (const spy of Object.values(creator)) {
        expect(spy).not.toHaveBeenCalled();
      }

      for (const op of [
        "creator.approve",
        "creator.apply",
        "creator.rollback",
      ]) {
        host.restore();
        host = stubHostServices({
          "harness-creator-pipeline": creator,
          "harness-approval-broker": approvedBroker(
            op,
            { id: "cr-1" },
            "creator",
            { id: `approved-${op}` }
          ),
        });
        const refusal = await captureRejection(() =>
          executeControl(harness.control, {
            surface: "creator",
            op,
            args: { id: "cr-1" },
            approvalId: `approved-${op}`,
          })
        );
        expect(refusal.controlCode).toBe("CAPABILITY_NOT_ALLOWED");
        expect(refusal.details).toMatchObject({
          surface: "creator",
          op,
          humanOnly: true,
          approvalSurface: "host-creator-console",
        });
      }
      for (const spy of Object.values(creator)) {
        expect(spy).not.toHaveBeenCalled();
      }
    } finally {
      host.restore();
      harness.dispose();
    }
  });

  it("has no OpenSky import or dependency and works with OpenSky absent", async () => {
    const pluginRoot = resolve(__dirname, "../..");
    const manifest = JSON.parse(
      readFileSync(join(pluginRoot, "package.json"), "utf8")
    ) as Record<string, any>;
    const dependencyGroups = [
      "dependencies",
      "devDependencies",
      "peerDependencies",
      "optionalDependencies",
    ];
    for (const group of dependencyGroups) {
      const entries = manifest[group] ?? {};
      for (const name of Object.keys(entries)) {
        expect(name.toLowerCase()).not.toContain("opensky");
        expect(name.toLowerCase()).not.toContain("private-sky");
      }
    }
    expect(
      Object.keys(manifest.decaf?.plugin?.dependsOn ?? {}).join(" ").toLowerCase()
    ).not.toContain("opensky");

    const files: string[] = [];
    const visit = (directory: string): void => {
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const path = join(directory, entry.name);
        if (entry.isDirectory()) visit(path);
        else if (entry.name.endsWith(".ts")) files.push(path);
      }
    };
    visit(join(pluginRoot, "src"));
    const openSkyImport =
      /(?:from\s+|import\s*\(\s*|require\s*\(\s*)["'][^"']*(?:opensky|open-sky|private-sky|privatesky)[^"']*["']/i;
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(openSkyImport.test(source)).toBe(false);
      expect(source).not.toMatch(/@decaf-ts\/harness-opensky/i);
    }

    const cost = {
      groups: vi.fn(async () => []),
      saved: vi.fn(async () => []),
    };
    const host = stubHostServices({
      "harness-cost": cost,
      "harness-projects": { list: vi.fn(async () => []) },
    });
    const harness = createControl({ environment: {} });
    try {
      const health = await executeControl(harness.control, {
        surface: "system",
        op: "system.health",
        args: {},
      });
      expect(health.ok).toBe(true);
      expect(health.result.ok).toBe(true);
      const costs = await executeControl(harness.control, {
        surface: "usage",
        op: "usage.cost.summary",
        args: {},
      });
      expect(costs.ok).toBe(true);
      expect(costs.result.total).toBe(0);
    } finally {
      harness.dispose();
      host.restore();
    }
  });
});
