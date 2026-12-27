/**
 * Harness-side proof driver run inside the isolation virtual machine.
 *
 * It imports the bundled `BwrapSandboxProvider` and exercises it through the
 * real plugin contract:
 * - `unavailable <workspace>`: the read-only probe must fail closed.
 * - `confine <workspace>`: workspace-write allows a write inside the workspace
 *   and refuses one outside; read-only refuses every write.
 * - `signals <workspace>`: under the rule a confined command is ended by
 *   SIGTERM and SIGKILL sent by the harness to its tree, does not outlive its
 *   parent, and a shell inside stops its own child after reading its /proc.
 * - `build <workspace>`: the `build` profile runs under the rule and writes
 *   inside the workspace.
 *
 * `SANDBOX_BWRAP__PROGRAM` selects the packaged Bubblewrap binary.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { resolve } from "node:path";
import { BwrapSandboxProvider } from "./bwrap-provider.bundle.mjs";

const [mode, workspaceArg] = process.argv.slice(2);
if (!mode || !workspaceArg) {
  console.error("usage: sandbox-proof.mjs <unavailable|confine|signals|build> <workspace>");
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

if (mode !== "confine" && mode !== "signals" && mode !== "build") {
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

if (mode === "build") {
  const buildInside = resolve(workspace, "build-inside.txt");
  rmSync(buildInside, { force: true });
  let probeDetail = "";
  const buildProvider = new BwrapSandboxProvider({
    probe: (program, profileArgs, timeoutMs) => {
      const probe = spawnSync(program, [...profileArgs, "--", "true"], {
        encoding: "utf8",
        timeout: timeoutMs,
      });
      if (probe.status !== 0) {
        probeDetail = `${program} ${profileArgs.join(" ")}: status ${probe.status} ${probe.stderr ?? ""}`;
      }
      return probe.status === 0;
    },
  });
  let buildConfined;
  try {
    buildConfined = await buildProvider.confine(
      ["sh", "-c", `echo ok > ${JSON.stringify(buildInside)}`],
      {
        mode: "workspace-write",
        workspaceRoot: workspace,
        profile: "build",
        network: "none",
      }
    );
  } catch (error) {
    fail(`build profile probe failed: ${probeDetail || error?.message || String(error)}`);
  }
  expectArgv(buildConfined);
  const buildRun = run(buildConfined.argv);
  if (buildRun.status !== 0) fail(`build profile failed: ${buildRun.stderr}`);
  if (!existsSync(buildInside)) fail("build profile did not write inside the workspace");
  rmSync(buildInside, { force: true });
  process.exit(0);
}

/**
 * Lists the process tree of `leader` from the host /proc: the leader and every
 * descendant, by parent chain. A read of any of those entries that fails is an
 * error, because the harness ends commands by reading this tree.
 */
function processTree(leader) {
  const stats = new Map();
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    let raw;
    try {
      raw = readFileSync(`/proc/${entry}/stat`, "utf8");
    } catch (error) {
      if (Number(entry) === leader || error?.code === "EACCES" || error?.code === "EPERM") {
        fail(`cannot read /proc/${entry}/stat: ${error?.message ?? String(error)}`);
      }
      continue;
    }
    const close = raw.lastIndexOf(")");
    if (close < 0) continue;
    const fields = raw.slice(close + 2).split(" ");
    stats.set(Number(entry), {
      ppid: Number(fields[1]),
      pgid: Number(fields[2]),
    });
  }
  const tree = new Set();
  if (stats.has(leader)) tree.add(leader);
  let changed = true;
  while (changed) {
    changed = false;
    for (const [pid, info] of stats) {
      if (tree.has(pid)) continue;
      if (tree.has(info.ppid) || info.pgid === leader) {
        tree.add(pid);
        changed = true;
      }
    }
  }
  return [...tree].sort((left, right) => left - right);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === "EPERM";
  }
}

async function waitTree(leader, count, timeoutMs = 10_000) {
  const until = Date.now() + timeoutMs;
  let tree = processTree(leader);
  while (Date.now() < until && tree.length < count) {
    await new Promise((done) => setTimeout(done, 100));
    tree = processTree(leader);
  }
  return tree;
}

