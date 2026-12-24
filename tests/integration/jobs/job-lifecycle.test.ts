import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import {
  JOB_COMPLETION_EVENT,
  JOB_OUTPUT_EVENT,
  toJobSseFrame,
  type JobSseFrame,
} from "../../../src/backend/core/events/job-events";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { JobCreateTool } from "../../../src/backend/core/tools/builtin/job.tool";
import { HarnessJobService } from "../../../src/backend/core/tools/builtin/job.service";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import {
  JobRegistry,
  createCommandSpec,
} from "@decaf-ts/integrations";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const OUTPUT_SCRIPT =
  "console.log('first'); setTimeout(() => console.log('second'), 150)";

interface HarnessJobServiceSeam {
  loader: () => Promise<{
    JobRegistry: typeof JobRegistry;
    createCommandSpec: typeof createCommandSpec;
  }>;
  modulePromise: unknown;
}

/**
 * Builds the real HarnessJobService against the working-tree integrations
 * source. The active decaf injectable registry ignores constructor arguments
 * for singleton services, so the loader is installed on the service seam
 * instead of through `new HarnessJobService(loader)`.
 */
function createJobService(): HarnessJobService {
  const service = new HarnessJobService();
  const seam = service as unknown as HarnessJobServiceSeam;
  seam.loader = () => Promise.resolve({ JobRegistry, createCommandSpec });
  seam.modulePromise = undefined;
  return service;
}

function sessionDirectory(workspaceRoot: string, sessionId: string): string {
  const safe = String(sessionId).replace(/[^a-zA-Z0-9._-]/g, "_");
  return join(workspaceRoot, ".harness", "sessions", safe);
}

async function waitForFrame(
  frames: readonly JobSseFrame[],
  predicate: (frame: JobSseFrame) => boolean,
  timeoutMs = 5000
): Promise<JobSseFrame> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = frames.find(predicate);
    if (found !== undefined) return found;
    if (Date.now() > deadline) {
      throw new Error(
        `timed out after ${timeoutMs}ms waiting for an SSE frame; received ${frames.length} frame(s)`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("integration: background jobs outlive the tool call and stream over SSE", () => {
  let workspaceRoot: string;
  let sessions: SessionLogService;
  let registry: ToolRegistry;
  let service: HarnessJobService;

  beforeEach(async () => {
    workspaceRoot = await mkdtemp(join(tmpdir(), "harness-jobs-"));
    new EventBus();
    sessions = new SessionLogService();
    await sessions.initialize({
      adapter: "ram",
      alias: `harness-jobs-${randomUUID()}`,
    });
    registry = new ToolRegistry();
    registry.configure({
      guardMode: "auto",
      workspaceRoot,
      approvalHandler: undefined,
      maxConcurrent: 1,
    });
    service = createJobService();
  });

  afterEach(async () => {
    await service.dispose();
    if (workspaceRoot) {
      await rm(workspaceRoot, { recursive: true, force: true });
    }
  });

  interface StartedJob {
    result: Awaited<ReturnType<ToolRegistry["execute"]>>[number];
    jobId: string;
    frames: JobSseFrame[];
    cleanup: () => void;
  }

  async function runJobCreate(
    options: { prepareSessionDirectory?: boolean } = {}
  ): Promise<StartedJob> {
    const session = await sessions.createSession({ title: "jobs" });
    const sessionId = session.sessionId;
    if (options.prepareSessionDirectory === true) {
      await mkdir(sessionDirectory(workspaceRoot, sessionId), {
        recursive: true,
      });
    }

    const frames: JobSseFrame[] = [];
    const unsubscribe = await service.subscribe({ owners: "all" }, (event) => {
      const frame = toJobSseFrame(event);
      if (frame.owner !== undefined && frame.owner !== sessionId) return;
      frames.push(frame);
    });

    const tool = new JobCreateTool(service, {
      workspaceRoot,
      allowedCommands: [process.execPath],
    });
    const dispose = registry.register(tool);

    const [result] = await registry.execute(sessionId, [
      {
        id: "call-job-create",
        name: "job_create",
        args: {
          argv: [process.execPath, "-e", OUTPUT_SCRIPT],
          label: "exit-test",
        },
      },
    ]);
    const jobId = String(result.meta?.jobId ?? "");
    return {
      result,
      jobId,
      frames,
      cleanup: () => {
        unsubscribe();
        dispose();
      },
    };
  }

  async function expectOutputAndCompletion(run: StartedJob): Promise<void> {
    expect(run.result.isError ?? false).toBe(false);
    expect(run.jobId.length).toBeGreaterThan(0);
    expect(run.result.meta?.status).toBe("running");

    const completion = await waitForFrame(
      run.frames,
      (frame) =>
        frame.type === JOB_COMPLETION_EVENT &&
        String(frame.data.jobId) === run.jobId
    );
    const streamed = run.frames
      .filter(
        (frame) =>
          frame.type === JOB_OUTPUT_EVENT &&
          String(frame.data.jobId) === run.jobId
      )
      .map((frame) => String(frame.data.text ?? ""))
      .join("");

    if (completion.data.status !== "completed") {
      throw new Error(
        `background job settled as ${String(completion.data.status)} (${String(
          completion.data.detail
        )}) instead of completed`
      );
    }
    expect(streamed).toContain("first");
    expect(streamed).toContain("second");
  }

  it("returns a running job id and streams the later output and completion", async () => {
    const run = await runJobCreate();
    try {
      await expectOutputAndCompletion(run);
    } finally {
      run.cleanup();
    }
  });

  it("runs and streams when the session working directory already exists", async () => {
    const run = await runJobCreate({ prepareSessionDirectory: true });
    try {
      await expectOutputAndCompletion(run);
    } finally {
      run.cleanup();
    }
  });
});
