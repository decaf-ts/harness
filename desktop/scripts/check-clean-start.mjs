#!/usr/bin/env node
/**
 * @module desktop/scripts/check-clean-start
 * @summary Runs the packed desktop server on a clean first start, by hand, as
 * the shell will do it in S2: reads `desktop/runtime.json`, downloads and
 * checks the pinned Node, unpacks it under a temporary folder, copies the pack
 * and installs its packages with the lock and the pinned npm arguments, then
 * starts `desktop/server/start.mjs` in an empty folder under Bubblewrap with
 * the repository and the person's home hidden and no Node on `PATH`.
 *
 * Prints one line `ok - <title>` for each check and exits 1 at the first
 * `not ok`. The checks are C5 (page and first-start plugins), the skills of
 * the active plugins load from the pack, C6 (a saved setting survives and
 * nothing is written outside the folders of door 2), C7 (terminal on the ready
 * `node-pty` binary, answering the arithmetic of a typed command), C8 (the
 * packed server refuses a link-local address written inside an IPv6 address),
 * C14 (end of standard input ends the server and its commands) and C17
 * (version of the harness). The home folder hidden by Bubblewrap is the real
 * `homedir()`; the checkout is hidden too when it lives outside that home.
 */
import { spawn, spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fetchPinned, readRuntimePins } from "./pack.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..", "..");
const CACHE = join(ROOT, "desktop", ".cache");

const DEFAULT_PLUGINS = [
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-open-in-app",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-git",
  "@decaf-ts/harness-core",
  "@decaf-ts/harness-commands",
  "@decaf-ts/harness-skills",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-workspaces",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-chat",
  "@decaf-ts/harness-side-panel",
  "@decaf-ts/harness-agents",
];
const EXTRA_PLUGINS = [
  "@decaf-ts/harness-sandbox-bwrap",
  "@decaf-ts/harness-terminal",
];
const FIRST_START_PLUGINS = [...DEFAULT_PLUGINS, ...EXTRA_PLUGINS];

function fail(message) {
  throw new Error(message);
}

function run(command, args, options = {}) {
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
    ...options,
  });
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout || "")
      .trim()
      .split("\n")
      .slice(-8)
      .join("\n");
    fail(`${command} ${args.join(" ")} failed (status ${result.status}): ${detail}`);
  }
  return result.stdout ?? "";
}

function listFiles(dir, prefix = "") {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const abs = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs, rel));
    else out.push(rel);
  }
  return out;
}

async function fetchJson(port, path, options = {}) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, {
    method: options.method ?? "GET",
    headers:
      options.body !== undefined ? { "content-type": "application/json" } : undefined,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let body;
  try {
    body = text.length ? JSON.parse(text) : undefined;
  } catch {
    body = text;
  }
  return { status: response.status, headers: response.headers, text, body };
}

