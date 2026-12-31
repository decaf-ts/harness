import "reflect-metadata";
import { spawn, type ChildProcess } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  writeFileSync,
} from "node:fs";
import { randomUUID } from "node:crypto";
import { join, resolve } from "node:path";
import { ModelService } from "@decaf-ts/core";
import { Model } from "@decaf-ts/decorator-validation";
import { ConflictError } from "@decaf-ts/db-decorators";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import { WorkflowRun } from "../../../../src/backend/core/workflow/models";
import * as resumeCas from "../../../../src/backend/core/workflow/resume-cas";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import { removeDir, tempDir } from "../../../unit/core/tools/support";
import { stubCost, stubLlm } from "./support";
import { bootWorkflowUnit } from "./fs-support";
import { describe, expect, it, vi } from "vitest";

const HARNESS_ROOT = resolve(__dirname, "../../../..");
const RESUME_LEASE_MS = 30 * 60 * 1000;

/**
 * trigger -> human(["approve","reject"]) -> llm -> notify.
 * The only LLM/agent block sits *after* the gate, so a cost row observed on
 * resume is unambiguously attributable to the downstream block, never to the
 * claim itself.
 */
function gatedLlmDocument(): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      { id: "human", kind: "human", options: ["approve", "reject"] },
      {
        id: "work",
        kind: "llm",
        prompt: "Do the work for {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "human" },
      { from: "human", to: "work" },
      { from: "work", to: "notify" },
    ],
    entry: "trigger",
  };
}

function lateWriteDocument(): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "work",
        kind: "llm",
        prompt: "Do the work for {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "human", kind: "human", options: ["approve", "reject"] },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "work" },
      { from: "work", to: "human" },
      { from: "human", to: "notify" },
    ],
    entry: "trigger",
  };
}

function cloneRun(run: WorkflowRun, overrides: Record<string, any> = {}): WorkflowRun {
  return new WorkflowRun({ ...(run as any), ...overrides });
}

async function seedRunningRun(
  runs: ModelService<WorkflowRun>,
  claimedAt: number
): Promise<WorkflowRun> {
  const now = Date.now();
  return runs.create(
    new WorkflowRun({
      id: randomUUID(),
      workflowId: `workflow-${randomUUID()}`,
      workflowRevision: 0,
      status: "running",
      input: "go",
      document: gatedLlmDocument(),
      state: { variables: {}, results: {}, takenEdges: [] },
      pendingNodeId: "human",
      pendingOptions: ["approve", "reject"],
      claimedAt,
      totalCost: 0,
      totalTokens: 0,
      currency: "USD",
      startedAt: now,
      updatedAt: now,
    } as any)
  );
}

const sleep = (ms: number) => new Promise((resolveDelay) => setTimeout(resolveDelay, ms));

async function waitFor(
  predicate: () => boolean,
  timeoutMs: number,
  label: string
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`timed out waiting for ${label}`);
    await sleep(20);
  }
}

interface WorkerOutcome {
  code: number | null;
  stdout: string;
  stderr: string;
}

function spawnResumeWorker(params: {
  index: number;
  persistenceRoot: string;
  alias: string;
  runId: string;
  resultFile: string;
  markerFile: string;
  barrierDir: string;
}): { child: ChildProcess; done: Promise<WorkerOutcome> } {
  const workerConfig = resolve(__dirname, "vitest.worker.config.ts");
  const workerTest = resolve(__dirname, "resume-cas-worker.worker.ts");
  const vitestBin = join(HARNESS_ROOT, "node_modules", "vitest", "vitest.mjs");
  const workerEnv: NodeJS.ProcessEnv = {
    ...process.env,
    NODE_OPTIONS: "",
    PERSISTENCE__ROOT: params.persistenceRoot,
    WORKFLOW_ALIAS: params.alias,
    WORKFLOW_RUN_ID: params.runId,
    WORKFLOW_RESULT_FILE: params.resultFile,
    WORKFLOW_LLM_MARKER: params.markerFile,
    WORKFLOW_BARRIER_DIR: params.barrierDir,
    WORKER_LABEL: `w${params.index}`,
  };
  // A nested runner must not inherit the outer runner's worker identity.
  delete workerEnv.VITEST_WORKER_ID;
  delete workerEnv.VITEST_POOL_ID;
  const child = spawn(
    process.execPath,
    [
      vitestBin,
      "run",
      "--config",
      workerConfig,
      workerTest,
    ],
    {
      cwd: HARNESS_ROOT,
      env: workerEnv,
    }
  );
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr?.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const done = new Promise<WorkerOutcome>((resolveDone, rejectDone) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectDone(new Error(`resume worker ${params.index} timed out`));
    }, 220000);
    timer.unref?.();
    child.on("error", (error) => {
      clearTimeout(timer);
      rejectDone(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveDone({ code, stdout, stderr });
    });
  });
  return { child, done };
}

