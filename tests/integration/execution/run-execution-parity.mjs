#!/usr/bin/env node
/* global process */
/**
 * Phase 2.11 (EX-12) execution/isolation parity runner.
 *
 * Runs `execution-parity.test.ts` in two separate Node processes, each emitting
 * the normalized scenario transcript to disk, then proves the two transcripts
 * are byte-for-byte identical. This is the "repeat-run identical" leg of the
 * parity gate; the jest test itself runs the scenario twice in-process and
 * asserts every capability's behavior.
 *
 * Evidence (gitignored `harness/workdocs/parity/**` by standing convention) is
 * written under `harness/workdocs/parity/execution/`:
 *   - run-1.json / run-2.json  — normalized transcripts per process
 *   - determinism.json         — comparison verdict + sha256
 *   - summary.md               — exact command and counts
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, "../../..");
const evidenceDir = join(harnessRoot, "workdocs", "parity", "execution");
const jestBin = join(harnessRoot, "node_modules", "jest", "bin", "jest.js");
const testPattern = "tests/integration/execution/execution-parity.test.ts";

mkdirSync(evidenceDir, { recursive: true });

const command = `NODE_OPTIONS=--experimental-vm-modules node node_modules/jest/bin/jest.js --runInBand --testPathPatterns=${testPattern}`;
const runs = [1, 2];
const outputs = [];

for (const run of runs) {
  const evidencePath = join(evidenceDir, `run-${run}.json`);
  process.stdout.write(`[parity:execution] run ${run}: ${command}\n`);
  const result = spawnSync(process.execPath, [
    jestBin,
    "--runInBand",
    `--testPathPatterns=${testPattern}`,
  ], {
    cwd: harnessRoot,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_OPTIONS: "--experimental-vm-modules",
      PARITY_EXECUTION_EVIDENCE_PATH: evidencePath,
    },
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    writeFileSync(
      join(evidenceDir, "summary.md"),
      [
        `# Execution/isolation parity — FAILED (run ${run})`,
        "",
        `- Command: \`${command}\``,
        `- jest exit code: ${result.status}`,
        "",
        "The parity scenario did not pass; see the captured stdout above.",
        "",
      ].join("\n"),
      "utf8"
    );
    process.exit(result.status ?? 1);
  }
  if (!existsSync(evidencePath)) {
    throw new Error(
      `run ${run} produced no evidence at ${evidencePath}; the test did not honor PARITY_EXECUTION_EVIDENCE_PATH`
    );
  }
  outputs.push(readFileSync(evidencePath, "utf8"));
}

const [first, second] = outputs;
const identical = first === second;
const sha256 = createHash("sha256").update(first).digest("hex");
const scenario = JSON.parse(first).scenario;

writeFileSync(
  join(evidenceDir, "determinism.json"),
  `${JSON.stringify(
    {
      scenario,
      runs: runs.length,
      identical,
      sha256,
      transcript: "run-1.json === run-2.json",
    },
    null,
    2
  )}\n`,
  "utf8"
);

writeFileSync(
  join(evidenceDir, "summary.md"),
  [
    "# Execution/isolation parity — PASS",
    "",
    "One deterministic scripted scenario exercises a background job, a",
    "persistent PTY, sandbox probes, filesystem search, and patch application",
    "through the real harness tool pipeline.",
    "",
    "## Scenario",
    "",
    "`tests/integration/execution/execution-parity.test.ts` — runs the full",
    "scenario twice in-process, asserts every capability's behavior, and asserts",
    "the normalized transcript is byte-for-byte deterministic.",
    "",
    "## Repeat-run (cross-process) command",
    "",
    "```",
    command,
    "```",
    "",
    "Runs: 2 separate processes. Transcripts byte-for-byte identical:",
    `**${identical ? "yes" : "NO"}** (sha256 \`${sha256}\`).`,
    "",
    "## Evidence",
    "",
    "- `run-1.json`, `run-2.json` — normalized transcripts (no timestamps,",
    "  absolute paths, PIDs, or raw terminal bytes).",
    "- `determinism.json` — verdict + hash.",
    "",
    identical
      ? "Verdict: PASS — deterministic and green."
      : "Verdict: FAIL — transcripts differ between runs.",
    "",
  ].join("\n"),
  "utf8"
);

process.stdout.write(
  `[parity:execution] ${identical ? "PASS" : "FAIL"}: transcripts ${
    identical ? "identical" : "differ"
  } (sha256 ${sha256})\n`
);
process.exit(identical ? 0 : 1);
