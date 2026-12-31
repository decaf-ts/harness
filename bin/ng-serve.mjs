#!/usr/bin/env node
/**
 * Development entry point: resolve usable ports, regenerate the frontend
 * environment, start the API and Angular dev servers together, and open the
 * frontend in Chrome.
 *
 * Steps:
 * 1. Select the env file: `--env <name>` picks `.env.<name>` at the repository
 *    root, falling back to `.env.local` with a warning when that file is
 *    absent; with no flag the default is `.env.local`. A missing `.env.local`
 *    is left to `bin/patch-env.mjs`, which then uses the template defaults.
 * 2. Build what is missing or older than its source (`bin/stale-builds.mjs`: the
 *    plugin SDK, the server, then each plugin), naming each part; a failed build
 *    exits 1 and starts nothing. `environment.ts` is put back after each build.
 *    A build that failed or was cut (SIGINT, SIGTERM) leaves its outputs dated 0,
 *    so the next start builds that part again.
 *    Skipped with `--no-build`.
 * 3. Resolve the API port (`HARNESS__PORT` from the environment or the loaded
 *    env file, default 3080) and the web dev-server port
 *    (`src/frontend/angular.json` serve port, default 4210). A free port is used
 *    as is; a port held by a process started from this repository is
 *    terminated and reused; a foreign holder moves the service to the next
 *    free port within 20. Every decision is logged, and no free port exits 3.
 * 4. Apply the frontend environment patch from the selected file, with the
 *    resolved API port (skipped with `--no-patch`), write the list of the
 *    client plugins (`bin/plugin-list.mjs`), and write the trimmed icon sprite
 *    through `npm run icons:sprite` when the installed decaf CLI is present
 *    (otherwise logs that it was skipped); a failed sprite exits 1 and starts
 *    nothing.
 * 5. Remove the Angular build cache (`src/frontend/.angular`, and a root
 *    `.angular` when present) so a library re-synced under an unchanged
 *    version is never served from a stale cache; skipped with `--keep-cache`.
 *    A removal failure only logs a warning.
 * 6. Spawn the `concurrently` command, loading the same env file in the API
 *    process, forwarding SIGINT/SIGTERM/SIGHUP, and exiting with the child's code.
 *    `HARNESS__CORS__ORIGINS` is merged from the process environment (which
 *    wins over the env file) and the resolved loopback web origins, and passed
 *    through the child environment rather than the shell command.
 * 7. Three seconds after spawning, open the frontend URL in the first Chrome
 *    binary found on PATH; `HARNESS__OPEN_BROWSER` set to `false`, `0`, `no` or
 *    `off` skips it. The timer never delays the servers, and a browser that
 *    fails to start only logs the manual URL.
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  accessSync,
  constants,
  existsSync,
  readFileSync,
  readlinkSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { delimiter, isAbsolute, join, resolve, sep } from "node:path";

import devHome from "./dev-home.cjs";
import { main as patchEnv, parseEnvFile } from "./patch-env.mjs";
import { main as writePluginList } from "./plugin-list.mjs";
import { buildParts, isStale } from "./stale-builds.mjs";

const { devHarnessHome } = devHome;

const root = process.cwd();
const args = process.argv.slice(2);

const DEFAULT_API_PORT = 3080;
const DEFAULT_WEB_PORT = 4210;
const PORT_SCAN_RANGE = 20;
const CHROME_CANDIDATES = [
  "google-chrome",
  "google-chrome-stable",
  "google-chrome-beta",
  "chromium",
  "chromium-browser",
];

/** Resolve after the given delay. @param {number} ms - milliseconds to wait. */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Probe whether a TCP port can be bound on the loopback interface.
 * @param {number} port - the port to probe.
 * @returns {Promise<boolean>} true when nothing is listening on it.
 */
function isPortFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen({ port, host: "127.0.0.1" }, () => {
      server.close(() => resolve(true));
    });
  });
}

/**
 * Find the PID listening on a port through `lsof` or `ss`. Both tools are
 * owner-identification only; the free/busy decision always comes from the bind
 * probe. Missing tools yield null, which callers treat as a foreign owner.
 * @param {number} port - the port to identify.
 * @returns {number | null} the listening PID, or null when unknown.
 */
