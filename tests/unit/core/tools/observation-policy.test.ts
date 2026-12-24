import "reflect-metadata";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ObservationPolicy } from "../../../../src/backend/core/tools/ObservationPolicy";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

describe("ObservationPolicy read-before-edit and staleness", () => {
  let workspaceRoot: string;
  let policy: ObservationPolicy;
  const sessionId = "session-observation";

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-observation-"));
    policy = new ObservationPolicy({ workspaceRoot });
  });

  afterEach(async () => {
    if (workspaceRoot) await rm(workspaceRoot, { recursive: true, force: true });
  });

  it("refuses editing an unread existing file, then permits it after observe", async () => {
    await writeFile(join(workspaceRoot, "a.txt"), "one\n", "utf8");

    const unread = await policy.check(sessionId, [
      { path: "a.txt", mode: "observe" },
    ]);
    expect(unread.ok).toBe(false);
    if (unread.ok) return;
    expect(unread.code).toBe("FS_NOT_OBSERVED");
    expect(unread.path).toBe("a.txt");

    const observed = await policy.observe(sessionId, "a.txt");
    expect(observed).toBeDefined();
    expect(observed!.version).toBe(ObservationPolicy.versionOf("one\n"));

    const read = await policy.check(sessionId, [
      { path: "a.txt", mode: "observe" },
    ]);
    expect(read).toEqual({ ok: true });

    const absentCreate = await policy.check(sessionId, [
      { path: "new.txt", mode: "create" },
    ]);
    expect(absentCreate).toEqual({ ok: true });
  });

  it("refuses editing a file changed externally after observe", async () => {
    await writeFile(join(workspaceRoot, "b.txt"), "version one\n", "utf8");
    await policy.observe(sessionId, "b.txt");

    await writeFile(join(workspaceRoot, "b.txt"), "version two\n", "utf8");

    const stale = await policy.check(sessionId, [
      { path: "b.txt", mode: "observe" },
    ]);
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.code).toBe("FS_STALE_VERSION");
    expect(stale.path).toBe("b.txt");

    await policy.observe(sessionId, "b.txt");
    const refreshed = await policy.check(sessionId, [
      { path: "b.txt", mode: "observe" },
    ]);
    expect(refreshed).toEqual({ ok: true });
  });
});
