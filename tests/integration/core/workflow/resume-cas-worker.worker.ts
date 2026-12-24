import "reflect-metadata";
import { describe, it, vi } from "vitest";
import { appendFileSync, existsSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import { CostRow } from "../../../../src/backend/core/cost/CostRow";
import { bootWorkflowUnit, type WorkflowUnit } from "./fs-support";

/**
 * One side of the cross-process resume race. Executed by Vitest in its own OS
 * process (the `vitest.worker.config.ts` config), so this worker's module-level
 * `RESUME_LOCKS` map is a different instance from the other worker's. Both boot
 * the filesystem adapter on the same `PERSISTENCE__ROOT`.
 */
// Generous for a CI runner that is simultaneously executing the rest of the
// suite: the parent kills a stuck worker well before this, and the resume call
// itself is bounded by RESUME_DEADLINE_MS so a real hang still records a result.
vi.setConfig({ testTimeout: 200000, hookTimeout: 200000 });

// Bound the shared-lock resume so a genuine cross-process deadlock writes a
// terminal result file instead of letting Vitest's own timeout abort the worker
// with no outcome for the parent to read.
const RESUME_DEADLINE_MS = 150000;

interface WorkerEnv {
  root: string;
  alias: string;
  runId: string;
  resultFile: string;
  markerFile: string;
  barrierDir: string;
  label: string;
}

function readEnv(): WorkerEnv {
  const root = process.env.PERSISTENCE__ROOT;
  const runId = process.env.WORKFLOW_RUN_ID;
  const resultFile = process.env.WORKFLOW_RESULT_FILE;
  const markerFile = process.env.WORKFLOW_LLM_MARKER;
  const barrierDir = process.env.WORKFLOW_BARRIER_DIR;
  const label = process.env.WORKER_LABEL ?? randomUUID();
  if (!root || !runId || !resultFile || !markerFile || !barrierDir) {
    throw new Error(
      "resume-cas worker missing PERSISTENCE__ROOT/WORKFLOW_RUN_ID/WORKFLOW_RESULT_FILE/WORKFLOW_LLM_MARKER/WORKFLOW_BARRIER_DIR"
    );
  }
  return {
    root,
    alias: process.env.WORKFLOW_ALIAS || "harness",
    runId,
    resultFile,
    markerFile,
    barrierDir,
    label,
  };
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForBarrier(env: WorkerEnv): Promise<void> {
  writeFileSync(join(env.barrierDir, `ready-${env.label}`), "ready");
  const goPath = join(env.barrierDir, "go");
  const deadline = Date.now() + 120000;
  while (!existsSync(goPath)) {
    if (Date.now() > deadline) throw new Error("worker barrier timed out");
    await sleep(10);
  }
}

function stubLlm(env: WorkerEnv) {
  return {
    provider: "deepseek",
    modelName: "deepseek-chat",
    async stream(_request: unknown, onChunk: (chunk: any) => void) {
      appendFileSync(env.markerFile, "llm\n");
      onChunk({ type: "text-delta", text: "downstream output" });
      return {
        message: { id: "m", role: "assistant", content: "downstream output" },
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        finishReason: "stop",
        logprobs: [],
      };
    },
  };
}

function stubCost(env: WorkerEnv, pending: Promise<unknown>[]) {
  return {
    record(input: any) {
      appendFileSync(env.markerFile, "cost\n");
      const row = new CostRow({
        id: randomUUID(),
        runId: input?.runId,
        projectId: input?.projectId,
        blockId: input?.blockId,
        provider: input?.provider ?? "deepseek",
        model: input?.model ?? "deepseek-chat",
        inputTokens: input?.usage?.inputTokens ?? 0,
        outputTokens: input?.usage?.outputTokens ?? 0,
        totalTokens: input?.usage?.totalTokens ?? 0,
        inputCost: 0.1,
        outputCost: 0.15,
        totalCost: 0.25,
        currency: "USD",
        priceKnown: true,
        createdAt: Date.now(),
      } as any);
      pending.push(
        ModelService.forModel<CostRow>(CostRow)
          .create(row)
          .then(
            () => undefined,
            () => undefined
          )
      );
      return {
        totalCost: 0.25,
        inputCost: 0.1,
        outputCost: 0.15,
        currency: "USD",
        inputTokens: input?.usage?.inputTokens ?? 0,
        outputTokens: input?.usage?.outputTokens ?? 0,
        priceKnown: true,
      };
    },
  };
}

describe("workflow resume CAS worker", () => {
  it("resumes the shared paused run in its own process", async () => {
    const env = readEnv();
    let unit: WorkflowUnit | undefined;
    let result: Record<string, any> | undefined;
    const pending: Promise<unknown>[] = [];
    try {
      unit = await bootWorkflowUnit({
        adapter: "fs",
        root: env.root,
        alias: env.alias,
      });
      await waitForBarrier(env);
      let deadlineTimer: NodeJS.Timeout | undefined;
      try {
        const resume = unit.workflows.resume(
          env.runId,
          { decision: "approve" },
          { llm: stubLlm(env) as any, cost: stubCost(env, pending) as any }
        );
        const timedOut = new Promise<never>((_, reject) => {
          deadlineTimer = setTimeout(
            () => reject(new Error("resume deadline exceeded")),
            RESUME_DEADLINE_MS
          );
          deadlineTimer.unref?.();
        });
        const resumed = await Promise.race([resume, timedOut]);
        result = { ok: true, status: resumed.status, runId: resumed.id };
      } catch (error: any) {
        result = {
          ok: false,
          name: error?.constructor?.name,
          code: error?.code,
          message: String(error?.message ?? error),
        };
      } finally {
        if (deadlineTimer) clearTimeout(deadlineTimer);
      }
      await Promise.allSettled(pending);
      // Persist the outcome before disposal so the parent never reads a
      // missing result when teardown is slow.
      writeFileSync(env.resultFile, JSON.stringify(result));
    } catch (error: any) {
      writeFileSync(
        env.resultFile,
        JSON.stringify({
          ok: false,
          crash: true,
          name: error?.constructor?.name,
          code: error?.code,
          message: String(error?.message ?? error),
        })
      );
      throw error;
    } finally {
      try {
        if (unit) await unit.dispose();
      } catch {
        // Teardown failure is reported through the result file, not the test.
      }
    }
  });
});
