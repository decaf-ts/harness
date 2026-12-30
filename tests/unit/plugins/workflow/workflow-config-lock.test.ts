import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdtemp,
  readFile,
  rm,
  stat,
  utimes,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Adapter, ModelService, Repository } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { withWorkflowConfigLock } from "../../../../plugins/workflow/src/backend/services/WorkflowConfigLock";
import { WorkflowError } from "../../../../plugins/workflow/src/shared/errors";
import { WorkflowPreferencesService } from "../../../../plugins/workflow/src/backend/services/WorkflowPreferencesService";
import { WorkflowPreferences } from "../../../../plugins/workflow/src/shared/models/WorkflowPreferences";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

function defaultConfigLockPath(): string {
  const digest = createHash("sha256")
    .update(resolve(process.cwd()))
    .digest("hex")
    .slice(0, 16);
  return join(tmpdir(), `harness-workflow-config-${digest}.lock`);
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function resetWorkflowPreferencesService(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown }>;
  };
  for (const key of ["harness-workflow-preferences", "WorkflowPreferencesService"]) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
  const repositories = (Repository as unknown as {
    _cache: Record<string, unknown>;
  })._cache;
  for (const key of Object.keys(repositories)) {
    if (
      key === "harness_workflow_preferences" ||
      key.startsWith("harness_workflow_preferences_")
    ) {
      delete repositories[key];
    }
  }
}

describe("withWorkflowConfigLock", () => {
  let dir: string;
  let lockPath: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "harness-workflow-lock-"));
    lockPath = join(dir, "explicit.lock");
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("creates the lock file during the critical section and removes it after", async () => {
    let present = false;
    let holder = "";
    const result = await withWorkflowConfigLock(
      async () => {
        present = await exists(lockPath);
        holder = await readFile(lockPath, "utf8");
        return 41;
      },
      { lockPath }
    );

    expect(result).toBe(41);
    expect(present).toBe(true);
    expect(holder).toContain('"pid":');
    expect(JSON.parse(holder).token).toEqual(expect.any(String));
    expect(await exists(lockPath)).toBe(false);
  });

  it("does not remove a lock file re-created by another holder before release (token guard)", async () => {
    const foreignToken = randomUUID();
    const result = await withWorkflowConfigLock(
      async () => {
        // Simulate another holder reclaiming the lease and writing its own
        // token into the same path while our critical section is running.
        await writeFile(
          lockPath,
          JSON.stringify({
            pid: process.pid,
            at: Date.now(),
            token: foreignToken,
          }),
          "utf8"
        );
        return "done";
      },
      { lockPath }
    );

    expect(result).toBe("done");
    expect(await exists(lockPath)).toBe(true);
    expect(JSON.parse(await readFile(lockPath, "utf8")).token).toBe(
      foreignToken
    );
    await rm(lockPath, { force: true });
  });

  it("serializes two concurrent operations on the same lock", async () => {
    const events: string[] = [];
    let active = 0;
    let maxActive = 0;
    const run = (label: string) =>
      withWorkflowConfigLock(
        async () => {
          active += 1;
          maxActive = Math.max(maxActive, active);
          events.push(`${label}:start`);
          await new Promise((done) => setTimeout(done, 25));
          events.push(`${label}:end`);
          active -= 1;
          return label;
        },
        { lockPath }
      );

    const results = await Promise.all([run("first"), run("second")]);
    expect(maxActive).toBe(1);
    expect(results.sort()).toEqual(["first", "second"]);
    expect(events).toHaveLength(4);
    expect(events[0]).toBe("first:start");
    expect(events[1]).toBe("first:end");
    expect(events[2]).toBe("second:start");
    expect(events[3]).toBe("second:end");
    expect(await exists(lockPath)).toBe(false);
  });

  it("recovers a stale lock older than staleMs", async () => {
    await writeFile(lockPath, JSON.stringify({ pid: 1, at: 0 }), "utf8");
    const old = new Date(Date.now() - 10_000);
    await utimes(lockPath, old, old);

    const result = await withWorkflowConfigLock(
      async () => {
        const holder = await readFile(lockPath, "utf8");
        return holder;
      },
      { lockPath, staleMs: 1_000, timeoutMs: 2_000, pollMs: 5 }
    );

    expect(result).toContain('"pid"');
    expect(await exists(lockPath)).toBe(false);
  });

  it("throws a 503 WorkflowConfigLockTimeout when a live lock is never released", async () => {
    await writeFile(
      lockPath,
      JSON.stringify({ pid: process.pid, at: Date.now() }),
      "utf8"
    );

    const error = await withWorkflowConfigLock(async () => "never", {
      lockPath,
      timeoutMs: 80,
      staleMs: 60_000,
      pollMs: 5,
    }).catch((failure: unknown) => failure);

    expect(error).toBeInstanceOf(WorkflowError);
    expect((error as { code?: number }).code).toBe(503);
    expect(String((error as Error).message)).toContain(
      "WorkflowConfigLockTimeout"
    );
    expect(String((error as Error).message)).toContain("Timed out");
    await rm(lockPath, { force: true });
  });
});

describe("WorkflowPreferencesService concurrent updates", () => {
  let alias: string;

  beforeEach(async () => {
    await rm(defaultConfigLockPath(), { force: true });
    alias = `workflow-preferences-${randomUUID()}`;
    const adapter = new RamAdapter({ user: "harness" }, alias);
    await adapter.initialize();
    Adapter.setCurrent(alias);
    resetWorkflowPreferencesService();
  });

  afterEach(async () => {
    Adapter.unregister(alias);
    resetWorkflowPreferencesService();
    await rm(defaultConfigLockPath(), { force: true });
  });

  it("keeps both fields from two concurrent updates without losing a patch", async () => {
    const preferences = new WorkflowPreferencesService();

    const [poteto, restriction] = await Promise.all([
      preferences.update({ potetoDefault: true }),
      preferences.update({ restrictSubagentModels: true, budget: "5k" }),
    ]);

    expect([poteto.potetoDefault, restriction.potetoDefault]).toEqual([
      true,
      true,
    ]);
    expect(
      [poteto.restrictSubagentModels, restriction.restrictSubagentModels].sort()
    ).toEqual([false, true]);

    const final = await preferences.get();
    expect(final.potetoDefault).toBe(true);
    expect(final.restrictSubagentModels).toBe(true);
    expect(final.budget).toBe("5k");
    expect(Number.isFinite(final.updatedAt)).toBe(true);

    const persistence = ModelService.forModel(WorkflowPreferences);
    const rows = await persistence.select().execute();
    expect(rows).toHaveLength(1);
  });
});
