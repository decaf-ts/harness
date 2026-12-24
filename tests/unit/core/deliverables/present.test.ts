import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DeliverableService } from "../../../../src/backend/core/deliverables/DeliverableService";
import { DeliverableMissingReferenceError } from "../../../../src/backend/core/deliverables/errors";
import { PresentTool } from "../../../../src/backend/core/tools/builtin/present.tool";
import type { ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { captureRejection } from "../helpers";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const SESSION_ID = "session-present-unit";

function ownerContext(owner: string): any {
  return { headers: { "x-harness-owner": owner } };
}

function toolOutput(output: ToolOutput | string): ToolOutput {
  expect(typeof output).not.toBe("string");
  return output as ToolOutput;
}

describe("present deliverable (unit, ram adapter + real temp files)", () => {
  let workspaceRoot: string;
  let service: DeliverableService;
  let dispose: () => void;

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-deliverable-present-"));
    service = new DeliverableService();
    dispose = await service.initialize(
      {},
      {
        adapter: "ram",
        alias: `deliverable-test-${randomUUID()}`,
        workspaceRoot,
      }
    );
  });

  afterEach(async () => {
    dispose?.();
    await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("records a deliverable and returns a durable reference retrievable via get/list", async () => {
    await writeFile(join(workspaceRoot, "report.txt"), "quarterly numbers");
    await writeFile(join(workspaceRoot, "summary.txt"), "summary");

    const view = await service.present(
      {
        path: "report.txt",
        title: "Q3 report",
        mimeType: "text/plain",
        description: "Revenue breakdown",
      },
      { sessionId: SESSION_ID, workspaceRoot, owner: "alice" },
      ownerContext("alice")
    );

    expect(view.id).toMatch(/^deliverable-/);
    expect(view.reference).toBe(`deliverable://${view.id}`);
    expect(view.status).toBe("present");
    expect(view.path).toBe("report.txt");
    expect(view.title).toBe("Q3 report");
    expect(view.mimeType).toBe("text/plain");

    const second = await service.present(
      { path: "summary.txt" },
      { sessionId: SESSION_ID, workspaceRoot, owner: "alice" },
      ownerContext("alice")
    );
    expect(second.id).not.toBe(view.id);
    expect(second.reference).toBe(`deliverable://${second.id}`);

    const fetched = await service.get(view.id, ownerContext("alice"));
    expect(fetched).toEqual(view);

    const listed = await service.list(ownerContext("alice"));
    expect(listed.map((deliverable) => deliverable.id)).toEqual(
      expect.arrayContaining([view.id, second.id])
    );
    expect(listed).toHaveLength(2);
  });

  it("records the deliverable through the present tool and returns it as metadata", async () => {
    await writeFile(join(workspaceRoot, "tool-output.md"), "# Result");

    const tool = new PresentTool(service);
    const output = toolOutput(
      await tool.execute(
        { path: "tool-output.md", title: "Tool file" },
        {
          sessionId: SESSION_ID,
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      )
    );

    const deliverable = output.meta?.deliverable;
    expect(deliverable).toBeDefined();
    expect(deliverable.id).toMatch(/^deliverable-/);
    expect(deliverable.reference).toBe(`deliverable://${deliverable.id}`);
    expect(deliverable.status).toBe("present");
    expect(deliverable.path).toBe("tool-output.md");

    const content = JSON.parse(output.content);
    expect(content.id).toBe(deliverable.id);

    const listed = await service.list();
    expect(listed.map((entry) => entry.id)).toContain(deliverable.id);
  });

  it("raises the structured missing-reference error when the path does not exist", async () => {
    const input = { path: "does-not-exist.txt" };
    const error = await captureRejection(
      service.present(
        input,
        { sessionId: SESSION_ID, workspaceRoot, owner: "alice" },
        ownerContext("alice")
      )
    );

    expect(error).toBeInstanceOf(DeliverableMissingReferenceError);
    expect((error as DeliverableMissingReferenceError).reason).toBe(
      "DELIVERABLE_MISSING_REFERENCE"
    );
    expect((error as DeliverableMissingReferenceError).code).toBe(404);
    expect((error as DeliverableMissingReferenceError).path).toBe(
      "does-not-exist.txt"
    );

    const tool = new PresentTool(service);
    const toolError = await captureRejection(
      tool.execute(
        { path: "still-missing.txt" },
        {
          sessionId: SESSION_ID,
          workspaceRoot,
          workingDirectory: workspaceRoot,
        }
      )
    );
    expect(toolError).toBeInstanceOf(DeliverableMissingReferenceError);
    expect((toolError as DeliverableMissingReferenceError).reason).toBe(
      "DELIVERABLE_MISSING_REFERENCE"
    );
    expect((toolError as DeliverableMissingReferenceError).code).toBe(404);
  });

  it("raises the same missing-reference error from requirePresent after the file is deleted", async () => {
    const absolutePath = join(workspaceRoot, "ephemeral.txt");
    await writeFile(absolutePath, "here for now");

    const view = await service.present(
      { path: "ephemeral.txt" },
      { sessionId: SESSION_ID, workspaceRoot, owner: "alice" },
      ownerContext("alice")
    );

    const stillPresent = await service.requirePresent(
      view.id,
      ownerContext("alice")
    );
    expect(stillPresent.id).toBe(view.id);

    await unlink(absolutePath);

    const error = await captureRejection(
      service.requirePresent(view.id, ownerContext("alice"))
    );
    expect(error).toBeInstanceOf(DeliverableMissingReferenceError);
    expect((error as DeliverableMissingReferenceError).reason).toBe(
      "DELIVERABLE_MISSING_REFERENCE"
    );
    expect((error as DeliverableMissingReferenceError).code).toBe(404);
    expect((error as DeliverableMissingReferenceError).path).toBe(
      "ephemeral.txt"
    );
  });
});