function findListenerPid(port) {
  if (process.platform !== "linux") return null;
  try {
    const output = execFileSync(
      "lsof",
      ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"],
      { encoding: "utf8" },
    );
    const pid = output
      .split(/\s+/)
      .map(Number)
      .find((value) => Number.isInteger(value) && value > 0);
    if (pid) return pid;
  } catch {
    // lsof absent or no match; try ss below.
  }
  try {
    const output = execFileSync("ss", ["-ltnp", `sport = :${port}`], {
      encoding: "utf8",
    });
    const match = output.match(/pid=(\d+)/);
    if (match) return Number(match[1]);
  } catch {
    // ss absent or no match; the owner stays unknown.
  }
  return null;
}

/**
 * Read a process command line from `/proc`, collapsed to one line.
 * @param {number} pid - the process to inspect.
 * @returns {string} the command line, or `unknown command` when unreadable.
 */
function processCommand(pid) {
  try {
    const command = readFileSync(`/proc/${pid}/cmdline`, "utf8")
      .split("\0")
      .filter(Boolean)
      .join(" ")
      .trim();
    if (command) return command;
  } catch {
    // Process gone or /proc unavailable; fall through.
  }
  return "unknown command";
}

/**
 * Describe a port owner for the busy log line.
 * @param {number | null} pid - the listening PID, or null when unknown.
 * @returns {string} `pid <pid>, <command>` or the unidentified-owner text.
 */
function describeOwner(pid) {
  if (!pid) return "pid unknown, owner could not be identified";
  const command = processCommand(pid);
  return `pid ${pid}, ${command.length > 100 ? `${command.slice(0, 97)}...` : command}`;
}

/**
 * Decide whether a listening PID belongs to this repository. Ownership needs a
 * real path boundary: a command-line argument is the repository root or a path
 * inside it (a sibling like `<root>-other` stays foreign). Otherwise the
 * process must run this checkout's `bin/harness.cjs` or Angular `ng serve` from
 * a working directory inside the repository, with the executable resolved
 * against that directory so an unrelated command line cannot claim ownership.
 * @param {number} pid - the listening PID.
 * @returns {boolean} true when the process was started from this repository.
 */
function isRepositoryProcess(pid) {
  try {
    const argv = readFileSync(`/proc/${pid}/cmdline`, "utf8")
      .split("\0")
      .filter(Boolean);
    const insideRoot = (value) =>
      value === root || value.startsWith(`${root}${sep}`);
    if (argv.some(insideRoot)) return true;
    const cwd = readlinkSync(`/proc/${pid}/cwd`);
    if (!insideRoot(cwd)) return false;
    const programs = argv.map((token) =>
      isAbsolute(token) ? token : resolve(cwd, token),
    );
    if (programs.includes(join(root, "bin", "harness.cjs"))) return true;
    const ng = argv.findIndex((token) => /(^|[\\/])ng(?:\.js)?$/.test(token));
    return ng !== -1 && argv.slice(ng + 1).includes("serve");
  } catch {
    return false;
  }
}

/** @param {number} pid - the process to check. @returns {boolean} true while it exists. */
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/**
 * Terminate a repository-owned process: SIGTERM, wait up to 5 s, then SIGKILL.
 * @param {number} pid - the process to terminate.
 * @returns {Promise<void>} resolves once the process is gone or SIGKILL was sent.
 */
async function terminate(pid) {
  if (!isAlive(pid)) return;
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }
  for (let waited = 0; waited < 5000; waited += 100) {
    if (!isAlive(pid)) return;
    await delay(100);
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    return;
  }
  for (let waited = 0; waited < 1000 && isAlive(pid); waited += 100) {
    await delay(100);
  }
}

/**
 * Wait for a port to become bindable.
 * @param {number} port - the port to wait on.
 * @param {number} timeoutMs - the maximum wait.
 * @returns {Promise<boolean>} true when the port is free before the timeout.
 */