function startHiddenServer({ runDir, runtimeDir, appDir, hiddenHome, dataRoot, packBwrap }) {
  const workDir = join(dataRoot, "work");
  mkdirSync(workDir, { recursive: true });
  mkdirSync(hiddenHome, { recursive: true });
  const tmp = join(runDir, "tmp");
  mkdirSync(tmp, { recursive: true });
  const node = join(runtimeDir, "bin", "node");
  const startScript = join(appDir, "server", "start.mjs");
  const env = {
    HOME: hiddenHome,
    XDG_DATA_HOME: join(hiddenHome, ".local", "share"),
    XDG_CACHE_HOME: join(hiddenHome, ".cache"),
    XDG_STATE_HOME: join(hiddenHome, ".local", "state"),
    XDG_CONFIG_HOME: join(hiddenHome, ".config"),
    TMPDIR: tmp,
    PATH: "/usr/bin:/bin",
    LANG: "C.UTF-8",
    PERSISTENCE__ROOT: join(dataRoot, "db"),
    SANDBOX_BWRAP__PROGRAM: packBwrap,
  };
  const home = homedir();
  // Hide the person's home and, when the checkout lives elsewhere, the checkout too.
  const hide = [];
  if (home.length > 1 && home !== "/") hide.push("--tmpfs", home);
  if (ROOT !== home && !ROOT.startsWith(`${home}/`) && ROOT.length > 1) {
    hide.push("--tmpfs", ROOT);
  }
  const args = [
    "--ro-bind", "/", "/",
    "--dev-bind", "/dev", "/dev",
    "--proc", "/proc",
    ...hide,
    "--bind", runDir, runDir,
    "--chdir", workDir,
    "--clearenv",
    ...Object.entries(env).flatMap(([key, value]) => ["--setenv", key, value]),
    node,
    startScript,
    "--harness-home-default", join(dataRoot, "home"),
    "--harness-home-record", join(dataRoot, "desktop-home.json"),
  ];
  const child = spawn("/usr/bin/bwrap", args, { stdio: ["pipe", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk) => {
    stderr += chunk.toString("utf8");
  });
  let buffer = "";
  const ready = new Promise((done, reject) => {
    const timer = setTimeout(
      () =>
        reject(
          new Error(
            `server did not print ready within 60 s; stderr: ${stderr.slice(-2000)}`
          )
        ),
      60_000
    );
    child.stdout.on("data", (chunk) => {
      buffer += chunk.toString("utf8");
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
        if (!line) continue;
        let parsed;
        try {
          parsed = JSON.parse(line);
        } catch {
          clearTimeout(timer);
          reject(new Error(`stdout line is not JSON: ${line}`));
          return;
        }
        if (parsed.event === "ready") {
          clearTimeout(timer);
          done(parsed);
          return;
        }
      }
    });
    child.once("exit", (code) => {
      clearTimeout(timer);
      reject(
        new Error(
          `server ended before ready with code ${code}; stderr: ${stderr.slice(-2000)}`
        )
      );
    });
  });
  void ready.catch(() => undefined);
  const exited = new Promise((done) =>
    child.once("exit", (code, signal) => done({ code, signal }))
  );
  const stopByStdin = async () => {
    if (child.exitCode !== null) return { code: child.exitCode, signal: null };
    child.stdin.end();
    return Promise.race([
      exited,
      new Promise((_, reject) =>
        setTimeout(
          () => reject(new Error("server did not end within 20 s of closing its input")),
          20_000
        )
      ),
    ]);
  };
  const kill = () => {
    if (child.exitCode === null) child.kill("SIGKILL");
  };
  return {
    child,
    ready,
    exited,
    stopByStdin,
    kill,
    stderr: () => stderr,
  };
}

async function waitForText(port, path, predicate, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    last = await fetchJson(port, path);
    if (last.status === 200 && predicate(last)) return last;
    await new Promise((done) => setTimeout(done, 150));
  }
  fail(`no expected answer from ${path}: ${JSON.stringify(last)?.slice(0, 500)}`);
}

async function check(title, task) {
  try {
    await task();
    process.stdout.write(`ok - ${title}\n`);
  } catch (error) {
    process.stdout.write(`not ok - ${title}\n`);
    throw error;
  }
}

function activePlugins(answer) {
  const list = Array.isArray(answer.body) ? answer.body : answer.body?.plugins;
  if (!Array.isArray(list)) fail("GET /api/plugins did not answer a list");
  return list;
}

