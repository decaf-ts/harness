import { afterEach, describe, expect, it, vi } from "vitest";

interface FakeRow {
  ppid: number;
  pgid: number;
  start: string;
  environ: string;
}

const table = vi.hoisted(() => ({ rows: new Map<number, FakeRow>() }));

function statLine(row: FakeRow): string {
  const fields = Array(20).fill("0");
  fields[0] = "S";
  fields[1] = String(row.ppid);
  fields[2] = String(row.pgid);
  fields[19] = row.start;
  return `1000 (node) ${fields.join(" ")}`;
}

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readdirSync: ((path: unknown, ...args: unknown[]) =>
      path === "/proc"
        ? [...table.rows.keys()].map(String)
        : (actual.readdirSync as (...rest: unknown[]) => unknown)(path, ...args)) as typeof actual.readdirSync,
    readFileSync: ((path: unknown, ...args: unknown[]) => {
      if (typeof path === "string" && path.startsWith("/proc/")) {
        const pid = Number(path.split("/")[2]);
        const row = table.rows.get(pid);
        if (!row) throw Object.assign(new Error("ENOENT"), { code: "ENOENT" });
        return path.endsWith("/stat") ? statLine(row) : row.environ;
      }
      return (actual.readFileSync as (...rest: unknown[]) => unknown)(path, ...args);
    }) as typeof actual.readFileSync,
  };
});

import { COMMAND_MARK, ProcessTree } from "../../../../src/backend/core/tools/processTree";

const MARK = "table-mark";
const OWN = process.pid;
const TARGET = 4_242_424;

function fakeTree(pid = TARGET): ProcessTree {
  return new ProcessTree(
    { pid, exitCode: 0, signalCode: null },
    { [COMMAND_MARK]: MARK }
  );
}

describe.skipIf(process.platform !== "linux")("ProcessTree with a process table", () => {
  let kill: ReturnType<typeof vi.spyOn> | undefined;
  const trees: ProcessTree[] = [];

  afterEach(() => {
    kill?.mockRestore();
    kill = undefined;
    for (const tree of trees.splice(0)) tree.release();
    table.rows.clear();
  });

  const track = (tree: ProcessTree): ProcessTree => {
    trees.push(tree);
    return tree;
  };

  it("keeps a pid it saw before, after its parent ends and it loses the mark", () => {
    table.rows.set(OWN, { ppid: 1, pgid: OWN, start: "10", environ: "" });
    table.rows.set(TARGET, { ppid: 5000, pgid: 5000, start: "100", environ: "" });
    table.rows.set(5000, {
      ppid: 1,
      pgid: 5000,
      start: "50",
      environ: `${COMMAND_MARK}=${MARK}`,
    });
    const tree = track(fakeTree(TARGET));
    // The first look sees the child through its marked parent.
    expect(tree.look()).toBe(2);
    // The parent ends and the child loses its mark; only the pid seen before links it.
    table.rows.delete(5000);
    table.rows.set(TARGET, { ppid: 1, pgid: 5000, start: "100", environ: "" });
    kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    expect(tree.signal("SIGTERM")).toBe(1);
    expect(kill).toHaveBeenCalledWith(-5000, "SIGTERM");
  });

  it("does not signal a number used again when its start time changed", () => {
    table.rows.set(OWN, { ppid: 1, pgid: OWN, start: "10", environ: "" });
    table.rows.set(TARGET, {
      ppid: 1,
      pgid: TARGET,
      start: "100",
      environ: `${COMMAND_MARK}=${MARK}`,
    });
    const tree = track(fakeTree());
    expect(tree.look()).toBe(1);
    // The pid now names another process: its start time is not the one seen.
    table.rows.set(TARGET, { ppid: 1, pgid: TARGET, start: "200", environ: "" });
    kill = vi.spyOn(process, "kill").mockImplementation(() => true);
    expect(tree.signal("SIGTERM")).toBe(0);
    expect(kill).not.toHaveBeenCalled();
    // With the start time it was seen at, the same row is ours again.
    table.rows.set(TARGET, {
      ppid: 1,
      pgid: TARGET,
      start: "100",
      environ: `${COMMAND_MARK}=${MARK}`,
    });
    expect(tree.signal("SIGTERM")).toBe(1);
    expect(kill).toHaveBeenCalledWith(-TARGET, "SIGTERM");
  });
});
