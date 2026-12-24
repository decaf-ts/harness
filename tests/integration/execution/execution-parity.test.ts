/**
 * Phase 2.11 (EX-12) — execution and isolation parity gate (QA-run).
 *
 * This is the single scripted scenario exit test: it runs the full
 * job + persistent PTY + sandbox probes + filesystem search + patch
 * application scenario through the real harness tool pipeline, asserts each
 * capability's real behavior, and then runs it a second time to prove the
 * normalized evidence is byte-for-byte deterministic.
 *
 * `run-execution-parity.mjs` additionally runs this file in two separate
 * processes and diffs the emitted transcript files to prove cross-process
 * determinism (see `harness/workdocs/parity/execution/`).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  EXECUTION_PARITY_SCENARIO,
  runExecutionParityScenario,
  type ExecutionParityTranscript,
} from "./scenario";
import { describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

function assertScenario(transcript: ExecutionParityTranscript): void {
  expect(transcript.scenario).toBe(EXECUTION_PARITY_SCENARIO);

  // ---- sandbox probes -----------------------------------------------------
  const sandbox = transcript.steps.sandboxProbes;
  expect(sandbox.readOnlyDenied).toEqual({
    isError: true,
    errorName: "SANDBOX_DENIED",
    fileCreated: false,
  });
  expect(sandbox.workspaceWriteAllowed).toEqual({
    isError: false,
    content: "workspace-content",
  });
  expect(sandbox.escapeDenied).toEqual({
    isError: true,
    escapedOutside: false,
    messageHasEscape: true,
  });
  expect(sandbox.confinedShell).toEqual({
    isError: false,
    contentHasMarker: true,
    metaSandbox: "workspace-write",
    metaEnforcement: "full",
    metaDenied: false,
    providerCalls: 1,
    providerMode: "workspace-write",
    providerArgvTail: ["-e", "process.stdout.write('sandbox-shell-ok')"],
  });
  expect(sandbox.policyRecords).toEqual([
    {
      toolName: "fs_write",
      callId: "probe-write-read-only",
      mode: "read-only",
    },
    {
      toolName: "fs_write",
      callId: "probe-write-allowed",
      mode: "workspace-write",
    },
    {
      toolName: "fs_write",
      callId: "probe-escape",
      mode: "workspace-write",
    },
    {
      toolName: "shell",
      callId: "probe-shell",
      mode: "workspace-write",
    },
  ]);

  // ---- filesystem search --------------------------------------------------
  const search = transcript.steps.filesystemSearch;
  expect(search.glob.isError).toBe(false);
  expect(search.glob).toMatchObject({ total: 2, shown: 2, truncated: false });
  expect(search.glob.content).toContain("search/src/a.ts");
  expect(search.glob.content).toContain("search/src/b.ts");
  expect(search.glob.content).not.toContain("readme.md");
  expect(search.grep.isError).toBe(false);
  expect(search.grep).toMatchObject({ total: 3, shown: 3, truncated: false });
  expect(search.grep.content).toContain("Found 3 matches");
  expect(search.grep.content).toContain("const needle = 1;");
  expect(search.grep.content).toContain("const needleAgain = 3;");
  expect(search.grep.content).toContain("needle here");
  expect(search.grep.content).not.toContain("readme.md");

  // ---- patch application --------------------------------------------------
  const patch = transcript.steps.patchApplication;
  expect(patch.observedUpdate).toEqual({
    isError: false,
    kind: "update",
    contentAfter: "alpha\nBETA\ngamma\n",
  });
  expect(patch.unreadRefused).toEqual({
    isError: true,
    code: "FS_NOT_OBSERVED",
    contentUnchanged: "unread\n",
  });
  expect(patch.addedFile).toEqual({
    isError: false,
    kind: "add",
    contentAfter: "added\nfile\n",
  });

  // ---- background job -----------------------------------------------------
  expect(transcript.steps.backgroundJob).toEqual({
    started: true,
    statusAtStart: "running",
    completionStatus: "completed",
    exitCode: 0,
    outputHasFirst: true,
    outputHasSecond: true,
  });

  // ---- persistent PTY -----------------------------------------------------
  expect(transcript.steps.persistentPty).toEqual({
    opened: true,
    openedKind: "running",
    wroteOk: true,
    readHasMarker: true,
    screenHasMarker: true,
    listBeforeCount: 1,
    closed: true,
    listAfterCount: 0,
  });
}

describe("integration: execution and isolation parity scenario", () => {
  it("exercises job + PTY + sandbox probes + search + patch deterministically", async () => {
    const first = await runExecutionParityScenario();
    assertScenario(first);

    const second = await runExecutionParityScenario();
    assertScenario(second);

    // Deterministic evidence: the normalized transcript is byte-for-byte equal
    // across independent runs (no timestamps, paths, pids or terminal bytes).
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));

    const evidencePath = process.env.PARITY_EXECUTION_EVIDENCE_PATH;
    if (evidencePath) {
      await mkdir(dirname(evidencePath), { recursive: true });
      await writeFile(evidencePath, `${JSON.stringify(first, null, 2)}\n`, "utf8");
    }
  });
});
