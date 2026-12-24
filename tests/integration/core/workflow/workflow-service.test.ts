import "reflect-metadata";
import {
  WorkflowNotFoundError,
  WorkflowRunError,
  WorkflowRunNotFoundError,
  WorkflowValidationError,
  WorkflowVersionNotFoundError,
} from "../../../../src/backend/core/workflow/errors";
import { hashDocument } from "../../../../src/backend/core/workflow/WorkflowService";
import {
  bootStudioWorkflowUnit,
  cannedWorkflowDocument,
  mixedWorkflowDocument,
  stubCost,
  stubLlm,
  type StudioWorkflowUnit,
} from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("WorkflowService contract over a RAM adapter", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-service");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  async function create(name = "Mixed workflow", projectId?: string) {
    return unit.workflows.create({
      name,
      description: "five-node mixed",
      projectId,
      document: mixedWorkflowDocument(),
    });
  }

  it("creates, lists, gets, updates, and deletes a workflow", async () => {
    const created = await create("Alpha", "project-a");
    expect(created.id).toBeTruthy();
    expect(created.revision).toBe(0);
    expect(created.valid).toBe(true);
    expect(created.badge).toBe("mixed");
    expect(created.mix).toMatchObject({
      badge: "mixed",
      llm: 1,
      control: 2,
      total: 5,
    });

    const second = await create("Beta", "project-b");
    const all = await unit.workflows.list();
    expect(all.map((workflow) => workflow.id)).toEqual([created.id, second.id]);
    expect(await unit.workflows.list({ projectId: "project-b" })).toHaveLength(1);

    const fetched = await unit.workflows.get(created.id);
    expect(fetched.name).toBe("Alpha");

    const updated = await unit.workflows.update(created.id, {
      name: "Alpha revised",
      description: "new description",
      document: cannedWorkflowDocument(),
    });
    expect(updated.name).toBe("Alpha revised");
    expect(updated.description).toBe("new description");
    expect(updated.document.nodes).toHaveLength(4);
    expect(updated.badge).toBe("mixed");
    expect(updated.revision).toBe(0);

    await unit.workflows.remove(created.id);
    await expect(unit.workflows.get(created.id)).rejects.toBeInstanceOf(
      WorkflowNotFoundError
    );
    expect((await unit.workflows.list()).map((entry) => entry.id)).toEqual([
      second.id,
    ]);
  });

  it("validates a document and rejects a missing id lookup", async () => {
    const result = unit.workflows.validate(mixedWorkflowDocument());
    expect(result.valid).toBe(true);
    expect(result.badge).toBe("mixed");
    expect(result.order).toEqual([
      "trigger",
      "llm",
      "human",
      "command",
      "notify",
    ]);

    const invalid = unit.workflows.validate({
      nodes: [{ id: "l", kind: "llm", prompt: "hi" }],
      edges: [],
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(["trigger.missing", "node.unreachable"])
    );

    await expect(
      unit.workflows.get("does-not-exist")
    ).rejects.toBeInstanceOf(WorkflowNotFoundError);
  });

  it("publishes an immutable version snapshot with a stable content hash", async () => {
    const created = await create();
    const expectedHash = hashDocument(mixedWorkflowDocument());
    expect(expectedHash).toMatch(/^[a-f0-9]{64}$/);

    const v1 = await unit.workflows.publish(created.id);
    expect(v1.revision).toBe(1);
    expect(v1.workflowId).toBe(created.id);
    expect(v1.contentHash).toBe(expectedHash);
    expect(v1.document).toEqual(mixedWorkflowDocument());
    expect(v1.badge).toBe("mixed");

    const afterPublish = await unit.workflows.get(created.id);
    expect(afterPublish.revision).toBe(1);
    expect(afterPublish.publishedRevision).toBe(1);
    expect(afterPublish.contentHash).toBe(expectedHash);
    expect(afterPublish.publishedAt).toBeGreaterThan(0);

    // Editing the working document must not mutate the published snapshot.
    await unit.workflows.update(created.id, {
      document: cannedWorkflowDocument(),
    });
    const storedV1 = await unit.workflows.getVersion(created.id, 1);
    expect(storedV1.document).toEqual(mixedWorkflowDocument());

    // Republishing changed content yields a different hash at the next revision.
    const v2 = await unit.workflows.publish(created.id);
    expect(v2.revision).toBe(2);
    expect(v2.contentHash).toBe(hashDocument(cannedWorkflowDocument()));
    expect(v2.contentHash).not.toBe(expectedHash);

    // Republishing the same content yields the same hash at the next revision.
    const v3 = await unit.workflows.publish(created.id);
    expect(v3.revision).toBe(3);
    expect(v3.contentHash).toBe(v2.contentHash);
    expect((await unit.workflows.getVersion(created.id, 3)).contentHash).toBe(
      v2.contentHash
    );

    const versions = await unit.workflows.versionsOf(created.id);
    expect(versions.map((version) => version.revision)).toEqual([3, 2, 1]);
    expect((await unit.workflows.get(created.id)).revision).toBe(3);

    await expect(
      unit.workflows.getVersion(created.id, 9)
    ).rejects.toBeInstanceOf(WorkflowVersionNotFoundError);
  });

  it("refuses to publish or run an invalid document", async () => {
    const created = await unit.workflows.create({
      name: "Invalid",
      document: { nodes: [], edges: [] },
    });
    expect(created.valid).toBe(false);

    await expect(
      unit.workflows.publish(created.id)
    ).rejects.toBeInstanceOf(WorkflowValidationError);
    await expect(
      unit.workflows.run(created.id)
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });

  it("runs to the human gate, persists the run, then resumes to success", async () => {
    const created = await create();
    await unit.workflows.publish(created.id);

    const paused = await unit.workflows.run(created.id, { input: "hello" }, {
      llm: stubLlm("summary"),
      cost: stubCost(),
    } as any);

    expect(paused.status).toBe("awaiting_human");
    expect(paused.workflowRevision).toBe(1);
    expect(paused.pendingNodeId).toBe("human");
    expect(paused.pendingOptions).toEqual(["approve", "reject"]);
    expect(paused.results.find((r) => r.nodeId === "human")?.status).toBe(
      "awaiting_human"
    );
    expect(paused.results.find((r) => r.nodeId === "command")).toBeUndefined();

    const stored = await unit.workflows.getRun(paused.id);
    expect(stored.status).toBe("awaiting_human");
    expect(stored.pendingNodeId).toBe("human");

    const resumed = await unit.workflows.resume(paused.id, {
      decision: "approve",
    });
    expect(resumed.status).toBe("succeeded");
    expect(resumed.pendingNodeId).toBeUndefined();
    expect(resumed.finishedAt).toBeGreaterThan(0);
    expect(resumed.results.map((r) => r.status)).toEqual(
      expect.arrayContaining(["succeeded"])
    );

    const runs = await unit.workflows.listRuns(created.id);
    expect(runs.map((run) => run.id)).toEqual([paused.id]);
    expect((await unit.workflows.getRun(paused.id)).status).toBe("succeeded");
  });

  it("resumes with reject to blocked and refuses a second resume", async () => {
    const created = await create();
    const paused = await unit.workflows.run(created.id, {}, {
      llm: stubLlm(),
      cost: stubCost(),
    } as any);

    const blocked = await unit.workflows.resume(paused.id, {
      decision: "reject",
    });
    expect(blocked.status).toBe("blocked");
    expect(blocked.error).toContain("was not approved");

    await expect(
      unit.workflows.resume(paused.id, { decision: "approve" })
    ).rejects.toBeInstanceOf(WorkflowRunError);
    await expect(
      unit.workflows.getRun("missing-run")
    ).rejects.toBeInstanceOf(WorkflowRunNotFoundError);
  });

  it("sorts runs newest-first and scopes them to their workflow", async () => {
    const first = await create("First");
    const second = await create("Second");
    const llm = stubLlm();

    const run1 = await unit.workflows.run(first.id, { input: "one" }, {
      llm,
      cost: stubCost(),
    } as any);
    await new Promise((resolve) => setTimeout(resolve, 5));
    const run2 = await unit.workflows.run(first.id, { input: "two" }, {
      llm,
      cost: stubCost(),
    } as any);
    const other = await unit.workflows.run(second.id, {}, {
      llm,
      cost: stubCost(),
    } as any);

    const runs = await unit.workflows.listRuns(first.id);
    expect(runs.map((run) => run.id)).toEqual([run2.id, run1.id]);
    expect(runs.map((run) => run.id)).not.toContain(other.id);
  });
});