async function waitForFree(port, timeoutMs) {
  for (let waited = 0; waited < timeoutMs; waited += 100) {
    if (await isPortFree(port)) return true;
    await delay(100);
  }
  return isPortFree(port);
}

/**
 * Resolve a usable port: free, restart this repository's process, or scan
 * upward for a foreign-held port. Logs every decision; exits 3 when the next
 * 20 ports are also unavailable.
 * @param {number} requested - the configured port.
 * @returns {Promise<number>} the port to use.
 */
async function resolvePort(requested) {
  if (await isPortFree(requested)) {
    console.log(`harness: port ${requested} is free`);
    return requested;
  }
  const pid = findListenerPid(requested);
  if (pid && isRepositoryProcess(pid)) {
    await terminate(pid);
    if (await waitForFree(requested, 5000)) {
      console.log(
        `harness: port ${requested} was held by this repository's process ${pid}; restarted on it`,
      );
      return requested;
    }
  } else if (!pid || !isAlive(pid)) {
    // Ending the old API also ends its page server, whose port may still be closing here.
    if (await waitForFree(requested, 5000)) {
      console.log(`harness: port ${requested} was closing; using it`);
      return requested;
    }
  }
  const owner = describeOwner(pid);
  for (
    let candidate = requested + 1;
    candidate <= requested + PORT_SCAN_RANGE;
    candidate += 1
  ) {
    if (await isPortFree(candidate)) {
      console.log(
        `harness: port ${requested} is busy (${owner}); using ${candidate}`,
      );
      return candidate;
    }
  }
  console.error(
    `harness: port ${requested} is busy (${owner}); no free port found in ${requested + 1}-${requested + PORT_SCAN_RANGE}`,
  );
  process.exit(3);
}

/**
 * Validate an env-file port value.
 * @param {string | undefined} value - the raw value.
 * @param {number} fallback - the port used when the value is absent or invalid.
 * @returns {number} the port to resolve.
 */
function portValue(value, fallback) {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : fallback;
}

/**
 * Read the Angular dev-server port from `src/frontend/angular.json`.
 * @returns {number} the first `serve` port found, or 4210.
 */
function angularServePort() {
  try {
    const config = JSON.parse(
      readFileSync(join(root, "src", "frontend", "angular.json"), "utf8"),
    );
    for (const project of Object.values(config.projects ?? {})) {
      const serve = project?.architect?.serve ?? project?.targets?.serve;
      const port = serve?.options?.port;
      if (Number.isInteger(port) && port > 0 && port < 65536) return port;
    }
  } catch {
    // Missing or invalid angular.json; use the documented default.
  }
  return DEFAULT_WEB_PORT;
}

/**
 * Build the `HARNESS__CORS__ORIGINS` allowlist for the API process. The
 * process environment wins over the env file; origins are trimmed, empty
 * entries dropped, and the resolved loopback web origins appended without
 * duplicates.
 * @param {Record<string, string>} fileValues - values parsed from the env file.
 * @param {number} webPort - the resolved web dev-server port.
 * @returns {string} the comma-separated origin allowlist.
 */
function corsOrigins(fileValues, webPort) {
  const configured =
    process.env.HARNESS__CORS__ORIGINS ?? fileValues.HARNESS__CORS__ORIGINS ?? "";
  return [
    ...new Set(
      [
        ...configured
          .split(",")
          .map((origin) => origin.trim())
          .filter(Boolean),
        `http://127.0.0.1:${webPort}`,
        `http://localhost:${webPort}`,
      ],
    ),
  ].join(",");
}

/**
 * Find an executable on PATH.
 * @param {string} name - the binary name.
 * @returns {string | null} the absolute path, or null when absent.
 */
function findOnPath(name) {
  for (const directory of (process.env.PATH ?? "").split(delimiter)) {
    if (!directory) continue;
    const candidate = join(directory, name);
    try {
      accessSync(candidate, constants.X_OK);
      return candidate;
    } catch {
      // Not here; keep scanning.
    }
  }
  return null;
}

