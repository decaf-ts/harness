/**
 * Exercises `bin/ng-serve.mjs` in an isolated temp repository: `concurrently`,
 * `lsof` and the Chrome binaries are shell stubs on a temp PATH, so the real
 * servers never start and no browser opens.
 */
import { ChildProcess, spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it, expect, afterEach, vi } from "vitest";

const REPO_ROOT = resolve(__dirname, "..", "..", "..");
const SCRIPT_PATH = join(REPO_ROOT, "bin", "ng-serve.mjs");
const TEMPLATE_PATH = join(REPO_ROOT, ".env.template");

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

const holders: ChildProcess[] = [];

afterEach(() => {
  while (holders.length > 0) holders.pop()?.kill("SIGKILL");
});

const CONCURRENTLY_STUB = `#!/bin/sh
{
  for arg in "$@"; do printf 'ARG:%s\\n' "$arg"; done
  printf 'ENV_HARNESS__PORT:%s\\n' "\${HARNESS__PORT:-}"
  printf 'ENV_HARNESS__HOME:%s\\n' "\${HARNESS__HOME:-}"
  printf 'ENV_HARNESS__DEFAULT_HOME:%s\\n' "\${HARNESS__DEFAULT_HOME:-}"
  printf 'ENV_HARNESS__CORS__ORIGINS:%s\\n' "\${HARNESS__CORS__ORIGINS:-}"
} > "$CONCURRENTLY_LOG"
if [ -n "\${CONCURRENTLY_SLEEP:-}" ] && [ "\${CONCURRENTLY_SLEEP}" != "0" ]; then
  /bin/sleep "$CONCURRENTLY_SLEEP"
fi
exit "\${CONCURRENTLY_EXIT:-0}"
`;

const LSOF_STUB = `#!/bin/sh
if [ -f "$LSOF_PID_FILE" ]; then
  read -r pid < "$LSOF_PID_FILE" || true
  printf '%s\\n' "$pid"
fi
`;

const CHROME_STUB = `#!/bin/sh
printf '%s\\n' "$@" > "$CHROME_LOG"
`;

/** Preload for the wrapper: records every `setTimeout` fire and `unref` call. */
const TIMER_PROBE = `const fs = require("node:fs");
const start = Date.now();
const original = globalThis.setTimeout;
globalThis.setTimeout = (callback, ms, ...args) => {
  const timer = original(
    () => {
      fs.appendFileSync(
        process.env.TIMER_LOG,
        \`fired:\${ms}:\${Date.now() - start}\\n\`,
      );
      callback(...args);
    },
    ms,
  );
  const unref = timer.unref;
  timer.unref = () => {
    fs.appendFileSync(process.env.TIMER_LOG, \`unref:\${ms}\\n\`);
    return unref.call(timer);
  };
  return timer;
};
`;

/** One foreign process listening on a contiguous block of ports. */
const BLOCK_HOLDER = `const net = require("node:net");
const ports = process.env.HOLDER_PORTS.split(",").map(Number);
for (const port of ports) {
  const server = net.createServer();
  server.on("error", () => process.exit(1));
  server.listen(port, "127.0.0.1");
}
`;

interface Project {
  dir: string;
  stubs: string;
}

interface PortPair {
  port: number;
  next: number;
}

interface Block {
  pid: number;
  ports: number[];
}

/** Write an executable shell stub. */
function writeStub(directory: string, name: string, content: string): string {
  const path = join(directory, name);
  writeFileSync(path, content, "utf8");
  chmodSync(path, 0o755);
  return path;
}

/**
 * Build a temp repository root: template, `.env.local` with the API port,
 * `src/frontend/angular.json` with the web port, the client environment
 * output dirs (`bin/patch-env.mjs`, `bin/plugin-list.mjs`) and the stubs.
 */
