#!/usr/bin/env node
/* global process */
/**
 * LS-06 long-session parity runner.
 *
 * Runs the integration suite (which drives the real long-session scenario twice),
 * then validates the committed evidence for determinism and recovery behavior.
 * The Vitest test owns the scenario; this runner is the `parity:long-session`
 * entry point and records the command, exit code, hashes and green counts.
 *
 * Usage:
 *   node tests/integration/long-session/run-long-session.mjs
 *
 * Exit codes: 0 = parity, 2 = parity/behavior failure, 3 = harness error.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "..", "..", "..");
const EVIDENCE_DIR = join(REPO_ROOT, "workdocs", "parity", "long-session");
const VITEST_BIN = join(REPO_ROOT, "node_modules", "vitest", "vitest.mjs");
const VITEST_ARGS = [
  VITEST_BIN,
  "run",
  "tests/integration/long-session",
  "--no-file-parallelism",
  "--silent",
];

function readJson(file) {
  try {
    return JSON.parse(readFileSync(join(EVIDENCE_DIR, file), "utf8"));
  } catch {
    return null;
  }
}

function writeJson(file, value) {
  writeFileSync(
    join(EVIDENCE_DIR, file),
    `${JSON.stringify(value, null, 2)}\n`,
    "utf8"
  );
}

function main() {
  mkdirSync(EVIDENCE_DIR, { recursive: true });
  if (!existsSync(VITEST_BIN)) {
    throw new Error(`Vitest entrypoint not found at ${VITEST_BIN}`);
  }

  const nodeOptions = [process.env.NODE_OPTIONS, "--preserve-symlinks", "--max-old-space-size=12288"]
    .filter(Boolean)
    .join(" ")
    .trim();

  const startedAt = Date.now();
  const result = spawnSync(process.execPath, VITEST_ARGS, {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      NODE_OPTIONS: nodeOptions,
      LEVEL: "error",
      LOGGING__LEVEL: "error",
    },
    encoding: "utf8",
    maxBuffer: 128 * 1024 * 1024,
  });
  const durationMs = Date.now() - startedAt;

  const vitestOutput = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  writeFileSync(
    join(EVIDENCE_DIR, "parity-vitest.log"),
    vitestOutput.endsWith("\n") ? vitestOutput : `${vitestOutput}\n`,
    "utf8"
  );

  const determinism = readJson("determinism.json");
  const behavior = readJson("behavior.json");
  const transcript = readJson("transcript.json");

  const failures = [];
  if (result.status !== 0) {
    failures.push(`vitest exited with code ${result.status ?? "null"}`);
  }
  if (!transcript) failures.push("transcript.json is missing");
  if (!determinism) failures.push("determinism.json is missing");
  if (!behavior) failures.push("behavior.json is missing");
  if (determinism && determinism.identical !== true) {
    failures.push("transcript hash differs between runs");
  }
  if (behavior) {
    if (behavior.noContextOverflow !== true) {
      failures.push("context overflow was observed");
    }
    if (!(behavior.compactionCount > 0)) {
      failures.push("compaction recovery did not run");
    }
    if (!(behavior.spillCount > 0)) {
      failures.push("spill recovery did not run");
    }
    if (!(behavior.pruneCount > 0)) {
      failures.push("tool-result pruning did not run");
    }
    if (behavior.spillRetrievalExact !== true) {
      failures.push("spilled content was not retrievable byte-for-byte");
    }
  }

  const ok = failures.length === 0;
  const record = {
    gate: "parity:long-session",
    command:
      "NODE_OPTIONS=\"--preserve-symlinks --max-old-space-size=12288\" node node_modules/vitest/vitest.mjs run tests/integration/long-session --no-file-parallelism --silent",
    ok,
    vitestExitCode: result.status,
    durationMs,
    transcriptHash: transcript?.transcriptHash ?? null,
    durableTranscriptHash: transcript?.durableTranscriptHash ?? null,
    determinism: determinism
      ? { identical: determinism.identical, runs: determinism.runs }
      : null,
    behavior: behavior
      ? {
          turns: behavior.turns,
          providerCalls: behavior.providerCalls,
          providerOverflows: behavior.providerOverflows,
          noContextOverflow: behavior.noContextOverflow,
          compactionCount: behavior.compactionCount,
          compactionRecordCount: behavior.compactionRecordCount,
          spillCount: behavior.spillCount,
          pruneCount: behavior.pruneCount,
          spillRetrievalExact: behavior.spillRetrievalExact,
          maxOccupancy: behavior.maxOccupancy,
        }
      : null,
    failures,
  };

  writeJson("parity-run.json", record);
  process.stdout.write(`${JSON.stringify(record, null, 2)}\n`);
  process.exitCode = ok ? 0 : 2;
}

try {
  main();
} catch (error) {
  process.stderr.write(
    `long-session parity runner error: ${error?.stack || error}\n`
  );
  process.exitCode = 3;
}