async function main() {
  if (!existsSync("/usr/bin/bwrap")) {
    fail("Bubblewrap is not installed on this computer; cannot hide the repository and home");
  }
  const packResult = spawnSync(process.execPath, [join(HERE, "pack.mjs")], {
    cwd: ROOT,
    encoding: "utf8",
  });
  if (packResult.status !== 0) {
    fail(`pack failed: ${(packResult.stderr || packResult.stdout || "").trim()}`);
  }
  const packInfo = JSON.parse(
    readFileSync(join(ROOT, "desktop", "pack", "pack.json"), "utf8")
  );
  const rootVersion = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"))
    .version;
  const runtime = readRuntimePins(ROOT);
  const tarPath = await fetchPinned(runtime.node, CACHE);

  const runDir = mkdtempSync(join(tmpdir(), "decaf-harness-clean-"));
  const hiddenHome = join(runDir, "home");
  const dataRoot = join(hiddenHome, ".local", "share", "decaf-harness");
  const cacheRoot = join(hiddenHome, ".cache", "decaf-harness");
  const runtimeDir = join(runDir, "runtime");
  const appDir = join(runDir, "app");
  const emptyConfig = join(runDir, "npmrc-empty");
  const launch = () =>
    startHiddenServer({
      runDir,
      runtimeDir,
      appDir,
      hiddenHome,
      dataRoot,
      packBwrap: join(ROOT, "desktop", "pack", "bubblewrap", "bwrap"),
    });

  let server;
  let port = 0;
  try {
    mkdirSync(hiddenHome, { recursive: true });
    mkdirSync(runtimeDir, { recursive: true });
    mkdirSync(appDir, { recursive: true });
    mkdirSync(join(dataRoot, "home"), { recursive: true });
    mkdirSync(join(dataRoot, "db"), { recursive: true });
    mkdirSync(join(dataRoot, "work"), { recursive: true });
    mkdirSync(join(cacheRoot, "npm"), { recursive: true });
    mkdirSync(join(runDir, "tmp"), { recursive: true });
    writeFileSync(emptyConfig, "");

    run("tar", ["-xJf", tarPath, "-C", runtimeDir, "--strip-components=1"]);
    cpSync(join(ROOT, "desktop", "pack"), appDir, { recursive: true });
    const node = join(runtimeDir, "bin", "node");
    const npmCli = join(runtimeDir, "lib", "node_modules", "npm", "bin", "npm-cli.js");
    if (!existsSync(node) || !existsSync(npmCli)) {
      fail("the pinned Node archive did not bring node and npm");
    }
    run(node, [npmCli, ...runtime.npm.ciArgs], {
      cwd: join(appDir, "server"),
      env: {
        HOME: hiddenHome,
        PATH: `${join(runtimeDir, "bin")}:/usr/bin:/bin`,
        TMPDIR: join(runDir, "tmp"),
        npm_config_cache: join(cacheRoot, "npm"),
        npm_config_userconfig: emptyConfig,
        npm_config_fund: "false",
        npm_config_audit: "false",
      },
    });

    server = launch();
    port = (await server.ready).port;

    await check("page and first-start plugins", async () => {
      const page = await fetchJson(port, "/");
      if (page.status !== 200) fail(`GET / answered ${page.status}`);
      if (!String(page.headers.get("content-type") ?? "").includes("text/html")) {
        fail(`GET / is not HTML: ${page.headers.get("content-type")}`);
      }
      if (!page.text.includes("HARNESS_API_BASE_URL")) fail("the page has no API globals");
      const plugins = await fetchJson(port, "/api/plugins");
      if (plugins.status !== 200) fail(`GET /api/plugins answered ${plugins.status}`);
      const list = activePlugins(plugins);
      const enabled = list.filter((item) => item?.enabled === true).map((item) => item.name);
      for (const name of FIRST_START_PLUGINS) {
        if (!enabled.includes(name)) fail(`first-start plugin ${name} is not active`);
      }
      if (enabled.length !== FIRST_START_PLUGINS.length) {
        fail(
          `expected ${FIRST_START_PLUGINS.length} active plugins, got ${enabled.length}: ${enabled.join(", ")}`
        );
      }
    });

    await check("skills of the active plugins load", async () => {
      const plugins = await fetchJson(port, "/api/plugins");
      if (plugins.status !== 200) fail(`GET /api/plugins answered ${plugins.status}`);
      const active = new Set(
        activePlugins(plugins)
          .filter((item) => item?.enabled === true)
          .map((item) => item.name)
      );
      const catalog = await fetchJson(port, "/api/skills");
      if (catalog.status !== 200 || !Array.isArray(catalog.body)) {
        fail(`GET /api/skills answered ${catalog.status}: ${String(catalog.text).slice(0, 200)}`);
      }
      const names = new Set(catalog.body.map((entry) => entry?.name));
      if (!names.has("genui")) {
        fail("GET /api/skills does not list the genui skill of the active genui plugin");
      }
      const loaded = await fetchJson(port, "/api/skills/genui", {
        method: "POST",
        body: {},
      });
      if (
        loaded.status < 200 ||
        loaded.status >= 300 ||
        !String(loaded.body?.content ?? "").trim()
      ) {
        fail(`POST /api/skills/genui answered ${loaded.status}: ${String(loaded.text).slice(0, 200)}`);
      }
      const pluginsRoot = join(appDir, "server", "plugins");
      const walk = (dir) =>
        readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
          entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
        );
      for (const folder of readdirSync(pluginsRoot)) {
        const folderPath = join(pluginsRoot, folder);
        const manifestPath = join(folderPath, "package.json");
        if (!existsSync(manifestPath)) continue;
        const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
        if (!active.has(manifest.name)) continue;
        for (const raw of Array.isArray(manifest.files) ? manifest.files : []) {
          if (typeof raw !== "string" || raw.startsWith("!") || raw.startsWith("lib")) continue;
          if (raw.startsWith("dist")) continue;
          if (!existsSync(join(folderPath, raw))) {
            fail(`plugin ${manifest.name} names ${raw} in its files but the pack lacks it`);
          }
        }
        const skillsDir = join(folderPath, "skills");
        if (!existsSync(skillsDir)) continue;
        for (const file of walk(skillsDir).filter((item) => item.endsWith("/SKILL.md"))) {
          const name = basename(dirname(file));
          if (!names.has(name)) {
            fail(`skill ${name} of plugin ${manifest.name} is missing from /api/skills`);
          }
          const answer = await fetchJson(port, `/api/skills/${name}`, {
            method: "POST",
            body: {},
          });
          if (
            answer.status < 200 ||
            answer.status >= 300 ||
            !String(answer.body?.content ?? "").trim()
          ) {
            fail(
              `POST /api/skills/${name} answered ${answer.status}: ${String(answer.text).slice(0, 200)}`
            );
          }
        }
      }
    });

    await check("a saved setting survives and nothing is written elsewhere", async () => {
      const before = await fetchJson(port, "/api/general-settings");
      if (before.status !== 200) {
        fail(`GET /api/general-settings answered ${before.status}`);
      }
      const saved = await fetchJson(port, "/api/general-settings", {
        method: "PUT",
        body: { sideMenu: "hover" },
      });
      if (saved.status !== 200 || saved.body?.sideMenu !== "hover") {
        fail(
          `PUT /api/general-settings answered ${saved.status}: ${JSON.stringify(saved.body)}`
        );
      }
      const firstExit = await server.stopByStdin();
      if (firstExit.code !== 0) fail(`the server ended with code ${firstExit.code}`);

      server = launch();
      port = (await server.ready).port;
      const after = await fetchJson(port, "/api/general-settings");
      if (after.status !== 200 || after.body?.sideMenu !== "hover") {
        fail(`the saved setting did not survive: ${JSON.stringify(after.body?.sideMenu)}`);
      }
      const allowed = [
        ".local/share/decaf-harness/",
        ".cache/decaf-harness/",
        ".local/state/decaf-harness/",
      ];
      const outside = listFiles(hiddenHome).filter(
        (entry) => !allowed.some((prefix) => entry.startsWith(prefix))
      );
      if (outside.length) {
        fail(`files written outside the folders of door 2: ${outside.slice(0, 10).join(", ")}`);
      }
    });

    await check("version of the harness", async () => {
      if (packInfo.version !== rootVersion) {
        fail(`pack version ${packInfo.version} is not the root version ${rootVersion}`);
      }
      const plugins = await fetchJson(port, "/api/plugins");
      const list = activePlugins(plugins);
      if (list.length === 0) fail("GET /api/plugins answered an empty list");
      for (const item of list) {
        const version = item?.harnessVersion ?? item?.compatibility?.harnessVersion;
        if (version !== rootVersion) {
          fail(
            `plugin ${item?.name ?? "?"} reports harness ${version}, expected ${rootVersion}`
          );
        }
      }
    });

    await check("embedded link-local address refused", async () => {
      for (const host of ["::ffff:a9fe:a9fe", "64:ff9b::a9fe:a9fe"]) {
        const answer = await fetchJson(port, "/api/providers/models", {
          method: "POST",
          body: {
            baseUrl: `http://[${host}]/v1`,
            protocol: "openai-completions",
            apiKey: "probe",
          },
        });
        if (answer.status !== 403) {
          fail(
            `POST /api/providers/models for ${host} answered ${answer.status}: ${JSON.stringify(answer.body)}`
          );
        }
      }
    });

    await check("terminal on the ready binary", async () => {
      const ptyPackage = join(appDir, "server", "node_modules", "node-pty", "package.json");
      if (!existsSync(ptyPackage)) fail("node-pty is not installed in the app folder");
      const ptyVersion = JSON.parse(readFileSync(ptyPackage, "utf8")).version;
      if (ptyVersion !== "1.2.0-beta.19") {
        fail(`node-pty is ${ptyVersion}, expected 1.2.0-beta.19`);
      }
      const opened = await fetchJson(port, "/api/terminal/pty/sessions", {
        method: "POST",
        body: { argv: ["/bin/sh"], rows: 24, cols: 80 },
      });
      if (opened.status < 200 || opened.status >= 300) {
        fail(
          `opening a terminal answered ${opened.status}: ${JSON.stringify(opened.body)}`
        );
      }
      const id = opened.body?.info?.sessionId ?? opened.body?.sessionId;
      if (!id) fail(`the terminal answer carried no session id: ${JSON.stringify(opened.body)}`);
      const wrote = await fetchJson(port, `/api/terminal/pty/sessions/${id}/input`, {
        method: "POST",
        body: { data: "echo $((20+3))", submit: true },
      });
      if (wrote.status < 200 || wrote.status >= 300) {
        fail(`writing to the terminal answered ${wrote.status}`);
      }
      await waitForText(port, `/api/terminal/pty/sessions/${id}/read`, (answer) =>
        /(^|[^0-9])23([^0-9]|$)/.test(String(answer.body?.text ?? ""))
      );
      await fetchJson(port, `/api/terminal/pty/sessions/${id}/close`, {
        method: "POST",
        body: {},
      });
    });

    await check("end of input ends server and commands", async () => {
      const marker = `sleep ${40000 + Math.floor(Math.random() * 10000)}`;
      const opened = await fetchJson(port, "/api/terminal/pty/sessions", {
        method: "POST",
        body: { argv: marker.split(" "), rows: 24, cols: 80 },
      });
      if (opened.status < 200 || opened.status >= 300) {
        fail(`opening the sleeping command answered ${opened.status}`);
      }
      const id = opened.body?.info?.sessionId ?? opened.body?.sessionId;
      const pid = opened.body?.info?.pid;
      if (!id) fail("the sleeping command got no session id");
      await new Promise((done) => setTimeout(done, 300));
      const outcome = await server.stopByStdin();
      if (outcome.code !== 0) fail(`the server ended with code ${outcome.code}`);
      if (typeof pid === "number") {
        let alive = true;
        try {
          process.kill(pid, 0);
        } catch {
          alive = false;
        }
        if (alive) fail(`the command ${marker} (pid ${pid}) is still running`);
      }
      const pgrep = spawnSync("pgrep", ["-f", marker], { encoding: "utf8" });
      if (pgrep.status === 0 && pgrep.stdout.trim().length > 0) {
        fail(`the sleeping command is still listed: ${pgrep.stdout.trim()}`);
      }
    });
  } catch (error) {
    process.stderr.write(`${error?.message ?? String(error)}\n`);
    if (server) process.stderr.write(`server stderr: ${server.stderr().slice(-2000)}\n`);
    process.exitCode = 1;
  } finally {
    if (server) server.kill();
    rmSync(runDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  process.stderr.write(`${error?.message ?? String(error)}\n`);
  process.exitCode = 1;
});