function prepareProject(apiPort: number, webPort: number): Project {
  const dir = mkdtempSync(join(tmpdir(), "ng-serve-test-"));
  for (const output of ["environments", "app/plugins"])
    mkdirSync(join(dir, "src", "frontend", "src", output), { recursive: true });
  copyFileSync(TEMPLATE_PATH, join(dir, ".env.template"));
  writeFileSync(join(dir, ".env.local"), `HARNESS__PORT=${apiPort}\n`, "utf8");
  writeFileSync(
    join(dir, "src", "frontend", "angular.json"),
    JSON.stringify({
      projects: {
        app: {
          architect: {
            serve: { options: { port: webPort, host: "127.0.0.1" } },
          },
        },
      },
    }),
    "utf8",
  );
  const stubs = join(dir, "stubs");
  mkdirSync(stubs, { recursive: true });
  writeStub(stubs, "concurrently", CONCURRENTLY_STUB);
  writeStub(stubs, "lsof", LSOF_STUB);
  return { dir, stubs };
}

/** Run the real script from the temp root with only the stub directory on PATH. */
function runServe(
  project: Project,
  args: string[] = [],
  env: Record<string, string> = {},
) {
  const base = { ...process.env };
  delete base.HARNESS__PORT;
  delete base.HARNESS__HOME;
  delete base.HARNESS__DEFAULT_HOME;
  delete base.HARNESS__CORS__ORIGINS;
  delete base.HARNESS__OPEN_BROWSER;
  base.HOME = join(project.dir, "user");
  return spawnSync(process.execPath, [SCRIPT_PATH, ...args], {
    cwd: project.dir,
    encoding: "utf8",
    timeout: 25000,
    env: {
      ...base,
      PATH: project.stubs,
      CONCURRENTLY_LOG: join(project.dir, "concurrently.log"),
      LSOF_PID_FILE: join(project.dir, "lsof.pid"),
      CHROME_LOG: join(project.dir, "chrome.log"),
      ...env,
    },
  });
}

/** Read the args the fake `concurrently` received. */
function concurrentlyLog(project: Project): string {
  return readFileSync(join(project.dir, "concurrently.log"), "utf8");
}

/** Probe a port with a bind attempt, mirroring the script. */
function isPortFree(port: number): Promise<boolean> {
  return new Promise((resolveProbe) => {
    const server = createServer();
    server.unref();
    server.once("error", () => resolveProbe(false));
    server.listen({ port, host: "127.0.0.1" }, () => {
      server.close(() => resolveProbe(true));
    });
  });
}

/** @param {number} pid - the process to check. @returns {boolean} true while it exists. */
function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Ask the OS for an ephemeral free port. */
function findFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen({ port: 0, host: "127.0.0.1" }, () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolvePort(port));
    });
  });
}

/** Find a free port whose successor is also free (the script scans upward). */
async function findPortPair(): Promise<PortPair> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const port = await findFreePort();
    if (port < 65535 && (await isPortFree(port + 1))) {
      return { port, next: port + 1 };
    }
  }
  throw new Error("could not find a free consecutive port pair");
}

/** Wait until a port is held by the started holder. */
async function waitForOccupied(port: number): Promise<void> {
  for (let waited = 0; waited < 5000; waited += 50) {
    if (!(await isPortFree(port))) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  }
  throw new Error(`holder did not bind port ${port}`);
}

/** Find `size` consecutive free ports for the bounded-scan case. */
async function findFreeBlock(size: number): Promise<number[]> {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const start = 20000 + Math.floor(Math.random() * 30000);
    const run: number[] = [];
    for (let port = start; port < start + 500 && port < 65535; port += 1) {
      if (await isPortFree(port)) {
        run.push(port);
        if (run.length === size) return [...run];
      } else {
        run.length = 0;
      }
    }
  }
  throw new Error(`could not find ${size} consecutive free ports`);
}

/** Wait until every port of the block is bound by the holder. */
async function waitForBlock(pid: number, ports: number[]): Promise<void> {
  for (let waited = 0; waited < 10000; waited += 50) {
    if (!isAlive(pid)) throw new Error("block holder exited");
    let occupied = true;
    for (const port of ports) {
      if (await isPortFree(port)) {
        occupied = false;
        break;
      }
    }
    if (occupied) return;
    await new Promise((resolveWait) => setTimeout(resolveWait, 50));
  }
  throw new Error("block holder did not bind every port");
}

/**
 * Start one foreign process listening on 21 consecutive ports, outside the
 * temp repository so no argument or cwd can name the checkout.
 */
