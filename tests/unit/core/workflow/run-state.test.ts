import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  bootStudioWorkflowUnit,
  type StudioWorkflowUnit,
} from "../../../integration/core/workflow/support";
import type { WorkflowRunView } from "../../../../src/backend/core/workflow/types";

function gateDocument() {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const },
      { id: "human", kind: "human" as const, options: ["approve", "reject"] },
      { id: "notify", kind: "notify" as const, message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "human" },
      { from: "human", to: "notify" },
    ],
    entry: "trigger",
  };
}

async function until(check: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!check()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

describe("workflow run state listener", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-run-state");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("the listener hears a gate, the answer to it and the end, with the task", async () => {
    const workflow = await unit.workflows.create({
      name: "Gate",
      document: gateDocument(),
    });
    const seen: Array<{ status: string; taskId?: string }> = [];
    const stop = unit.workflows.onRunState((view, taskId) => {
      seen.push({ status: view.status, taskId });
    });
    const started = await unit.workflows.run(workflow.id, {
      variables: { taskId: "task-1" },
      wait: false,
    });
    await until(() => seen.some((entry) => entry.status === "awaiting_human"));
    const resumed = await unit.workflows.resume(started.id, {
      decision: "approve",
    });
    await until(() => seen.some((entry) => entry.status === "succeeded"));
    stop();

    expect(resumed.status).toBe("succeeded");
    expect(seen.map((entry) => entry.status)).toEqual([
      "awaiting_human",
      "running",
      "succeeded",
    ]);
    expect(seen.every((entry) => entry.taskId === "task-1")).toBe(true);
  });

  it("a listener that throws breaks no run", async () => {
    const workflow = await unit.workflows.create({
      name: "Throwing listener",
      document: gateDocument(),
    });
    const throwing = vi.fn((_view: WorkflowRunView) => {
      throw new Error("listener failed");
    });
    unit.workflows.onRunState(throwing);
    const paused = await unit.workflows.run(workflow.id, {
      variables: { taskId: "task-2" },
    });
    expect(paused.status).toBe("awaiting_human");
    const resumed = await unit.workflows.resume(paused.id, {
      decision: "approve",
    });
    expect(resumed.status).toBe("succeeded");
    expect(throwing).toHaveBeenCalled();
  });
});
