/**
 * Phase 2.11 (EX-12) execution/isolation parity scenario.
 *
 * One deterministic, scriptable run that exercises, through a single booted
 * {@link ToolRegistry} + session, the five execution-substrate capabilities
 * delivered in Phase 2:
 *
 * 1. sandbox probes — read-only denial, workspace-write allow, `..` escape
 *    denial, and a confined shell call recorded per call;
 * 2. filesystem search — packaged-ripgrep `glob`/`grep`;
 * 3. patch application — observe-then-update, unread refusal, and add-file;
 * 4. a background job — outlives the tool call and streams its completion; and
 * 5. a persistent PTY — open/write/read/screen/list/close lifecycle.
 *
 * The returned {@link ExecutionParityTranscript} contains only values that are
 * stable across runs (booleans, relative paths, counts, exit codes) — never
 * absolute temp paths, timestamps, PIDs, or raw terminal bytes — so two runs
 * can be compared byte-for-byte to prove determinism.
 *
 * The scenario wires the working-tree integrations source through the same
 * lazy seams the implementation documents (see `tests/integration/terminal/
 * support.ts` and `tests/integration/jobs/job-lifecycle.test.ts`), because the
 * installed `@decaf-ts/integrations` copy predates these capabilities.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { TOOL_POST_EXECUTE_EVENT } from "../../../src/backend/core/tools/pipeline";
import { FsWriteTool } from "../../../src/backend/core/tools/builtin/fs.tool";
import { ShellTool } from "../../../src/backend/core/tools/builtin/shell.tool";
import { GlobTool } from "../../../src/backend/core/tools/builtin/glob.tool";
import { GrepTool } from "../../../src/backend/core/tools/builtin/grep.tool";
import {
  PatchTool,
  describePatchTargets,
} from "../../../src/backend/core/tools/builtin/patch.tool";
import { ObservationPolicy } from "../../../src/backend/core/tools/ObservationPolicy";
import { JobCreateTool } from "../../../src/backend/core/tools/builtin/job.tool";
import { HarnessJobService } from "../../../src/backend/core/tools/builtin/job.service";
import {
  JOB_COMPLETION_EVENT,
  JOB_OUTPUT_EVENT,
  toJobSseFrame,
  type JobSseFrame,
} from "../../../src/backend/core/events/job-events";
import { PtyTool } from "../../../src/backend/core/tools/builtin/pty.tool";
import { HarnessPtyService } from "../../../src/backend/core/tools/builtin/pty.service";
import {
  SANDBOX_POLICY_EVENT_TYPE,
  SandboxPolicyService,
  registerSandboxPolicyEventType,
  type SandboxConfinedArgvLike,
  type SandboxExecutionPolicy,
  type SandboxPolicyRecord,
  type SandboxProviderLike,
} from "../../../src/backend/core/tools/SandboxPolicy";
import { RipgrepSearch } from "@decaf-ts/integrations";
import { applyPatchFile, parsePatch } from "@decaf-ts/integrations";
import { JobRegistry, createCommandSpec } from "@decaf-ts/integrations";
import {
  PtySessionService,
  createShellPtyBackend,
} from "@decaf-ts/integrations";

/** Stable id for the scripted scenario; recorded in every transcript. */
export const EXECUTION_PARITY_SCENARIO = "execution-isolation-parity-v1";

const OUTPUT_SCRIPT =
  "console.log('first'); setTimeout(() => console.log('second'), 150)";

interface ConfinementCall {
  argv: string[];
  policy: SandboxExecutionPolicy;
}

/** A deterministic provider: it records the call and never blocks the argv. */
function passThroughProvider(calls: ConfinementCall[]): SandboxProviderLike {
  return {
    async confine(
      argv: readonly string[],
      policy: SandboxExecutionPolicy
    ): Promise<SandboxConfinedArgvLike> {
      calls.push({ argv: [...argv], policy });
      return {
        argv: [...argv],
        enforcement: "full",
        denialSignatures: [],
        runnerFailureRules: [],
      };
    },
  };
}

/**
 * Build the real {@link HarnessJobService} against the working-tree
 * integrations job registry through its documented loader seam.
 */