async function startBlockHolder(): Promise<Block> {
  const dir = mkdtempSync(join(tmpdir(), "ng-serve-block-"));
  const script = join(dir, "block-holder.cjs");
  writeFileSync(script, BLOCK_HOLDER, "utf8");
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const ports = await findFreeBlock(21);
    const child = spawn(process.execPath, [script], {
      cwd: dir,
      env: { ...process.env, HOLDER_PORTS: ports.join(",") },
      stdio: "ignore",
    });
    if (!child.pid) throw new Error("block holder failed to start");
    holders.push(child);
    try {
      await waitForBlock(child.pid, ports);
      return { pid: child.pid, ports };
    } catch {
      child.kill("SIGKILL");
    }
  }
  throw new Error("could not start the block holder");
}

/**
 * Start a listener on a port. A repository-owned holder runs a script inside
 * the temp root (its `/proc` cmdline names the root); a foreign holder uses
 * `node -e` with a cwd outside it.
 */
async function startHolder(
  project: Project,
  port: number,
  ownedByRepository: boolean,
): Promise<number> {
  if (ownedByRepository) {
    writeFileSync(
      join(project.dir, "holder.cjs"),
      'require("node:net").createServer().listen(Number(process.env.HOLDER_PORT), "127.0.0.1");\n',
      "utf8",
    );
  }
  const child = ownedByRepository
    ? spawn(process.execPath, [join(project.dir, "holder.cjs")], {
        cwd: project.dir,
        env: { ...process.env, HOLDER_PORT: String(port) },
        stdio: "ignore",
      })
    : spawn(
        process.execPath,
        [
          "-e",
          "require('node:net').createServer().listen(Number(process.env.HOLDER_PORT), '127.0.0.1')",
        ],
        {
          cwd: tmpdir(),
          env: { ...process.env, HOLDER_PORT: String(port) },
          stdio: "ignore",
        },
      );
  if (!child.pid) throw new Error("holder failed to start");
  holders.push(child);
  await waitForOccupied(port);
  return child.pid;
}

