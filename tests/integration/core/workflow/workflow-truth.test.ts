import "reflect-metadata";
import { spawn } from "node:child_process";
import { ModelService } from "@decaf-ts/core";
import { ConflictError } from "@decaf-ts/db-decorators";
import {
  WorkflowRunError,
  WorkflowVersionNotFoundError,
} from "../../../../src/backend/core/workflow/errors";
import { WorkflowRun } from "../../../../src/backend/core/workflow/models";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { newLockOwner } from "../../../../src/backend/core/persistence/lockOwner";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { bootStudioWorkflowUnit, type StudioWorkflowUnit } from "./support";
import { bootWorkflowUnit } from "./fs-support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function notifyDocument(message: string): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      { id: "notify", kind: "notify", message },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

function messageOf(document: WorkflowDocument): string | undefined {
  return document.nodes.find((node) => node.id === "notify")?.message;
}

/** The pid of a process that already ended. */
function endedPid(): Promise<number> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["-e", ""], { stdio: "ignore" });
    child.once("error", reject);
    child.once("close", () => {
      if (child.pid === undefined) reject(new Error("child has no pid"));
      else resolve(child.pid);
    });
  });
}

describe("a run that is true", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-truth");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("a run says and runs the version it names", async () => {
    const created = await unit.workflows.create({
      name: "Truth",
      document: notifyDocument("v1 {{input}}"),
    });
    await unit.workflows.publish(created.id);

    const same = await unit.workflows.run(created.id, { input: "same" });
    expect(same.draft).toBeUndefined();
    expect(same.workflowRevision).toBe(1);
    expect(same.output).toBe("v1 same");

    await unit.workflows.update(created.id, {
      document: notifyDocument("draft {{input}}"),
    });

    const ofVersion = await unit.workflows.run(created.id, {
      input: "x",
      revision: 1,
    });
    expect(ofVersion.workflowRevision).toBe(1);
    expect(ofVersion.draft).toBeUndefined();
    expect(ofVersion.output).toBe("v1 x");

    const ofPublished = await unit.workflows.run(created.id, {
      input: "y",
      revision: "published",
    });
    expect(ofPublished.workflowRevision).toBe(1);
    expect(ofPublished.draft).toBeUndefined();
    expect(ofPublished.output).toBe("v1 y");

    const ofDraft = await unit.workflows.run(created.id, { input: "z" });
    expect(ofDraft.draft).toBe(true);
    expect(ofDraft.workflowRevision).toBe(1);
    expect(ofDraft.output).toBe("draft z");

    const unpublished = await unit.workflows.create({
      name: "Unpublished",
      document: notifyDocument("hi {{input}}"),
    });
    const draftOnly = await unit.workflows.run(unpublished.id, { input: "a" });
    expect(draftOnly.draft).toBe(true);
    expect(draftOnly.workflowRevision).toBe(0);
    const none = unit.workflows.run(unpublished.id, { revision: "published" });
    await expect(none).rejects.toBeInstanceOf(WorkflowRunError);
    await expect(none).rejects.toThrow(/Publish the workflow first/);
    await expect(
      unit.workflows.run(created.id, { revision: 99 })
    ).rejects.toBeInstanceOf(WorkflowVersionNotFoundError);
  });

  it("a version comes back as the draft", async () => {
    const created = await unit.workflows.create({
      name: "Restore",
      document: notifyDocument("one {{input}}"),
    });
    await unit.workflows.publish(created.id);
    await unit.workflows.update(created.id, {
      document: notifyDocument("two {{input}}"),
    });
    const second = await unit.workflows.publish(created.id);
    const before = await unit.workflows.get(created.id);
    await new Promise((resolve) => setTimeout(resolve, 5));

    const restored = await unit.workflows.restore(created.id, 1);
    expect(messageOf(restored.document)).toBe("one {{input}}");
    expect(restored.updatedAt).toBeGreaterThan(before.updatedAt);
    expect(restored.revision).toBe(before.revision);
    expect(restored.publishedRevision).toBe(second.revision);
    expect(restored.contentHash).toBe(before.contentHash);
    expect(restored.publishedAt).toBe(before.publishedAt);

    const ran = await unit.workflows.run(created.id, { input: "now" });
    expect(ran.draft).toBe(true);
    expect(ran.output).toBe("one now");

    await expect(unit.workflows.restore(created.id, 99)).rejects.toBeInstanceOf(
      WorkflowVersionNotFoundError
    );
  });

  it("a run says what started it", async () => {
    const created = await unit.workflows.create({
      name: "Cause",
      document: notifyDocument("{{input}}"),
    });

    const byPerson = await unit.workflows.run(created.id, { input: "a" });
    expect(byPerson.cause).toEqual({ kind: "person" });

    const byTask = await unit.workflows.run(
      created.id,
      { input: "b" },
      { cause: { kind: "task", text: "Fix the build" } }
    );
    expect(byTask.cause).toEqual({ kind: "task", text: "Fix the build" });
    expect((await unit.workflows.getRun(byTask.id)).cause).toEqual({
      kind: "task",
      text: "Fix the build",
    });

    const long = await unit.workflows.run(
      created.id,
      {},
      { cause: { kind: "ticket", eventId: "evt-7", text: "x".repeat(400) } }
    );
    expect(long.cause).toEqual({
      kind: "ticket",
      eventId: "evt-7",
      text: "x".repeat(300),
    });
  });

  it("a run id that exists starts nothing", async () => {
    const created = await unit.workflows.create({
      name: "Ids",
      document: notifyDocument("{{input}}"),
    });
    const first = await unit.workflows.run(
      created.id,
      { input: "one" },
      { runId: "fixed-run" }
    );
    expect(first.id).toBe("fixed-run");

    const again = unit.workflows.run(
      created.id,
      { input: "two" },
      { runId: "fixed-run" }
    );
    await expect(again).rejects.toBeInstanceOf(ConflictError);

    const runs = await unit.workflows.listRuns(created.id);
    expect(runs.map((run) => run.id)).toEqual(["fixed-run"]);
    expect(runs[0].input).toBe("one");
  });

  it("a run cut by a stop ends once, and only its own", async () => {
    const root = await tempDir("harness-workflow-truth-");
    const unit = await bootWorkflowUnit({ adapter: "fs", root });
    try {
      const created = await unit.workflows.create({
        name: "Stopped",
        document: notifyDocument("{{input}}"),
      });
      const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
      const here = await newLockOwner();
      const dead = await endedPid();
      const now = Date.now();
      const seed = (id: string, owner?: typeof here) =>
        runs.create(
          new WorkflowRun({
            id,
            workflowId: created.id,
            workflowRevision: 0,
            status: "running",
            input: "",
            document: notifyDocument("{{input}}"),
            state: { variables: {}, results: {}, takenEdges: [] },
            ...(owner ? { owner } : {}),
            totalCost: 0,
            totalTokens: 0,
            currency: "USD",
            startedAt: now,
            updatedAt: now,
          })
        );
      await seed("run-dead", { ...here, pid: dead });
      await seed("run-alive", here);
      await seed("run-none");

      const seen: Array<{ id: string; status: string; error?: string }> = [];
      const stop = unit.workflows.onRunState((view) => {
        seen.push({ id: view.id, status: view.status, error: view.error });
      });
      const ended = await unit.workflows.recover();
      const again = await unit.workflows.recover();
      stop();

      expect(ended).toBe(1);
      expect(again).toBe(0);
      const failed = await unit.workflows.getRun("run-dead");
      expect(failed.status).toBe("failed");
      expect(failed.error).toBe("The server stopped while it ran");
      expect(failed.finishedAt).toBeGreaterThan(0);
      expect((await unit.workflows.getRun("run-alive")).status).toBe("running");
      expect((await unit.workflows.getRun("run-none")).status).toBe("running");
      expect(seen).toEqual([
        {
          id: "run-dead",
          status: "failed",
          error: "The server stopped while it ran",
        },
      ]);
      const events = await unit.workflows.listRunEvents("run-dead");
      expect(events.filter((event) => event.type === "workflow/run-end")).toHaveLength(1);
    } finally {
      await unit.dispose();
      await removeDir(root);
    }
  });
});