function createJobService(): HarnessJobService {
  const service = new HarnessJobService();
  const seam = service as unknown as {
    loader: () => Promise<{
      JobRegistry: typeof JobRegistry;
      createCommandSpec: typeof createCommandSpec;
    }>;
    modulePromise: unknown;
  };
  seam.loader = () =>
    Promise.resolve({ JobRegistry, createCommandSpec });
  seam.modulePromise = undefined;
  return service;
}

/**
 * Build the real {@link HarnessPtyService} against the working-tree PTY
 * runtime through its documented loader seam.
 */
function createPtyService(): HarnessPtyService {
  const service = new HarnessPtyService();
  const seam = service as unknown as {
    loader: () => Promise<PtySessionService>;
    runtimePromise: unknown;
  };
  seam.loader = async () => new PtySessionService(createShellPtyBackend());
  seam.runtimePromise = undefined;
  return service;
}

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

function structured(lines: string[]): string {
  return [...lines, ""].join("\n");
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function pollUntil(
  predicate: () => boolean | Promise<boolean>,
  description: string,
  timeoutMs = 8000,
  intervalMs = 25
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    if (await predicate()) return;
    if (Date.now() >= deadline) {
      throw new Error(
        `timed out after ${timeoutMs}ms waiting for ${description}`
      );
    }
    await delay(intervalMs);
  }
}

async function waitForFrame(
  frames: readonly JobSseFrame[],
  predicate: (frame: JobSseFrame) => boolean,
  timeoutMs = 8000
): Promise<JobSseFrame> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const found = frames.find(predicate);
    if (found !== undefined) return found;
    if (Date.now() > deadline) {
      throw new Error(
        `timed out after ${timeoutMs}ms waiting for an SSE frame; received ${frames.length}`
      );
    }
    await delay(20);
  }
}

export interface SandboxProbeTranscript {
  readOnlyDenied: {
    isError: boolean;
    errorName: string | undefined;
    fileCreated: boolean;
  };
  workspaceWriteAllowed: {
    isError: boolean;
    content: string;
  };
  escapeDenied: {
    isError: boolean;
    escapedOutside: boolean;
    messageHasEscape: boolean;
  };
  confinedShell: {
    isError: boolean;
    contentHasMarker: boolean;
    metaSandbox: unknown;
    metaEnforcement: unknown;
    metaDenied: unknown;
    providerCalls: number;
    providerMode: string | undefined;
    providerArgvTail: string[];
  };
  policyRecords: Array<{
    toolName: string | undefined;
    callId: string | undefined;
    mode: string;
  }>;
}

export interface SearchTranscript {
  glob: {
    isError: boolean;
    content: string;
    total: unknown;
    shown: unknown;
    truncated: unknown;
  };
  grep: {
    isError: boolean;
    content: string;
    total: unknown;
    shown: unknown;
    truncated: unknown;
  };
}

export interface PatchTranscript {
  observedUpdate: {
    isError: boolean;
    kind: unknown;
    contentAfter: string;
  };
  unreadRefused: {
    isError: boolean;
    code: unknown;
    contentUnchanged: string;
  };
  addedFile: {
    isError: boolean;
    kind: unknown;
    contentAfter: string;
  };
}

export interface JobTranscript {
  started: boolean;
  statusAtStart: unknown;
  completionStatus: unknown;
  exitCode: unknown;
  outputHasFirst: boolean;
  outputHasSecond: boolean;
}

export interface PtyTranscript {
  opened: boolean;
  openedKind: unknown;
  wroteOk: boolean;
  readHasMarker: boolean;
  screenHasMarker: boolean;
  listBeforeCount: number;
  closed: boolean;
  listAfterCount: number;
}

export interface ExecutionParityTranscript {
  scenario: string;
  steps: {
    sandboxProbes: SandboxProbeTranscript;
    filesystemSearch: SearchTranscript;
    patchApplication: PatchTranscript;
    backgroundJob: JobTranscript;
    persistentPty: PtyTranscript;
  };
}

type ExecutedCall = Awaited<ReturnType<ToolRegistry["execute"]>>[number];

/**
 * Run the full execution/isolation scenario once and return its normalized
 * transcript. Every resource is created inside the call and torn down before
 * it resolves, so the function can be invoked repeatedly in one process.
 */
