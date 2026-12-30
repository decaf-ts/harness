import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { isolatePersistenceRoot } from "../../support/persistence-root";

const cleanup: string[] = [];

afterEach(() => {
  while (cleanup.length) rmSync(cleanup.pop() as string, { recursive: true, force: true });
});

describe("Vitest persistence root isolation", () => {
  it("refuses the repository data folder", () => {
    const cwd = mkdtempSync(join(tmpdir(), "harness-root-cwd-"));
    cleanup.push(cwd);
    for (const configured of [join(cwd, ".harness", "data"), "./.harness/data"]) {
      expect(() =>
        isolatePersistenceRoot({ PERSISTENCE__ROOT: configured }, cwd)
      ).toThrow(/Refusing PERSISTENCE__ROOT/);
    }
  });

  it("gives each test file a private temporary folder", () => {
    const runRoot = mkdtempSync(join(tmpdir(), "harness-root-run-"));
    cleanup.push(runRoot);
    const first = {} as NodeJS.ProcessEnv;
    const second = {} as NodeJS.ProcessEnv;

    const firstRoot = isolatePersistenceRoot(first, process.cwd(), runRoot);
    const secondRoot = isolatePersistenceRoot(second, process.cwd(), runRoot);

    expect(first.PERSISTENCE__ROOT).toBe(firstRoot);
    expect(second.PERSISTENCE__ROOT).toBe(secondRoot);
    expect(firstRoot).not.toBe(secondRoot);
    expect(firstRoot.startsWith(runRoot)).toBe(true);
    expect(existsSync(firstRoot)).toBe(true);
    expect(existsSync(secondRoot)).toBe(true);
  });

  it("keeps a temporary root a suite chose, so nested workers share it", () => {
    const root = mkdtempSync(join(tmpdir(), "harness-root-suite-"));
    cleanup.push(root);
    const env = { PERSISTENCE__ROOT: root } as NodeJS.ProcessEnv;

    expect(isolatePersistenceRoot(env, process.cwd())).toBe(root);
    expect(env.PERSISTENCE__ROOT).toBe(root);
  });
});