describe("WorkflowService resume atomic CAS (SAA-3344 / F-3)", () => {
  describe("deterministic stale-version CAS", () => {
    it("rejects a stale updateIfVersion at the harness CAS and maps the resume claim to 409", async () => {
      const unit = await bootWorkflowUnit({ adapter: "ram" });
      try {
        const created = await unit.workflows.create({
          name: "Deterministic stale claim",
          document: gatedLlmDocument(),
        });
        const paused = await unit.workflows.run(
          created.id,
          { input: "go" },
          { llm: stubLlm(), cost: stubCost() }
        );
        expect(paused.status).toBe("awaiting_human");
        expect(paused.pendingNodeId).toBe("human");

        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const stale = await runs.read(paused.id);
        const observedVersion = (stale as any).version as number;
        expect(typeof observedVersion).toBe("number");

        // A normal update advances the persisted version while the run is still
        // waiting on the human gate, so the stale snapshot below now lags disk.
        const bumped = await runs.update(cloneRun(stale, { updatedAt: Date.now() }));
        expect((bumped as any).version).toBe(observedVersion + 1);

        // The harness CAS is a real compare-and-swap: the stale expected version
        // is rejected rather than silently overwriting the newer row.
        const directConflict = await resumeCas
          .updateIfVersion(
            runs,
            cloneRun(stale, { version: observedVersion }),
            observedVersion
          )
          .then(
            () => undefined,
            (error) => error
          );
        expect(directConflict).toBeInstanceOf(ConflictError);
        expect((directConflict as ConflictError).code).toBe(409);

        const afterReject = await runs.read(paused.id);
        expect((afterReject as any).version).toBe(observedVersion + 1);
        expect(afterReject.status).toBe("awaiting_human");

        // resume() must map the same stale-version situation to a 409
        // WorkflowRunError, not a 500 or an unhandled ConflictError. Force a
        // committed concurrent bump after resume()'s status/pendingNode re-read
        // but immediately before the harness compare-and-swap, so the helper's
        // own CAS — not the status/pendingNode guard — raises the conflict.
        const realUpdateIfVersion = resumeCas.updateIfVersion;
        let injected = false;
        let casInvocations = 0;
        const casSpy = vi
          .spyOn(resumeCas, "updateIfVersion")
          .mockImplementation(
            async (
              service: ModelService<WorkflowRun>,
              model: WorkflowRun,
              expectedVersion: number,
              ...args: any[]
            ) => {
              casInvocations += 1;
              if (!injected) {
                injected = true;
                const tableName = Model.tableName(WorkflowRun);
                const table = (
                  unit.adapter as any
                ).client.get(tableName) as Map<any, any>;
                table.set((model as any).id, {
                  ...table.get((model as any).id),
                  version: expectedVersion + 1,
                });
              }
              return realUpdateIfVersion(
                service,
                model,
                expectedVersion,
                ...args
              );
            }
          );

        const cost = stubCost();
        let resumeError: any;
        try {
          resumeError = await unit.workflows
            .resume(paused.id, { decision: "approve" }, { llm: stubLlm(), cost })
            .then(
              () => undefined,
              (error) => error
            );
        } finally {
          casSpy.mockRestore();
        }

        expect(injected).toBe(true);
        expect(casInvocations).toBe(1);
        expect(resumeError).toBeInstanceOf(WorkflowRunError);
        expect((resumeError as WorkflowRunError).code).toBe(409);
        // The CAS rejects before execution, so the downstream block never runs.
        expect(cost.record).not.toHaveBeenCalled();
      } finally {
        await unit.dispose();
      }
    });
  });

  describe("late terminal run writes", () => {
    function deferred<T = void>(): {
      promise: Promise<T>;
      resolve: (value: T) => void;
      reject: (error: unknown) => void;
    } {
      let resolve!: (value: T) => void;
      let reject!: (error: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    }

    function controlledLlm() {
      const started = deferred<void>();
      const release = deferred<void>();
      const llm = {
        provider: "deepseek",
        modelName: "deepseek-chat",
        stream: vi.fn(async (_request: unknown, onChunk: any) => {
          started.resolve();
          await release.promise;
          onChunk({ type: "text-delta", text: "done" });
          return {
            message: { id: "m", role: "assistant", content: "done" },
            usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
            finishReason: "stop",
            logprobs: [],
          };
        }),
      };
      return { llm, started: started.promise, release: () => release.resolve() };
    }

    it("drops a stale terminal write of a running run after a newer version won", async () => {
      const unit = await bootWorkflowUnit({ adapter: "ram" });
      try {
        const created = await unit.workflows.create({
          name: "Late write success",
          document: lateWriteDocument(),
        });
        const controlled = controlledLlm();
        const runPromise = unit.workflows.run(
          created.id,
          { input: "go" },
          { llm: controlled.llm, cost: stubCost() }
        );
        await controlled.started;
        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const rows = (await runs.select().execute()) as WorkflowRun[];
        expect(rows).toHaveLength(1);
        const stale = rows[0];
        const observed = resumeCas.normalizeVersion((stale as any).version);
        const winner = new WorkflowRun({
          ...(stale as any),
          status: "running",
          claimedAt: Date.now(),
          version: observed + 1,
          updatedAt: Date.now(),
        });
        await resumeCas.updateIfVersion(runs, winner, observed);

        controlled.release();
        await runPromise;
        const stored = await runs.read(stale.id);
        expect(stored.status).toBe("running");
        expect((stored as any).version).toBe(observed + 1);
      } finally {
        await unit.dispose();
      }
    });

    it("drops a stale failed write after a newer version won", async () => {
      const unit = await bootWorkflowUnit({ adapter: "ram" });
      try {
        const created = await unit.workflows.create({
          name: "Late write failure",
          document: lateWriteDocument(),
        });
        const started = deferred<void>();
        const release = deferred<void>();
        const llm = {
          provider: "deepseek",
          modelName: "deepseek-chat",
          stream: vi.fn(async () => {
            started.resolve();
            await release.promise;
            throw new Error("provider failed");
          }),
        };
        const runPromise = unit.workflows
          .run(created.id, { input: "go" }, { llm, cost: stubCost() })
          .catch((error: unknown) => error);
        await started.promise;
        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const [stale] = (await runs.select().execute()) as WorkflowRun[];
        const observed = resumeCas.normalizeVersion((stale as any).version);
        const winner = new WorkflowRun({
          ...(stale as any),
          status: "running",
          claimedAt: Date.now(),
          version: observed + 1,
          updatedAt: Date.now(),
        });
        await resumeCas.updateIfVersion(runs, winner, observed);
        release.resolve();
        await runPromise;

        const stored = await runs.read(stale.id);
        expect(stored.status).toBe("running");
        expect((stored as any).version).toBe(observed + 1);
      } finally {
        await unit.dispose();
      }
    });

    it("keeps the winner when the filesystem write is delayed 150 ms", async () => {
      const root = await tempDir("harness-workflow-late-fs-");
      const unit = await bootWorkflowUnit({ adapter: "fs", root });
      try {
        const created = await unit.workflows.create({
          name: "Late write delayed",
          document: lateWriteDocument(),
        });
        const controlled = controlledLlm();
        const adapter = unit.adapter as any;
        const originalWrite = adapter.writeRecord.bind(adapter);
        let delayed = false;
        let winnerAttempt: Promise<unknown> | undefined;
        const runPromise = unit.workflows.run(
          created.id,
          { input: "go" },
          { llm: controlled.llm, cost: stubCost() }
        );
        await controlled.started;
        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const stale = await runs.read(
          (await unit.workflows.listRuns(created.id))[0].id
        );
        const observed = resumeCas.normalizeVersion((stale as any).version);
        const winner = new WorkflowRun({
          ...(stale as any),
          status: "running",
          claimedAt: Date.now(),
          version: observed + 1,
          updatedAt: Date.now(),
        });
        adapter.writeRecord = async (
          table: string,
          id: any,
          record: any
        ): Promise<void> => {
          if (!delayed && record.status === "awaiting_human") {
            delayed = true;
            winnerAttempt = resumeCas
              .updateIfVersion(runs, winner, observed)
              .then(() => undefined, (error: unknown) => error);
            await sleep(150);
          }
          return originalWrite(table, id, record);
        };
        controlled.release();
        await runPromise;
        const winnerError = await winnerAttempt;
        expect(winnerError).toBeInstanceOf(ConflictError);
        const recordFile = join(
          root,
          unit.alias,
          "harness_workflow_runs",
          `${encodeURIComponent(stale.id)}.json`
        );
        await waitFor(() => existsSync(recordFile), 5000, "run record on disk");
        await sleep(250);
        const stored = JSON.parse(readFileSync(recordFile, "utf8")).record;
        expect(stored.status).toBe("awaiting_human");
        // The gate stored the running snapshot first (observed + 1), so the
        // stale winner lost there and the terminal write is the next version.
        expect(stored.version).toBe(observed + 2);
      } finally {
        await unit.dispose();
        await removeDir(root);
      }
    });
  });

  describe("resume lease recovery", () => {
    it("reclaims an expired running lease exactly once", async () => {
      const unit = await bootWorkflowUnit({ adapter: "ram" });
      try {
        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const expired = await seedRunningRun(
          runs,
          Date.now() - RESUME_LEASE_MS - 60 * 1000
        );
        const cost = stubCost();

        const resumed = await unit.workflows.resume(
          expired.id,
          { decision: "approve" },
          { llm: stubLlm(), cost }
        );
        expect(resumed.status).toBe("succeeded");
        expect(cost.record).toHaveBeenCalledTimes(1);

        const stored = await unit.workflows.getRun(expired.id);
        expect(stored.status).toBe("succeeded");
        expect(stored.costByBlock.work?.calls).toBe(1);
        expect(stored.totalCost).toBeCloseTo(0.25);
      } finally {
        await unit.dispose();
      }
    });

    it("rejects a running run whose lease is still fresh with 409", async () => {
      const unit = await bootWorkflowUnit({ adapter: "ram" });
      try {
        const runs = ModelService.forModel<WorkflowRun>(WorkflowRun);
        const fresh = await seedRunningRun(runs, Date.now());
        const cost = stubCost();

        const error = await unit.workflows
          .resume(fresh.id, { decision: "approve" }, { llm: stubLlm(), cost })
          .then(
            () => undefined,
            (caught) => caught
          );

        expect(error).toBeInstanceOf(WorkflowRunError);
        expect((error as WorkflowRunError).code).toBe(409);
        expect(cost.record).not.toHaveBeenCalled();
        const stored = await unit.workflows.getRun(fresh.id);
        expect(stored.status).toBe("running");
      } finally {
        await unit.dispose();
      }
    });
  });
});

describe("WorkflowService cross-process resume CAS on the fs adapter (F-3)", () => {
  // Outer guard is longer than the worker kill timer so a slow-but-progressing
  // nested process is never mistaken for a test timeout.
  vi.setConfig({ testTimeout: 300000, hookTimeout: 300000 });

  it("lets exactly one of two real OS processes win and charges once", async () => {
    const workspaces = await tempDir("harness-resume-cas-");
    const persistenceRoot = join(workspaces, "persistence");
    const barrierDir = join(workspaces, "barrier");
    const alias = "harness";
    const markerFile = join(workspaces, "llm-marker.log");
    const resultFiles = [0, 1].map((index) => join(workspaces, `result-${index}.json`));
    mkdirSync(barrierDir, { recursive: true });
    writeFileSync(markerFile, "");

    let runId: string | undefined;
    const handles: Array<{ child: ChildProcess; done: Promise<WorkerOutcome> }> = [];
    try {
      const seed = await bootWorkflowUnit({ adapter: "fs", root: persistenceRoot, alias });
      try {
        const created = await seed.workflows.create({
          name: "Cross-process resume CAS",
          document: gatedLlmDocument(),
        });
        const paused = await seed.workflows.run(
          created.id,
          { input: "go" },
          { llm: stubLlm(), cost: stubCost() }
        );
        expect(paused.status).toBe("awaiting_human");
        expect(paused.pendingNodeId).toBe("human");
        runId = paused.id;
      } finally {
        await seed.dispose();
      }

      for (const index of [0, 1]) {
        handles.push(
          spawnResumeWorker({
            index,
            persistenceRoot,
            alias,
            runId: runId!,
            resultFile: resultFiles[index],
            markerFile,
            barrierDir,
          })
        );
      }

      // Both processes have booted the fs adapter and are about to resume;
      // release them together so they actually contend on the same table lock.
      await waitFor(
        () =>
          existsSync(join(barrierDir, "ready-w0")) &&
          existsSync(join(barrierDir, "ready-w1")),
        120000,
        "both resume workers to boot"
      );
      writeFileSync(join(barrierDir, "go"), "go");

      const exits = await Promise.all(handles.map((handle) => handle.done));

      const outcomes = resultFiles.map((file, index) =>
        existsSync(file)
          ? JSON.parse(readFileSync(file, "utf8"))
          : {
              ok: false,
              missingResult: true,
              stderr: exits[index].stderr,
              stdout: exits[index].stdout,
            }
      );

      const winners = outcomes.filter((outcome) => outcome.ok === true);
      const losers = outcomes.filter((outcome) => outcome.ok === false);
      expect(winners).toHaveLength(1);
      expect(losers).toHaveLength(1);
      expect(winners[0].status).toBe("succeeded");
      expect(losers[0]).toMatchObject({ code: 409 });

      const lines = readFileSync(markerFile, "utf8")
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);
      expect(lines.filter((line) => line === "llm")).toHaveLength(1);
      expect(lines.filter((line) => line === "cost")).toHaveLength(1);

      const runFile = join(
        persistenceRoot,
        alias,
        "harness_workflow_runs",
        `${encodeURIComponent(runId!)}.json`
      );
      const storedEnvelope = JSON.parse(readFileSync(runFile, "utf8"));
      // The fs adapter persists column names, so the raw record exposes
      // `cost_by_block` / `total_cost` rather than the model property names.
      const stored = storedEnvelope.record ?? storedEnvelope;
      expect(stored.status).toBe("succeeded");
      expect(stored.cost_by_block?.work?.calls).toBe(1);
      expect(stored.total_cost).toBeCloseTo(0.25);

      const costRows = readdirSync(
        join(persistenceRoot, alias, "harness_cost_rows")
      ).filter((name) => name.endsWith(".json"));
      expect(costRows).toHaveLength(1);
    } finally {
      for (const handle of handles) {
        if (!handle.child.killed) handle.child.kill("SIGKILL");
      }
      await removeDir(workspaces);
    }
  });
});