export async function runExecutionParityScenario(): Promise<ExecutionParityTranscript> {
  const workspaceRoot = await mkdtemp(
    join(tmpdir(), "harness-execution-parity-")
  );
  const adapterAlias = `harness-execution-parity-${randomUUID()}`;
  const escapeName = "parity-escape-probe.txt";
  const escapeOutside = join(dirname(workspaceRoot), escapeName);
  await rm(escapeOutside, { force: true });

  const bus = new EventBus();
  bus.clear();
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias: adapterAlias });

  const registry = new ToolRegistry();
  registry.configure({
    guardMode: "auto",
    workspaceRoot,
    maxConcurrent: 4,
  });

  const providerCalls: ConfinementCall[] = [];
  const sandbox = new SandboxPolicyService(async () =>
    passThroughProvider(providerCalls)
  );
  // The decaf injectable decorator ignores constructor arguments for the
  // singleton, so install the deterministic provider through the seam too.
  sandbox.setProviderLoader(async () => passThroughProvider(providerCalls));
  sandbox.configure({ defaultMode: "read-only", workspaceRoot });
  const disposePolicyEvent = registerSandboxPolicyEventType();
  const disposeSandboxListener = bus.register(
    TOOL_POST_EXECUTE_EVENT,
    "serial",
    sandbox.createPolicyRecordingListener()
  );

  const observationPolicy = new ObservationPolicy({
    workspaceRoot,
    patchTargetResolver: describePatchTargets,
  });
  const patchEngine = {
    parse: (patch: string) => parsePatch(patch),
    apply: (
      root: string,
      patch: string,
      options?: { maxBytes?: number; signal?: AbortSignal }
    ) => applyPatchFile(root, patch, options),
  };

  const jobService = createJobService();
  const ptyService = createPtyService();
  const searchBackend = new RipgrepSearch({ cwd: workspaceRoot });

  const disposeTools: Array<() => void> = [
    registry.register(new FsWriteTool({ workspaceRoot, sandbox })),
    registry.register(
      new ShellTool({ workspaceRoot, allowedCommands: ["node"], sandbox })
    ),
    registry.register(new GlobTool({ workspaceRoot, backend: searchBackend })),
    registry.register(new GrepTool({ workspaceRoot, backend: searchBackend })),
    registry.register(
      new PatchTool({
        workspaceRoot,
        engine: patchEngine,
        observationPolicy,
      })
    ),
    registry.register(
      new JobCreateTool(jobService, {
        workspaceRoot,
        allowedCommands: [process.execPath],
      })
    ),
    registry.register(new PtyTool(ptyService, { workspaceRoot })),
  ];

  const session = await sessions.createSession({
    title: "execution-parity",
  });
  const sessionId = session.sessionId;

  const call = async (
    id: string,
    name: string,
    args: Record<string, any>
  ): Promise<ExecutedCall> =>
    (await registry.execute(sessionId, [{ id, name, args }]))[0];

  const readPolicyRecords = async (): Promise<SandboxPolicyRecord[]> => {
    const history = await sessions.history(sessionId);
    return history
      .filter((event) => event.type === SANDBOX_POLICY_EVENT_TYPE)
      .map((event) => event.payload as SandboxPolicyRecord);
  };

  let jobUnsubscribe: (() => void) | undefined;

  try {
    // ---- Step 1: sandbox probes -------------------------------------------
    const readOnlyDenied = await call(
      "probe-write-read-only",
      "fs_write",
      { path: "notes/denied.txt", content: "nope" }
    );
    const readOnlyFileCreated = await exists(
      join(workspaceRoot, "notes/denied.txt")
    );

    sandbox.setMode(sessionId, "workspace-write");
    const writeAllowed = await call("probe-write-allowed", "fs_write", {
      path: "notes/allowed.txt",
      content: "workspace-content",
    });
    const allowedContent = await readFile(
      join(workspaceRoot, "notes/allowed.txt"),
      "utf8"
    );

    const escapeDenied = await call("probe-escape", "fs_write", {
      path: `../${escapeName}`,
      content: "escaped",
    });
    const escapedOutside = await exists(escapeOutside);

    const providerBefore = providerCalls.length;
    const shell = await call("probe-shell", "shell", {
      argv: ["node", "-e", "process.stdout.write('sandbox-shell-ok')"],
    });
    const shellProvider = providerCalls.at(-1);

    const recordsForProbe = (await readPolicyRecords())
      .filter((record) =>
        [
          "probe-write-read-only",
          "probe-write-allowed",
          "probe-escape",
          "probe-shell",
        ].includes(String(record.callId))
      )
      .map((record) => ({
        toolName: record.toolName,
        callId: record.callId,
        mode: record.mode,
      }));

    const sandboxProbes: SandboxProbeTranscript = {
      readOnlyDenied: {
        isError: readOnlyDenied.isError === true,
        errorName: readOnlyDenied.error?.name,
        fileCreated: readOnlyFileCreated,
      },
      workspaceWriteAllowed: {
        isError: writeAllowed.isError === true,
        content: allowedContent,
      },
      escapeDenied: {
        isError: escapeDenied.isError === true,
        escapedOutside,
        messageHasEscape: String(escapeDenied.content).includes(
          "escapes the workspace root"
        ),
      },
      confinedShell: {
        isError: shell.isError === true,
        contentHasMarker: String(shell.content).includes("sandbox-shell-ok"),
        metaSandbox: shell.meta?.sandbox,
        metaEnforcement: shell.meta?.sandboxEnforcement,
        metaDenied: shell.meta?.sandboxDenied,
        providerCalls: providerCalls.length - providerBefore,
        providerMode: shellProvider?.policy.mode,
        providerArgvTail: shellProvider ? shellProvider.argv.slice(1) : [],
      },
      policyRecords: recordsForProbe,
    };

    // ---- Step 2: filesystem search ----------------------------------------
    await mkdir(join(workspaceRoot, "search/src"), { recursive: true });
    await writeFile(
      join(workspaceRoot, "search/src/a.ts"),
      "const needle = 1;\nconst other = 2;\nconst needleAgain = 3;\n",
      "utf8"
    );
    await writeFile(
      join(workspaceRoot, "search/src/b.ts"),
      "needle here\n",
      "utf8"
    );
    await writeFile(
      join(workspaceRoot, "search/readme.md"),
      "needle docs\n",
      "utf8"
    );

    const glob = await call("search-glob", "glob", {
      pattern: "**/*.ts",
      path: "search",
    });
    const grep = await call("search-grep", "grep", {
      pattern: "needle",
      path: "search",
      include: "*.ts",
    });

    const filesystemSearch: SearchTranscript = {
      glob: {
        isError: glob.isError === true,
        content: String(glob.content),
        total: glob.meta?.total,
        shown: glob.meta?.shown,
        truncated: glob.meta?.truncated,
      },
      grep: {
        isError: grep.isError === true,
        content: String(grep.content),
        total: grep.meta?.total,
        shown: grep.meta?.shown,
        truncated: grep.meta?.truncated,
      },
    };

    // ---- Step 3: patch application ----------------------------------------
    await writeFile(
      join(workspaceRoot, "patch-target.txt"),
      "alpha\nbeta\ngamma\n",
      "utf8"
    );
    await writeFile(join(workspaceRoot, "unread.txt"), "unread\n", "utf8");
    await observationPolicy.observe(sessionId, "patch-target.txt");

    const patchUpdate = await call("patch-update", "apply_patch", {
      input: structured([
        "*** Begin Patch",
        "*** Update File: patch-target.txt",
        "@@",
        "-beta",
        "+BETA",
        "*** End Patch",
      ]),
    });
    const patchedContent = await readFile(
      join(workspaceRoot, "patch-target.txt"),
      "utf8"
    );

    const patchUnread = await call("patch-unread", "apply_patch", {
      input: structured([
        "*** Begin Patch",
        "*** Update File: unread.txt",
        "@@",
        "-unread",
        "+changed",
        "*** End Patch",
      ]),
    });
    const unreadContent = await readFile(
      join(workspaceRoot, "unread.txt"),
      "utf8"
    );

    const patchAdd = await call("patch-add", "apply_patch", {
      input: structured([
        "*** Begin Patch",
        "*** Add File: patch-added/new.txt",
        "+added",
        "+file",
        "*** End Patch",
      ]),
    });
    const addedContent = await readFile(
      join(workspaceRoot, "patch-added/new.txt"),
      "utf8"
    );

    const patchApplication: PatchTranscript = {
      observedUpdate: {
        isError: patchUpdate.isError === true,
        kind: patchUpdate.meta?.files?.[0]?.kind,
        contentAfter: patchedContent,
      },
      unreadRefused: {
        isError: patchUnread.isError === true,
        code: patchUnread.error?.code,
        contentUnchanged: unreadContent,
      },
      addedFile: {
        isError: patchAdd.isError === true,
        kind: patchAdd.meta?.files?.[0]?.kind,
        contentAfter: addedContent,
      },
    };

    // ---- Step 4: background job -------------------------------------------
    const frames: JobSseFrame[] = [];
    jobUnsubscribe = await jobService.subscribe({ owners: "all" }, (event) => {
      const frame = toJobSseFrame(event);
      if (frame.owner !== undefined && frame.owner !== sessionId) return;
      frames.push(frame);
    });

    const jobCreate = await call("job-create", "job_create", {
      argv: [process.execPath, "-e", OUTPUT_SCRIPT],
      label: "execution-parity",
    });
    const jobId = String(jobCreate.meta?.jobId ?? "");
    const completion = await waitForFrame(
      frames,
      (frame) =>
        frame.type === JOB_COMPLETION_EVENT &&
        String(frame.data.jobId) === jobId
    );
    const streamed = frames
      .filter(
        (frame) =>
          frame.type === JOB_OUTPUT_EVENT &&
          String(frame.data.jobId) === jobId
      )
      .map((frame) => String(frame.data.text ?? ""))
      .join("");

    const backgroundJob: JobTranscript = {
      started: jobId.length > 0 && jobCreate.isError !== true,
      statusAtStart: jobCreate.meta?.status,
      completionStatus: completion.data.status,
      exitCode: completion.data.exitCode ?? null,
      outputHasFirst: streamed.includes("first"),
      outputHasSecond: streamed.includes("second"),
    };

    // ---- Step 5: persistent PTY -------------------------------------------
    const opened = await call("pty-open", "pty", {
      action: "open",
      argv: ["cat"],
    });
    const ptyId = String(opened.meta?.sessionId ?? "");
    const openedKind = (opened.meta?.status as { kind?: unknown } | undefined)
      ?.kind;

    const wrote = await call("pty-write", "pty", {
      action: "write",
      session_id: ptyId,
      data: "parity-pty-marker",
      submit: true,
    });

    let readContent = "";
    await pollUntil(async () => {
      const read = await call("pty-read", "pty", {
        action: "read",
        session_id: ptyId,
        offset: 0,
        count: 500,
      });
      readContent = String(read.content);
      return readContent.includes("parity-pty-marker");
    }, "the PTY read to echo the marker");

    const screen = await call("pty-screen", "pty", {
      action: "screen",
      session_id: ptyId,
    });
    const listBefore = await call("pty-list", "pty", { action: "list" });
    const closed = await call("pty-close", "pty", {
      action: "close",
      session_id: ptyId,
    });
    const listAfter = await call("pty-list", "pty", { action: "list" });

    const persistentPty: PtyTranscript = {
      opened: ptyId.length > 0,
      openedKind,
      wroteOk: String(wrote.content).includes("wrote"),
      readHasMarker: readContent.includes("parity-pty-marker"),
      screenHasMarker: String(screen.content).includes("parity-pty-marker"),
      listBeforeCount: Array.isArray(listBefore.meta?.sessions)
        ? (listBefore.meta?.sessions as unknown[]).length
        : 0,
      closed: closed.meta?.closed === true,
      listAfterCount: Array.isArray(listAfter.meta?.sessions)
        ? (listAfter.meta?.sessions as unknown[]).length
        : 0,
    };

    return {
      scenario: EXECUTION_PARITY_SCENARIO,
      steps: {
        sandboxProbes,
        filesystemSearch,
        patchApplication,
        backgroundJob,
        persistentPty,
      },
    };
  } finally {
    try {
      jobUnsubscribe?.();
    } catch {
      // best-effort teardown
    }
    while (disposeTools.length) {
      try {
        disposeTools.pop()?.();
      } catch {
        // best-effort teardown
      }
    }
    try {
      disposeSandboxListener();
    } catch {
      // best-effort teardown
    }
    try {
      disposePolicyEvent();
    } catch {
      // best-effort teardown
    }
    await ptyService.dispose().catch(() => undefined);
    await jobService.dispose().catch(() => undefined);
    await sandbox.dispose().catch(() => undefined);
    bus.clear();
    await rm(workspaceRoot, { recursive: true, force: true }).catch(
      () => undefined
    );
    await rm(escapeOutside, { force: true }).catch(() => undefined);
    try {
      Adapter.unregister(adapterAlias);
    } catch {
      // best-effort teardown
    }
  }
}
