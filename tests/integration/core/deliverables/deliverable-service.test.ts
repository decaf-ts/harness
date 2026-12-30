import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DeliverableService } from "../../../../src/backend/core/deliverables/DeliverableService";
import { PresentTool } from "../../../../src/backend/core/tools/builtin/present.tool";
import type { ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const SESSION_ID = "session-deliverable-integration";

function ownerContext(owner: string): any {
  return { headers: { "x-harness-owner": owner } };
}

function toolOutput(output: ToolOutput | string): ToolOutput {
  expect(typeof output).not.toBe("string");
  return output as ToolOutput;
}

describe("deliverables surface integration (present tool -> service list -> reconcile)", () => {
  let workspaceRoot: string;
  let service: DeliverableService;
  let dispose: () => void;
  let clock: number;

  const present = (
    owner: string,
    path: string,
    title?: string
  ) =>
    service.present(
      { path, ...(title !== undefined ? { title } : {}) },
      { sessionId: SESSION_ID, workspaceRoot, owner },
      ownerContext(owner)
    );

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(
      join(tmpdir(), "harness-deliverable-integration-")
    );
    clock = 1_000;
    service = new DeliverableService();
    dispose = await service.initialize(
      {},
      {
        adapter: "ram",
        alias: `deliverable-test-${randomUUID()}`,
        workspaceRoot,
        now: () => clock,
      }
    );
  });

  afterEach(async () => {
    dispose?.();
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("lists a file after the agent presents it through the present tool", async () => {
    await writeFile(join(workspaceRoot, "agent-output.txt"), "written by agent");

    const tool = new PresentTool(service);
    const output = toolOutput(
      await tool.execute(
        { path: "agent-output.txt", title: "Agent output" },
        {
          sessionId: SESSION_ID,
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      )
    );
    const presented = output.meta?.deliverable;
    expect(presented).toBeDefined();

    const listed = await service.list();
    expect(listed.map((entry) => entry.id)).toContain(presented.id);
    const listedById = Object.fromEntries(
      listed.map((entry) => [entry.id, entry])
    );
    expect(listedById[presented.id].reference).toBe(
      `deliverable://${presented.id}`
    );
    expect(listedById[presented.id].status).toBe("present");
  });

  it("scopes list to the owner and orders newest-first", async () => {
    await writeFile(join(workspaceRoot, "alice-first.txt"), "one");
    await writeFile(join(workspaceRoot, "alice-second.txt"), "two");
    await writeFile(join(workspaceRoot, "bob-only.txt"), "three");

    clock = 1_000;
    const first = await present("alice", "alice-first.txt");
    clock = 2_000;
    const second = await present("alice", "alice-second.txt");
    clock = 3_000;
    const bobs = await present("bob", "bob-only.txt");

    const aliceList = await service.list(ownerContext("alice"));
    expect(aliceList.map((entry) => entry.id)).toEqual([second.id, first.id]);

    const bobList = await service.list(ownerContext("bob"));
    expect(bobList.map((entry) => entry.id)).toEqual([bobs.id]);
  });

  it("reflects reconcile transitions (changed then missing) in the listed status", async () => {
    const firstPath = join(workspaceRoot, "will-change.txt");
    const secondPath = join(workspaceRoot, "will-delete.txt");
    await writeFile(firstPath, "original content");
    await writeFile(secondPath, "temporary content");

    clock = 1_000;
    const first = await present("alice", "will-change.txt");
    clock = 2_000;
    const second = await present("alice", "will-delete.txt");

    await expect(service.reconcile()).resolves.toHaveLength(0);

    await writeFile(firstPath, "edited content that differs");
    const changed = await service.reconcile();
    expect(changed).toHaveLength(1);
    expect(changed[0].change).toBe("changed");
    expect(changed[0].id).toBe(first.id);

    let list = await service.list(ownerContext("alice"));
    let byId = Object.fromEntries(list.map((entry) => [entry.id, entry]));
    expect(byId[first.id].status).toBe("changed");
    expect(byId[second.id].status).toBe("present");

    await unlink(secondPath);
    const deleted = await service.reconcile();
    expect(deleted).toHaveLength(1);
    expect(deleted[0].change).toBe("deleted");
    expect(deleted[0].id).toBe(second.id);

    list = await service.list(ownerContext("alice"));
    byId = Object.fromEntries(list.map((entry) => [entry.id, entry]));
    expect(byId[first.id].status).toBe("changed");
    expect(byId[second.id].status).toBe("missing");
    expect(await service.get(second.id, ownerContext("alice"))).toEqual(
      expect.objectContaining({ id: second.id, status: "missing" })
    );
  });
});
