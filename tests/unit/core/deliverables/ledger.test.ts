import "reflect-metadata";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  WorkspaceChangeLedger,
  projectWorkspaceChanges,
} from "../../../../src/backend/core/deliverables/ledger";
import type {
  LedgerReference,
  WorkspaceChange,
} from "../../../../src/backend/core/deliverables/types";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

async function tempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "harness-deliverable-ledger-"));
}

function referenceFor(dir: string, id: string, name: string): LedgerReference {
  return {
    id,
    path: name,
    absolutePath: join(dir, name),
  };
}

describe("WorkspaceChangeLedger (unit, real filesystem)", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await tempDir();
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("detects created, then changed after a content edit, then deleted with a monotonic seq", async () => {
    let tick = 0;
    const ledger = new WorkspaceChangeLedger({ now: () => ++tick });
    const reference = referenceFor(dir, "deliverable-1", "artifact.txt");

    await writeFile(reference.absolutePath, "version one");
    ledger.track(reference);

    const created = await ledger.reconcile();
    expect(created).toHaveLength(1);
    expect(created[0].change).toBe("created");
    expect(created[0].seq).toBe(1);
    expect(created[0].before).toEqual({ exists: false });
    expect(created[0].after.exists).toBe(true);
    expect(ledger.snapshotState()[reference.id].status).toBe("present");

    await writeFile(reference.absolutePath, "version two");
    const changed = await ledger.reconcile();
    expect(changed).toHaveLength(1);
    expect(changed[0].change).toBe("changed");
    expect(changed[0].seq).toBe(2);
    expect(ledger.snapshotState()[reference.id].status).toBe("changed");

    await unlink(reference.absolutePath);
    const deleted = await ledger.reconcile();
    expect(deleted).toHaveLength(1);
    expect(deleted[0].change).toBe("deleted");
    expect(deleted[0].seq).toBe(3);
    expect(deleted[0].after).toEqual({ exists: false });
    expect(ledger.snapshotState()[reference.id].status).toBe("missing");

    const all = ledger.changes(0);
    expect(all.map((event) => event.seq)).toEqual([1, 2, 3]);
    expect(all.map((event) => event.change)).toEqual([
      "created",
      "changed",
      "deleted",
    ]);
    expect(ledger.changes(2).map((event) => event.seq)).toEqual([3]);
    expect(ledger.changes(3)).toHaveLength(0);
  });

  it("replays events into a stable projection that deep-equals the pre-replay state", async () => {
    let tick = 0;
    const ledger = new WorkspaceChangeLedger({ now: () => ++tick });
    const reference = referenceFor(dir, "deliverable-2", "report.md");

    await writeFile(reference.absolutePath, "draft");
    ledger.track(reference);
    await ledger.reconcile();

    await writeFile(reference.absolutePath, "final");
    await ledger.reconcile();

    await unlink(reference.absolutePath);
    await ledger.reconcile();

    const events: WorkspaceChange[] = ledger.changes(0);
    expect(events).toHaveLength(3);

    const beforeReplay = ledger.snapshotState();
    expect(beforeReplay[reference.id].status).toBe("missing");

    const replayed = ledger.replay(events);
    expect(replayed).toEqual(beforeReplay);
    expect(replayed[reference.id].status).toBe("missing");
    expect(replayed[reference.id].snapshot).toEqual({ exists: false });

    const fresh = new WorkspaceChangeLedger();
    expect(fresh.replay(events)).toEqual(beforeReplay);
    expect(projectWorkspaceChanges(events)).toEqual(beforeReplay);
  });

  it("folds ordered events into intermediate statuses (present then changed)", () => {
    const reference: LedgerReference = {
      id: "deliverable-3",
      path: "out.bin",
      absolutePath: "/workspace/out.bin",
    };
    const snapshot = (sha256: string) => ({
      exists: true as const,
      size: sha256.length,
      mtimeMs: 1,
      sha256,
    });
    const events: WorkspaceChange[] = [
      {
        seq: 1,
        at: 10,
        ...reference,
        change: "created",
        before: { exists: false },
        after: snapshot("aaa"),
      },
      {
        seq: 2,
        at: 20,
        ...reference,
        change: "changed",
        before: snapshot("aaa"),
        after: snapshot("bbb"),
      },
      {
        seq: 3,
        at: 30,
        ...reference,
        change: "deleted",
        before: snapshot("bbb"),
        after: { exists: false },
      },
    ];

    expect(projectWorkspaceChanges(events.slice(0, 1))[reference.id].status).toBe(
      "present"
    );
    expect(projectWorkspaceChanges(events.slice(0, 2))[reference.id].status).toBe(
      "changed"
    );
    expect(projectWorkspaceChanges(events)[reference.id].status).toBe("missing");
  });
});
