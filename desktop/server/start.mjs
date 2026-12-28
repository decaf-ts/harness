#!/usr/bin/env node
/**
 * Desktop server entry: boots the harness from the packed (or repository)
 * server build, opens the local page on the first free port of 17480 to 17489
 * and prints one `ready` line with the port it really bound.
 *
 * Standard output carries only the JSON lines the shell reads (`ready` and
 * `settings`); log output goes to standard error. A failed read of the desktop
 * settings is logged and sends no `settings` line, so the shell keeps the
 * start-with-computer state of the person. The end of standard input means
 * close: the process sends itself `SIGTERM`, which `closeOnSignal` turns into
 * an orderly shutdown of turns, commands and the server, and ends with code 0.
 *
 * The shell gives the app's own default global folder and its own record file
 * with `--harness-home-default <path>` and `--harness-home-record <path>`;
 * both travel to the server's home owner as start options.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));

function argument(name) {
  const index = process.argv.indexOf(name);
  if (index < 0 || index + 1 >= process.argv.length) return undefined;
  const value = process.argv[index + 1];
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

const defaultHome = argument("--harness-home-default");
const homeRecord = argument("--harness-home-record");
const harnessHome = {
  ...(defaultHome ? { defaultHome } : {}),
  ...(homeRecord ? { configFile: homeRecord } : {}),
};

// A closed reader (the app died or was killed) must never end the server
// before its orderly stop runs: swallow stream errors and stop writing once
// the pipe is gone.
function guardedWriter(stream) {
  let broken = false;
  stream.on("error", () => {
    broken = true;
  });
  return (text) => {
    if (broken) return;
    try {
      stream.write(text);
    } catch {
      broken = true;
    }
  };
}
const writeOut = guardedWriter(process.stdout);
const writeErr = guardedWriter(process.stderr);
const logLine = (...args) => writeErr(`${format(...args)}\n`);

// Everything except the JSON lines is log, and log goes to standard error.
console.error = logLine;
for (const method of ["log", "info", "debug", "warn", "trace"]) {
  console[method] = logLine;
}

const SANDBOX_PLUGIN = "@decaf-ts/harness-sandbox-bwrap";
const TERMINAL_PLUGIN = "@decaf-ts/harness-terminal";

function firstExisting(candidates) {
  return candidates.find((candidate) => existsSync(candidate));
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return undefined;
  }
}

const serverModule = firstExisting([
  join(here, "lib", "esm", "backend", "server", "index.js"),
  resolve(here, "..", "..", "lib", "esm", "backend", "server", "index.js"),
]);
const pluginsRoot = firstExisting([
  join(here, "plugins"),
  resolve(here, "..", "..", "plugins"),
]);
const clientRoot = firstExisting([
  join(here, "..", "client", "index.html"),
  resolve(here, "..", "..", "build", "client", "browser", "index.html"),
]);
const pack = readJson(join(here, "..", "pack.json"));
const rootPackage = readJson(resolve(here, "..", "..", "package.json"));

if (!serverModule) {
  console.error("The compiled harness server is missing from the desktop server folder");
  process.exit(1);
}
if (!process.env.HARNESS__REMOTE__CLIENT_ROOT) {
  process.env.HARNESS__REMOTE__CLIENT_ROOT = clientRoot
    ? dirname(clientRoot)
    : resolve(here, "..", "client");
}

const { startHarnessServer, closeOnSignal, DEFAULT_ENABLED_PLUGINS } =
  await import(pathToFileURL(serverModule).href);

const version =
  (typeof pack?.version === "string" && pack.version) ||
  (typeof rootPackage?.version === "string" && rootPackage.version) ||
  "0.0.0";

let server;
try {
  server = await startHarnessServer({
    port: 0,
    host: "127.0.0.1",
    localPage: true,
    harnessVersion: version,
    enabledPlugins: [...DEFAULT_ENABLED_PLUGINS, SANDBOX_PLUGIN, TERMINAL_PLUGIN],
    ...(pluginsRoot ? { pluginSourceRoots: [pluginsRoot] } : {}),
    ...(Object.keys(harnessHome).length ? { harnessHome } : {}),
  });
} catch (error) {
  if (error && typeof error === "object" && typeof error.reason === "string") {
    console.error(`[${error.reason}] ${error.message ?? String(error)}`);
  } else {
    console.error(error?.message ?? String(error));
  }
  process.exit(1);
}

const closing = closeOnSignal(server, (line) => console.error(line));
process.stdin.resume();
let closingInput = false;
const closeOnInputEnd = () => {
  if (closingInput) return;
  closingInput = true;
  // Criterion 12: after standard input ends the server has 20 s to stop its
  // turns, its commands and itself; then it ends and the exit handler kills
  // what its commands left.
  setTimeout(() => {
    console.error("The server did not stop within 20 s; ending it");
    process.exit(0);
  }, 20_000);
  process.kill(process.pid, "SIGTERM");
};
process.stdin.on("end", closeOnInputEnd);
process.stdin.on("close", closeOnInputEnd);
writeOut(`${JSON.stringify({ event: "ready", port: server.port })}\n`);
// The desktop choices go to the shell as a `settings` line now and after every save.
let Service;
try {
  ({ Service } = await import("@decaf-ts/core"));
  const generalSettings = Service.get("harness-general-settings");
  await generalSettings.attachDesktopSettings(({ closeToTray, startWithComputer }) => {
    writeOut(`${JSON.stringify({ event: "settings", closeToTray, startWithComputer })}\n`);
  });
} catch (error) {
  // The window is already open: a failed settings read only goes to the log and
  // sends no `settings` line, so the shell keeps its own start-with-computer state.
  console.error(`Could not read the desktop settings: ${error?.message ?? String(error)}`);
}
// Criterion 39: the isolation line is written at start, also when no page asks.
try {
  if (!Service) ({ Service } = await import("@decaf-ts/core"));
  const isolation = Service.get("harness-desktop-isolation");
  if (isolation && typeof isolation.isolated === "function") await isolation.isolated();
} catch (error) {
  console.error(`Could not check the desktop isolation: ${error?.message ?? String(error)}`);
}
await closing;