describe("ng-serve.mjs", () => {
  it("uses .env.local by default and composes the concurrently command", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("harness: using env file .env.local");
    const log = concurrentlyLog(project);
    expect(log).toContain("ARG:-k");
    expect(log).toContain("ARG:-n");
    expect(log).toContain("ARG:api,web");
    expect(log).toContain(
      `ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:${webPort},http://localhost:${webPort}\n`,
    );
    expect(log).toContain("--env-file-if-exists=.env.local");
    expect(log).toContain("bin/harness.cjs web");
    expect(log).toContain("cd src/frontend && ng serve");
  });

  it("gives the API process the development default harness home without locking it", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain(
      `ENV_HARNESS__DEFAULT_HOME:${join(project.dir, "user", ".decaf-harness-dev")}\n`,
    );
    expect(log).toContain("ENV_HARNESS__HOME:\n");
  });

  it("leaves HARNESS__HOME to the env file when the file sets it", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeFileSync(
      join(project.dir, ".env.local"),
      `HARNESS__PORT=${apiPort}\nHARNESS__HOME=${join(project.dir, "from-file")}\n`,
      "utf8",
    );

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain("ENV_HARNESS__HOME:\n");
    expect(log).not.toContain(`ENV_HARNESS__HOME:${join(project.dir, "from-file")}`);
  });

  it("keeps HARNESS__HOME from the process environment over the development default", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    const configured = join(project.dir, "from-process");

    const result = runServe(project, ["--no-patch"], {
      HARNESS__HOME: configured,
    });

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain(`ENV_HARNESS__HOME:${configured}\n`);
    expect(log).toContain(
      `ENV_HARNESS__DEFAULT_HOME:${join(project.dir, "user", ".decaf-harness-dev")}\n`,
    );
  });

  it("falls back to .env.local when --env names a missing file", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--env", "staging", "--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stderr).toContain(
      "harness: env file .env.staging not found; using .env.local",
    );
    expect(result.stdout).toContain("harness: using env file .env.local");
    expect(concurrentlyLog(project)).toContain(
      "--env-file-if-exists=.env.local",
    );
  });

  it("rejects an invalid --env name with exit 2", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--env", "bad name"]);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--env requires a name");
  });

  it("propagates the concurrently exit code", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--no-patch"], {
      CONCURRENTLY_EXIT: "7",
    });

    expect(result.status).toBe(7);
  });

  it("uses a free port as is", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`harness: port ${apiPort} is free`);
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${apiPort} `);
  });

  it("prefers HARNESS__PORT from the process environment over the env file", async () => {
    const [filePort, envPort, webPort] = [
      await findFreePort(),
      await findFreePort(),
      await findFreePort(),
    ];
    const project = prepareProject(filePort, webPort);

    const result = runServe(project, ["--no-patch"], {
      HARNESS__PORT: String(envPort),
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`harness: port ${envPort} is free`);
    expect(result.stdout).not.toContain(`harness: port ${filePort}`);
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${envPort} `);
  });

  it("merges CORS origins from the env file with the resolved web origins and drops duplicates", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeFileSync(
      join(project.dir, ".env.local"),
      `HARNESS__PORT=${apiPort}\nHARNESS__CORS__ORIGINS= http://127.0.0.1:4220 , http://127.0.0.1:${webPort}, , http://localhost:${webPort} \n`,
      "utf8",
    );

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(concurrentlyLog(project)).toContain(
      `ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:4220,http://127.0.0.1:${webPort},http://localhost:${webPort}\n`,
    );
  });

  it("prefers HARNESS__CORS__ORIGINS from the process environment over the env file", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeFileSync(
      join(project.dir, ".env.local"),
      `HARNESS__PORT=${apiPort}\nHARNESS__CORS__ORIGINS=http://127.0.0.1:4220\n`,
      "utf8",
    );

    const result = runServe(project, ["--no-patch"], {
      HARNESS__CORS__ORIGINS: "http://127.0.0.1:4221",
    });

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain(
      `ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:4221,http://127.0.0.1:${webPort},http://localhost:${webPort}\n`,
    );
    expect(log).not.toContain("4220");
  });

  it("passes a CORS origin with a single quote through the environment without breaking the command", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeFileSync(
      join(project.dir, ".env.local"),
      `HARNESS__PORT=${apiPort}\nHARNESS__CORS__ORIGINS=http://127.0.0.1:4220,http://o'rigin.test\n`,
      "utf8",
    );

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain(
      `ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:4220,http://o'rigin.test,http://127.0.0.1:${webPort},http://localhost:${webPort}\n`,
    );
    expect(log).toContain("bin/harness.cjs web");
  });

  it("kills a repository process holding the port and restarts on it", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    const pid = await startHolder(project, apiPort, true);
    writeFileSync(join(project.dir, "lsof.pid"), String(pid), "utf8");

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `harness: port ${apiPort} was held by this repository's process ${pid}; restarted on it`,
    );
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${apiPort} `);
  });

  it("moves to the next free port when a foreign process holds it", async () => {
    const { port: apiPort, next } = await findPortPair();
    const webPort = await findFreePort();
    const project = prepareProject(apiPort, webPort);
    const pid = await startHolder(project, apiPort, false);
    writeFileSync(join(project.dir, "lsof.pid"), String(pid), "utf8");

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `harness: port ${apiPort} is busy (pid ${pid}, `,
    );
    expect(result.stdout).toContain(`using ${next}`);
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${next} `);
    expect(isAlive(pid)).toBe(true);
  });

  it("waits for a port that is closing and has no owner to name", async () => {
    const { port: webPort } = await findPortPair();
    const project = prepareProject(await findFreePort(), webPort);
    const child = spawn(
      process.execPath,
      [
        "-e",
        "require('node:net').createServer().listen(Number(process.env.HOLDER_PORT), '127.0.0.1'); setTimeout(() => process.exit(0), 2500)",
      ],
      { cwd: tmpdir(), env: { ...process.env, HOLDER_PORT: String(webPort) }, stdio: "ignore" },
    );
    holders.push(child);
    await waitForOccupied(webPort);

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`harness: port ${webPort} was closing; using it`);
    expect(concurrentlyLog(project)).not.toContain("--port");
  });

  it("treats a holder under a sibling <root>-suffix path as foreign", async () => {
    const { port: apiPort, next } = await findPortPair();
    const webPort = await findFreePort();
    const project = prepareProject(apiPort, webPort);
    const sibling = `${project.dir}-other`;
    mkdirSync(sibling, { recursive: true });
    writeFileSync(
      join(sibling, "holder.cjs"),
      'require("node:net").createServer().listen(Number(process.env.HOLDER_PORT), "127.0.0.1");\n',
      "utf8",
    );
    const child = spawn(process.execPath, [join(sibling, "holder.cjs")], {
      cwd: sibling,
      env: { ...process.env, HOLDER_PORT: String(apiPort) },
      stdio: "ignore",
    });
    if (!child.pid) throw new Error("holder failed to start");
    holders.push(child);
    await waitForOccupied(apiPort);
    writeFileSync(join(project.dir, "lsof.pid"), String(child.pid), "utf8");

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `harness: port ${apiPort} is busy (pid ${child.pid}, `,
    );
    expect(result.stdout).toContain(`using ${next}`);
    expect(isAlive(child.pid)).toBe(true);
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${next} `);
  });

  it("exits 3 when the next 20 ports are also unavailable", async () => {
    const block = await startBlockHolder();
    const webPort = await findFreePort();
    const project = prepareProject(block.ports[0], webPort);
    writeFileSync(join(project.dir, "lsof.pid"), String(block.pid), "utf8");

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(3);
    expect(result.stderr).toContain(
      `no free port found in ${block.ports[0] + 1}-${block.ports[0] + 20}`,
    );
    expect(existsSync(join(project.dir, "concurrently.log"))).toBe(false);
    expect(isAlive(block.pid)).toBe(true);
  });

  it("feeds a moved API port to the frontend patch", async () => {
    const { port: apiPort, next } = await findPortPair();
    const webPort = await findFreePort();
    const project = prepareProject(apiPort, webPort);
    const pid = await startHolder(project, apiPort, false);
    writeFileSync(join(project.dir, "lsof.pid"), String(pid), "utf8");

    const result = runServe(project);

    expect(result.status).toBe(0);
    const generated = readFileSync(
      join(project.dir, "src", "frontend", "src", "environments", "environment.ts"),
      "utf8",
    );
    expect(generated).toContain(`host: '127.0.0.1:${next}'`);
    expect(concurrentlyLog(project)).toContain(`HARNESS__PORT=${next} `);
  });

  it("passes --port to ng serve when the web port moves", async () => {
    const apiPort = await findFreePort();
    const { port: webPort, next } = await findPortPair();
    const project = prepareProject(apiPort, webPort);
    const pid = await startHolder(project, webPort, false);
    writeFileSync(join(project.dir, "lsof.pid"), String(pid), "utf8");

    const result = runServe(project, ["--no-patch"]);

    expect(result.status).toBe(0);
    const log = concurrentlyLog(project);
    expect(log).toContain(`cd src/frontend && ng serve --port ${next}`);
    expect(log).toContain(
      `ENV_HARNESS__CORS__ORIGINS:http://127.0.0.1:${next},http://localhost:${next}\n`,
    );
  });

  it("opens the frontend in Chrome after the delay with an unref'ed timer", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    const chrome = writeStub(project.stubs, "google-chrome", CHROME_STUB);
    const probe = join(project.dir, "timer-probe.cjs");
    const timerLog = join(project.dir, "timers.log");
    writeFileSync(probe, TIMER_PROBE, "utf8");

    const result = runServe(project, ["--no-patch"], {
      CONCURRENTLY_SLEEP: "4",
      NODE_OPTIONS: `--require ${probe}`,
      TIMER_LOG: timerLog,
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `harness: opened http://127.0.0.1:${webPort} in ${chrome}`,
    );
    expect(readFileSync(join(project.dir, "chrome.log"), "utf8")).toContain(
      `http://127.0.0.1:${webPort}`,
    );
    const timers = readFileSync(timerLog, "utf8");
    expect(timers).toContain("unref:3000");
    const fired = timers.match(/^fired:3000:(\d+)$/m);
    expect(fired).not.toBeNull();
    expect(Number(fired?.[1])).toBeGreaterThanOrEqual(2900);
  });

  it("logs the manual URL when Chrome is not installed", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);

    const result = runServe(project, ["--no-patch"], {
      CONCURRENTLY_SLEEP: "4",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(
      `harness: chrome not found; open http://127.0.0.1:${webPort} manually`,
    );
    expect(existsSync(join(project.dir, "chrome.log"))).toBe(false);
  });

  it("logs the manual URL and keeps the exit code when the browser cannot start", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeStub(project.stubs, "google-chrome", "#!/nonexistent/interpreter\n");

    const result = runServe(project, ["--no-patch"], {
      CONCURRENTLY_EXIT: "7",
      CONCURRENTLY_SLEEP: "4",
    });

    expect(result.status).toBe(7);
    expect(result.stdout).toContain(
      `harness: chrome not found; open http://127.0.0.1:${webPort} manually`,
    );
    expect(result.stdout).not.toContain("harness: opened");
  });

  /** Stands for `npm`: notes its arguments, writes `environment.ts` as a build would and the outputs. */
  const NPM_STUB = `#!/bin/sh
printf '%s\\n' "$*" >> "$NPM_LOG"
printf 'left by the build' > src/frontend/src/environments/environment.ts
case "$1" in
  --prefix) /bin/touch "$2/dist/index.js" ;;
  *) /bin/touch lib/index.js ;;
esac
# As plain tsc: the output is written, then the build fails or is cut.
if [ "$*" = "$NPM_CUT" ]; then kill -TERM "$PPID"; /bin/sleep 1; fi
if [ "$*" = "$NPM_FAIL" ]; then exit 2; fi
`;

  const HOUR = 3_600_000;

  /** Write a file dated `hours` from now. */
  function dated(project: Project, path: string, hours: number, content = ""): void {
    const file = join(project.dir, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content, "utf8");
    const at = new Date(Date.now() + hours * HOUR);
    utimesSync(file, at, at);
  }

  /**
   * A project with the server, the plugin SDK and the voice plugin, all built after their sources.
   * The list of parts is the real `build:plugins` script.
   */
  async function builtProject(): Promise<Project> {
    const project = prepareProject(await findFreePort(), await findFreePort());
    writeStub(project.stubs, "npm", NPM_STUB);
    const { scripts } = JSON.parse(readFileSync(join(REPO_ROOT, "package.json"), "utf8"));
    dated(project, "package.json", -2, JSON.stringify({ main: "./lib/index.js", scripts }));
    for (const source of ["src/shared/a.ts", "src/backend/a.ts"]) dated(project, source, -2);
    dated(project, "lib/index.js", -1);
    for (const part of ["harness-plugin-sdk", "plugins/voice"]) {
      dated(project, `${part}/package.json`, -2, JSON.stringify({ main: "./dist/index.js" }));
      dated(project, `${part}/src/index.ts`, -2);
      dated(project, `${part}/dist/index.js`, -1);
    }
    return project;
  }

  const builds = (project: Project): string[] => {
    const log = join(project.dir, "npm.log");
    return existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [];
  };
  const serve = (project: Project, args: string[] = [], env: Record<string, string> = {}) => {
    writeFileSync(join(project.dir, "npm.log"), "");
    return runServe(project, args, { NPM_LOG: join(project.dir, "npm.log"), ...env });
  };
  const environmentOf = (project: Project): string =>
    readFileSync(join(project.dir, "src", "frontend", "src", "environments", "environment.ts"), "utf8");

  it("S8 builds what is older than its source", async () => {
    const project = await builtProject();
    const built = (): string[] => {
      const result = serve(project);
      expect(result.status).toBe(0);
      return builds(project).filter(Boolean);
    };
    const sdk = "--prefix harness-plugin-sdk run build";
    const server = "run build";
    const voice = "--prefix plugins/voice run build";

    expect(built()).toEqual([]);
    for (const path of ["plugins/voice/src/ui/a.ts", "plugins/voice/src/a.spec.ts", "src/backend/a.test.ts", "src/shared/README.md", "plugins/voice/tests/a.test.ts"]) {
      dated(project, path, 1);
    }
    expect(built()).toEqual([]);

    // Two outputs, one of them older than the source: built.
    dated(project, "plugins/voice/package.json", -2, JSON.stringify({ main: "./dist/index.js", types: "./dist/index.d.ts" }));
    dated(project, "plugins/voice/dist/index.d.ts", -3);
    expect(built()).toEqual([voice]);
    rmSync(join(project.dir, "plugins/voice/dist/index.d.ts"));
    dated(project, "plugins/voice/package.json", -2, JSON.stringify({ main: "./dist/index.js" }));
    dated(project, "plugins/voice/dist/index.js", -1);

    dated(project, "src/backend/a.ts", -0.5);
    const result = serve(project);
    expect(result.stdout).toContain("harness: building the server");
    expect(builds(project)).toEqual([server]);
    expect(built()).toEqual([]);

    dated(project, "src/backend/a.ts", -2);
    dated(project, "plugins/voice/package.json", -0.5, JSON.stringify({ main: "./dist/index.js" }));
    expect(built()).toEqual([voice]);

    // Missing builds: the SDK, then the server, then the plugin.
    for (const path of ["harness-plugin-sdk/dist/index.js", "lib/index.js", "plugins/voice/dist/index.js"]) {
      rmSync(join(project.dir, path));
    }
    expect(built()).toEqual([sdk, server, voice]);
  });

  it("S9 does not start on a build that failed", async () => {
    const project = await builtProject();
    dated(project, "src/shared/a.ts", -0.5);
    dated(project, "plugins/voice/src/index.ts", -0.5);

    const failed = serve(project, [], { NPM_FAIL: "run build" });
    expect(failed.status).not.toBe(0);
    expect(failed.stderr).toContain("the build of the server failed");
    expect(builds(project)).toEqual(["run build"]);
    expect(existsSync(join(project.dir, "concurrently.log"))).toBe(false);

    // The output the failed build wrote does not count: built again, failed again.
    const again = serve(project, [], { NPM_FAIL: "run build" });
    expect(again.status).not.toBe(0);
    expect(builds(project)).toEqual(["run build"]);
    expect(existsSync(join(project.dir, "concurrently.log"))).toBe(false);

    const skipped = serve(project, ["--no-build"]);
    expect(skipped.status).toBe(0);
    expect(builds(project).filter(Boolean)).toEqual([]);

    // Without the patch the file is what it was; with it, what the start writes.
    const environment = join(project.dir, "src", "frontend", "src", "environments", "environment.ts");
    writeFileSync(environment, "before the build");
    expect(serve(project, ["--no-patch"]).status).toBe(0);
    expect(environmentOf(project)).toBe("before the build");
    dated(project, "lib/index.js", -1);
    expect(serve(project).status).toBe(0);
    expect(environmentOf(project)).toContain("LoggedEnvironment.accumulate");
  });

  it("S9 puts environment.ts back and builds again after a cut", async () => {
    const project = await builtProject();
    dated(project, "src/shared/a.ts", -0.5);
    const environment = join(project.dir, "src", "frontend", "src", "environments", "environment.ts");
    writeFileSync(environment, "before the build");

    const cut = serve(project, [], { NPM_CUT: "run build" });
    expect(cut.status).not.toBe(0);
    expect(cut.stderr).toContain("the build of the server was cut");
    expect(environmentOf(project)).toBe("before the build");
    expect(existsSync(join(project.dir, "concurrently.log"))).toBe(false);

    expect(serve(project, ["--no-patch"]).status).toBe(0);
    expect(builds(project)).toEqual(["run build"]);
  });

  it("skips Chrome when HARNESS__OPEN_BROWSER is false", async () => {
    const [apiPort, webPort] = [await findFreePort(), await findFreePort()];
    const project = prepareProject(apiPort, webPort);
    writeStub(project.stubs, "google-chrome", CHROME_STUB);

    const result = runServe(project, ["--no-patch"], {
      CONCURRENTLY_SLEEP: "4",
      HARNESS__OPEN_BROWSER: "false",
    });

    expect(result.status).toBe(0);
    expect(result.stdout).not.toContain("harness: opened");
    expect(existsSync(join(project.dir, "chrome.log"))).toBe(false);
  });
});
