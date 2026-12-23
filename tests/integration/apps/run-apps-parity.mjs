#!/usr/bin/env node
/* global process */
/**
 * Phase 5.10 (AP-06) apps and host parity runner.
 *
 * Runs `apps-parity.test.ts` in two separate Node processes, each emitting the
 * normalized scenario transcript to disk, then proves the two transcripts are
 * byte-for-byte identical. This is the "repeat-run identical" leg of the parity
 * gate; the jest test itself runs the scenario twice in-process and asserts
 * every surface's behavior.
 *
 * Evidence (gitignored `harness/workdocs/parity/**` by standing convention) is
 * written under `harness/workdocs/parity/apps/`:
 *   - run-1.json / run-2.json  — normalized transcripts per process
 *   - determinism.json         — comparison verdict + sha256
 *   - summary.md               — exact command and counts
 *
 * The combined gate requires the compiled CLI (`lib/cjs/backend/cli/bin.cjs`) and SDK
 * stdio runtime (`lib/cjs/backend/sdk/server.cjs`); run `npm run build` first.
 * `run-apps-parity.mjs` fails with that guidance when they are absent instead
 * of silently skipping a surface.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const harnessRoot = resolve(here, "../../..");
const evidenceDir = join(harnessRoot, "workdocs", "parity", "apps");
const jestBin = join(harnessRoot, "node_modules", "jest", "bin", "jest.js");
const testPattern = "tests/integration/apps/apps-parity.test.ts";
const builtCli = join(harnessRoot, "lib", "cjs", "bin", "cli.cjs");
const builtSdk = join(harnessRoot, "lib", "cjs", "backend", "sdk", "server.cjs");

mkdirSync(evidenceDir, { recursive: true });

function failBuildMissing() {
  const missing = [
    !existsSync(builtCli) ? builtCli : undefined,
    !existsSync(builtSdk) ? builtSdk : undefined,
  ].filter(Boolean);
  const body = [
    "# Apps/host parity — BLOCKED (build artifacts missing)",
    "",
    "The combined parity gate exercises the compiled CLI and SDK stdio runtime.",
    "Build them first, then re-run `npm run parity:apps`:",
    "",
    "```",
    "npm run build",
    "npm run parity:apps",
    "```",
    "",
    "Missing:",
    ...missing.map((path) => `- \`${path}\``),
    "",
  ].join("\n");
  writeFileSync(join(evidenceDir, "summary.md"), body, "utf8");
  process.stderr.write(body);
  process.exit(1);
}

if (!existsSync(builtCli) || !existsSync(builtSdk)) failBuildMissing();

const command = `NODE_OPTIONS=--experimental-vm-modules node node_modules/jest/bin/jest.js --runInBand --testPathPatterns=${testPattern}`;
const runs = [1, 2];
const outputs = [];

for (const run of runs) {
  const evidencePath = join(evidenceDir, `run-${run}.json`);
  process.stdout.write(`[parity:apps] run ${run}: ${command}\n`);
  const result = spawnSync(
    process.execPath,
    [jestBin, "--runInBand", `--testPathPatterns=${testPattern}`],
    {
      cwd: harnessRoot,
      stdio: "inherit",
      env: {
        ...process.env,
        NODE_OPTIONS: "--experimental-vm-modules",
        PARITY_APPS_EVIDENCE_PATH: evidencePath,
      },
    }
  );
  if (result.error) throw result.error;
  if (result.status !== 0) {
    writeFileSync(
      join(evidenceDir, "summary.md"),
      [
        `# Apps/host parity — FAILED (run ${run})`,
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
    const body = [
      "# Apps/host parity — FAILED (no evidence)",
      "",
      `Run ${run} produced no transcript at \`${evidencePath}\`.`,
      "",
      "The suite is build-gated: run `npm run build` before `npm run parity:apps`.",
      "",
    ].join("\n");
    writeFileSync(join(evidenceDir, "summary.md"), body, "utf8");
    process.stderr.write(body);
    process.exit(1);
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
    "# Apps and host parity — PASS",
    "",
    "One deterministic scripted scenario exercises the four Phase-5 application",
    "surfaces, each on its own isolated port:",
    "",
    "- **host routes** — static shell, directory picker, open-in-app catalog,",
    "  plugin inventory and bearer/desktop auth on an ephemeral port;",
    "- **headless** — `harness run` one-shot through the real launcher with no",
    "  listener left behind;",
    "- **SDK** — the JSON-RPC stdio client against a compiled runtime subprocess;",
    "- **CLI** — the `harness web` launcher lifecycle on a free port, including",
    "  SIGTERM shutdown and port rebind.",
    "",
    "## Scenario",
    "",
    "`tests/integration/apps/apps-parity.test.ts` — runs the full scenario twice",
    "in-process, asserts every surface's behavior, and asserts the normalized",
    "transcript is byte-for-byte deterministic.",
    "",
    "## Repeat-run (cross-process) command",
    "",
    "```",
    command,
    "```",
    "",
    "npm entry point: `npm run parity:apps` (requires `npm run build` first).",
    "",
    "Runs: 2 separate processes. Transcripts byte-for-byte identical:",
    `**${identical ? "yes" : "NO"}** (sha256 \`${sha256}\`).`,
    "",
    "## Evidence",
    "",
    "- `run-1.json`, `run-2.json` — normalized transcripts (no ports, pids,",
    "  temp paths, session ids, or timestamps).",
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
  `[parity:apps] ${identical ? "PASS" : "FAIL"}: transcripts ${
    identical ? "identical" : "differ"
  } (sha256 ${sha256})\n`
);
process.exit(identical ? 0 : 1);
