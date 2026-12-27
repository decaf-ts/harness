/**
 * Harness-side proof driver run inside the isolation virtual machine.
 *
 * It imports the bundled `BwrapSandboxProvider` and exercises it through the
 * real plugin contract:
 * - `unavailable <workspace>`: the read-only probe must fail closed.
 * - `confine <workspace>`: workspace-write allows a write inside the workspace
 *   and refuses one outside; read-only refuses every write.
 *
 * `SANDBOX_BWRAP__PROGRAM` selects the packaged Bubblewrap binary.
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { BwrapSandboxProvider } from "./bwrap-provider.bundle.mjs";

const [mode, workspaceArg] = process.argv.slice(2);
if (!mode || !workspaceArg) {
  console.error("usage: sandbox-proof.mjs <unavailable|confine> <workspace>");
  process.exit(2);
}
const workspace = resolve(workspaceArg);
mkdirSync(workspace, { recursive: true });
const provider = new BwrapSandboxProvider();
const expectedProgram = (process.env.SANDBOX_BWRAP__PROGRAM ?? "").trim() || "bwrap";

function fail(message) {
  console.error(message);
  process.exit(1);
}

if (mode === "unavailable") {
  try {
    await provider.confine(["true"], { mode: "read-only", workspaceRoot: workspace });
    fail("the bwrap probe succeeded where it had to be refused");
  } catch (error) {
    if (error?.sandboxCode !== "SANDBOX_UNAVAILABLE" || error?.code !== 503) {
      fail(`unexpected probe error: ${error?.name ?? "Error"} ${error?.message ?? String(error)}`);
    }
  }
  process.exit(0);
}

if (mode !== "confine") {
  fail(`unknown mode: ${mode}`);
}

function run(argv, timeout = 15_000) {
  return spawnSync(argv[0], argv.slice(1), { encoding: "utf8", timeout });
}

function expectArgv(confined) {
  if (confined.enforcement !== "full") fail(`enforcement is ${confined.enforcement}`);
  if (confined.argv[0] !== expectedProgram) {
    fail(`argv program is ${confined.argv[0]}, expected ${expectedProgram}`);
  }
}

const inside = resolve(workspace, "inside.txt");
const outside = resolve(workspace, "..", "outside.txt");
const readOnlyFile = resolve(workspace, "readonly.txt");
for (const file of [inside, outside, readOnlyFile]) rmSync(file, { force: true });

const writeConfined = await provider.confine(
  ["sh", "-c", `echo ok > ${JSON.stringify(inside)}; echo no > ${JSON.stringify(outside)}`],
  { mode: "workspace-write", workspaceRoot: workspace }
);
expectArgv(writeConfined);
const writeRun = run(writeConfined.argv);
if (!existsSync(inside)) fail(`workspace-write did not write inside: ${writeRun.stderr}`);
if (existsSync(outside)) fail("workspace-write wrote outside the workspace");
if (writeRun.status !== 0) {
  // The outside redirect fails, so the shell exits non-zero after writing inside.
  if (!/Read-only file system|Permission denied/u.test(writeRun.stderr ?? "")) {
    fail(`workspace-write failed unexpectedly: ${writeRun.stderr}`);
  }
}

const readOnlyConfined = await provider.confine(
  ["sh", "-c", `echo no > ${JSON.stringify(readOnlyFile)}`],
  { mode: "read-only", workspaceRoot: workspace }
);
expectArgv(readOnlyConfined);
const readOnlyRun = run(readOnlyConfined.argv);
if (existsSync(readOnlyFile)) fail("read-only wrote inside the workspace");
if (readOnlyRun.status === 0) fail("read-only command exited 0 after a refused write");

// Leave no files for the next run.
for (const file of [inside, outside, readOnlyFile]) rmSync(file, { force: true });
writeFileSync(resolve(workspace, ".proof-ok"), "ok\n");
process.exit(0);