async function waitGone(pids, timeoutMs = 8_000) {
  const until = Date.now() + timeoutMs;
  let left = pids.filter(alive);
  while (Date.now() < until && left.length > 0) {
    await new Promise((done) => setTimeout(done, 100));
    left = pids.filter(alive);
  }
  return left;
}

function signalTree(leader, signal) {
  for (const pid of [leader, ...processTree(leader)]) {
    try {
      process.kill(pid, signal);
    } catch {
      // already gone
    }
  }
  try {
    process.kill(-leader, signal);
  } catch {
    // already gone or not a group leader
  }
}

async function endedBy(signal) {
  const confined = await provider.confine(
    ["sh", "-c", "sleep 300 & sleep 300 & wait"],
    { mode: "workspace-write", workspaceRoot: workspace }
  );
  expectArgv(confined);
  const child = spawn(confined.argv[0], confined.argv.slice(1), {
    detached: true,
    stdio: "ignore",
  });
  const exited = new Promise((done) => child.once("exit", done));
  const tree = await waitTree(child.pid, 4);
  if (tree.length < 4) {
    fail(`${signal}: expected a shell and two children, saw ${tree.join(",")}`);
  }
  signalTree(child.pid, signal);
  const left = await waitGone(tree);
  if (left.length > 0) {
    fail(`${signal} from the harness left processes: ${left.join(",")}`);
  }
  await Promise.race([exited, new Promise((done) => setTimeout(done, 3_000))]);
  if (alive(child.pid)) fail(`${signal}: the Bubblewrap parent is still alive`);
}

async function diesWithParent() {
  const confined = await provider.confine(
    ["sh", "-c", "sleep 300 & sleep 300 & wait"],
    { mode: "workspace-write", workspaceRoot: workspace }
  );
  expectArgv(confined);
  // The Node parent that plays the harness: it starts Bubblewrap and sleeps.
  const script = [
    `const { spawn } = require("node:child_process");`,
    `const argv = JSON.parse(process.env.PROOF_ARGV);`,
    `const child = spawn(argv[0], argv.slice(1), { stdio: "ignore" });`,
    `process.stdout.write(String(child.pid) + "\\n");`,
    `setInterval(() => {}, 1000);`,
  ].join(" ");
  const parent = spawn(process.execPath, ["-e", script], {
    env: { ...process.env, PROOF_ARGV: JSON.stringify(confined.argv) },
    stdio: ["ignore", "pipe", "ignore"],
  });
  let out = "";
  parent.stdout.on("data", (chunk) => (out += chunk.toString("utf8")));
  const until = Date.now() + 10_000;
  while (Date.now() < until && !/^\d+$/m.test(out.trim())) {
    await new Promise((done) => setTimeout(done, 50));
  }
  const leader = Number(out.trim());
  if (!Number.isFinite(leader) || leader <= 0) fail("the parent harness printed no Bubblewrap pid");
  const tree = await waitTree(leader, 4);
  if (tree.length < 4) fail(`parent death: expected a shell and two children, saw ${tree.join(",")}`);
  process.kill(parent.pid, "SIGKILL");
  await new Promise((done) => parent.once("exit", done));
  const left = await waitGone([leader, ...tree]);
  if (left.length > 0) {
    fail(`a command outlived its parent: ${left.join(",")}`);
  }
}

async function innerShellStopsChild() {
  const innerConfined = await provider.confine(
    [
      "sh",
      "-c",
      'sleep 300 & p=$!; cat /proc/$p/stat >/dev/null || exit 9; kill -TERM "$p" || exit 8; wait "$p"; echo inner-ok',
    ],
    { mode: "workspace-write", workspaceRoot: workspace }
  );
  expectArgv(innerConfined);
  const result = run(innerConfined.argv, 15_000);
  if (result.status !== 0) {
    fail(`the shell inside could not stop its own child: ${result.stderr}`);
  }
  if (!String(result.stdout).includes("inner-ok")) {
    fail(`the shell inside could not stop its own child: ${result.stdout}`);
  }
}

if (mode === "signals") {
  await endedBy("SIGTERM");
  await endedBy("SIGKILL");
  await diesWithParent();
  await innerShellStopsChild();
  process.exit(0);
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