/**
 * Read `HARNESS__OPEN_BROWSER` (process environment wins over the env file).
 * @param {Record<string, string>} fileValues - values parsed from the env file.
 * @returns {boolean} false only for the explicit `false`, `0`, `no` or `off`
 * values, compared case-insensitively.
 */
function browserEnabled(fileValues) {
  const value =
    process.env.HARNESS__OPEN_BROWSER ?? fileValues.HARNESS__OPEN_BROWSER;
  if (value === undefined || value === "") return true;
  return !["0", "false", "no", "off"].includes(String(value).toLowerCase());
}

/**
 * Open the frontend URL in the first Chrome binary found, or log the manual
 * URL when none is installed or the executable cannot start. The spawn error
 * arrives as an event, so the listener handles it without touching the server
 * process; `opened` is logged only once the child actually spawned.
 * @param {number} webPort - the resolved web dev-server port.
 * @param {Record<string, string>} fileValues - values parsed from the env file.
 * @returns {void}
 */
function openBrowser(webPort, fileValues) {
  if (!browserEnabled(fileValues)) return;
  const url = `http://127.0.0.1:${webPort}`;
  const binary = CHROME_CANDIDATES.map(findOnPath).find(Boolean);
  const manual = () =>
    console.log(`harness: chrome not found; open ${url} manually`);
  if (!binary) {
    manual();
    return;
  }
  try {
    const child = spawn(binary, [url], { detached: true, stdio: "ignore" });
    child.on("error", manual);
    child.on("spawn", () => {
      console.log(`harness: opened ${url} in ${binary}`);
    });
    child.unref();
  } catch {
    manual();
  }
}

/**
 * Remove the Angular build cache folders. Never throws: a failure is a warning.
 * @param {string[]} directories - absolute cache folders to remove when present.
 * @returns {void}
 */
function clearAngularCache(directories) {
  for (const directory of directories) {
    if (!existsSync(directory)) continue;
    try {
      rmSync(directory, { recursive: true, force: true });
      console.log(`harness: removed Angular cache ${directory}`);
    } catch (error) {
      console.warn(
        `harness: could not remove Angular cache ${directory}: ${error.message}`,
      );
    }
  }
}

/**
 * Build each part whose build is missing or old. The build of the server patches `environment.ts`
 * with its own values, so the file is put back however the build ends. A build that failed or was
 * cut by SIGINT or SIGTERM dates the outputs of the part 0, as `tsc` writes them even when it
 * fails: the next start builds it again. A failure or a cut exits 1.
 * @returns {Promise<void>}
 */
async function buildStale() {
  const environment = join(root, "src", "frontend", "src", "environments", "environment.ts");
  let cut = false;
  // The listeners keep this process alive on a cut, so it can clean up after the build.
  const onSignal = () => (cut = true);
  const signals = ["SIGINT", "SIGTERM"];
  for (const signal of signals) process.on(signal, onSignal);
  for (const part of buildParts(root)) {
    if (!isStale(part)) continue;
    console.log(`harness: building ${part.name} (missing or older than its source)`);
    const saved = existsSync(environment) ? readFileSync(environment) : null;
    const child = spawn("npm", part.args, { cwd: root, stdio: "inherit" });
    // A signal sent to this process only still has to end the build.
    const forward = (signal) => child.kill(signal);
    for (const signal of signals) process.on(signal, forward);
    const status = await new Promise((done) => {
      child.on("error", () => done(1));
      child.on("close", done);
    });
    for (const signal of signals) process.off(signal, forward);
    if (saved) writeFileSync(environment, saved);
    if (status !== 0 || cut) {
      for (const output of part.outputs) if (existsSync(output)) utimesSync(output, 0, 0);
      console.error(`harness: the build of ${part.name} ${cut ? "was cut" : "failed"}; nothing was started`);
      process.exit(1);
    }
  }
  for (const signal of signals) process.off(signal, onSignal);
}

let skipBuild = false;
let skipPatch = false;
let keepCache = false;
let envName;

for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--no-build") {
    skipBuild = true;
  } else if (arg === "--no-patch") {
    skipPatch = true;
  } else if (arg === "--keep-cache") {
    keepCache = true;
  } else if (arg === "--env") {
    envName = args[index + 1];
    index += 1;
    if (!envName || !/^[A-Za-z0-9_.-]+$/.test(envName)) {
      console.error("harness: --env requires a name (letters, digits, . _ -)");
      process.exit(2);
    }
  }
}

let envFile = envName ? `.env.${envName}` : ".env.local";
if (!existsSync(join(root, envFile))) {
  if (envName) {
    console.error(`harness: env file ${envFile} not found; using .env.local`);
    envFile = ".env.local";
  }
}

console.log(`harness: using env file ${envFile}`);

/**
 * Build what is old, resolve both ports, patch the frontend environment, and start the servers.
 * @returns {Promise<void>}
 */
async function main() {
  // First: a failed build must not cost the server that is running.
  if (!skipBuild) await buildStale();

  const envPath = join(root, envFile);
  const fileValues = existsSync(envPath)
    ? parseEnvFile(readFileSync(envPath, "utf8"))
    : {};

  const apiPort = await resolvePort(
    portValue(
      process.env.HARNESS__PORT ?? fileValues.HARNESS__PORT,
      DEFAULT_API_PORT,
    ),
  );
  const configuredWebPort = angularServePort();
  const webPort = await resolvePort(configuredWebPort);

  if (!skipPatch) {
    patchEnv(envFile, { HARNESS__PORT: String(apiPort) });
  }
  writePluginList();
  if (existsSync(join(root, "node_modules", ".bin", "decaf"))) {
    const sprite = spawnSync("npm", ["run", "icons:sprite"], { cwd: root, stdio: "inherit" });
    if (sprite.error || sprite.status !== 0) {
      console.error(
        `harness: icons sprite failed${sprite.error ? `: ${sprite.error.message}` : ""}`,
      );
      process.exit(sprite.status || 1);
    }
  } else {
    console.log("harness: icons sprite skipped (decaf CLI not installed)");
  }

  if (!keepCache) {
    clearAngularCache([
      join(root, "src", "frontend", ".angular"),
      join(root, ".angular"),
    ]);
  }

  const apiCommand = `HARNESS__PORT=${apiPort} node --env-file-if-exists=${envFile} bin/harness.cjs web`;
  const webCommand = `cd src/frontend && ng serve${webPort === configuredWebPort ? "" : ` --port ${webPort}`}`;
  // `exec`: a signal has to reach concurrently, not a shell that ends and leaves it.
  const exec = process.platform === "win32" ? "" : "exec ";
  const command = `${exec}concurrently -k -n api,web "${apiCommand}" "${webCommand}"`;

  const childEnv = {
    ...process.env,
    HARNESS__CORS__ORIGINS: corsOrigins(fileValues, webPort),
  };
  // The env file is loaded by Node into the API process, and process values
  // win over it there: set the development default folder only when neither
  // names one. `HARNESS__HOME` still wins over it and locks the folder.
  if (
    !process.env.HARNESS__DEFAULT_HOME?.trim() &&
    !fileValues.HARNESS__DEFAULT_HOME?.trim()
  ) {
    childEnv.HARNESS__DEFAULT_HOME = devHarnessHome();
  }

  const child = spawn(command, {
    shell: true,
    stdio: "inherit",
    env: childEnv,
  });

  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
    process.on(signal, () => child.kill(signal));
  }
  // npm passes a SIGTERM to its shell only, which ends without telling this process.
  if (process.env.npm_lifecycle_event) {
    const parent = process.ppid;
    const orphaned = setInterval(() => {
      if (process.ppid === parent) return;
      clearInterval(orphaned);
      child.kill("SIGTERM");
    }, 250);
    orphaned.unref();
  }

  child.on("error", (error) => {
    console.error(`harness: failed to start concurrently: ${error.message}`);
    process.exit(1);
  });

  child.on("exit", (code) => process.exit(code ?? 1));

  const browserTimer = setTimeout(() => openBrowser(webPort, fileValues), 3000);
  browserTimer.unref();
}

main().catch((error) => {
  console.error(`harness: ${error.message}`);
  process.exit(1);
});
