#!/usr/bin/env node
/**
 * Desktop server entry: boots the harness from the packed (or repository)
 * server build, opens the local page on the first free port of 17480 to 17489
 * and prints one `ready` line with the port it really bound.
 *
 * Standard output carries only the JSON lines the shell reads (`ready`,
 * `settings` and `voice`); log output goes to standard error. A failed read of the desktop
 * settings is logged and sends no `settings` line, so the shell keeps the
 * start-with-computer state of the person. The end of standard input means
 * close: the process sends itself `SIGTERM`, which `closeOnSignal` turns into
 * an orderly shutdown of turns, commands and the server, and ends with code 0.
 */
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));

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
// The voice plugin hides and refuses the browser engine in the app: WebKitGTK has no speech
// recognition. Not a HARNESS__ variable, so the environment accumulation ignores it.
process.env.DECAF_HARNESS_DESKTOP = "1";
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
// The voice line (door 2) tells the shell whether the microphone exists
// (the voice plugin is on) and how to show it. It is written at start, after
// every save of VoiceSettings and whenever a plugin toggles, and never carries
// the endpoint, a key, a transcript or audio.
const coreService = Service;
let lastVoiceLine = "";
let voiceListener = undefined;
let voiceService = undefined;
async function readVoiceLine() {
  let row = {};
  let enabled = false;
  if (coreService) {
    try {
      const settings = coreService.get("harness-voice-settings");
      if (settings && typeof settings.get === "function") row = (await settings.get()) ?? {};
      if (settings && typeof settings.addListener === "function" && voiceService !== settings) {
        if (typeof voiceListener === "function") voiceListener();
        voiceService = settings;
        voiceListener = settings.addListener(() => scheduleVoiceLine());
      }
    } catch {
      // The voice plugin has no service in this host: its defaults go out.
    }
    try {
      const loader = coreService.get("harness-plugins");
      if (loader && typeof loader.status === "function") {
        const statuses = await loader.status();
        const voice = Array.isArray(statuses)
          ? statuses.find((entry) => entry && (entry.id === "voice" || entry.name === "@decaf-ts/harness-voice"))
          : undefined;
        enabled = voice?.enabled === true;
      }
    } catch {
      // No plugin loader (or a failed read): the microphone stays off.
    }
  }
  const x = typeof row.desktopX === "number" ? row.desktopX : null;
  const y = typeof row.desktopY === "number" ? row.desktopY : null;
  return {
    event: "voice",
    enabled,
    shortcut: typeof row.shortcut === "string" && row.shortcut ? row.shortcut : "F8",
    shortcutMode: row.shortcutMode === "hold" ? "hold" : "toggle",
    display: row.desktopDisplay === "docked" ? "docked" : "floating",
    opacity: typeof row.desktopOpacity === "number" ? row.desktopOpacity : 0.9,
    alwaysOnTop: row.desktopAlwaysOnTop !== false,
    x,
    y,
  };
}
let voiceQueue = Promise.resolve();
function scheduleVoiceLine() {
  voiceQueue = voiceQueue
    .then(async () => {
      const line = JSON.stringify(await readVoiceLine());
      if (line === lastVoiceLine) return;
      lastVoiceLine = line;
      writeOut(`${line}\n`);
    })
    .catch((error) => console.error(`Could not write the voice line: ${error?.message ?? String(error)}`));
  return voiceQueue;
}
await scheduleVoiceLine();
if (coreService) {
  try {
    const bus = coreService.get("harness-event-bus");
    if (bus && typeof bus.observable === "function") {
      const subscription = bus.observable("plugin.catalog").subscribe(() => {
        void scheduleVoiceLine();
      });
      // Kept for the life of the server; the bus completes it at shutdown.
      void subscription;
    }
  } catch {
    // No event bus in a reduced host: VoiceSettings saves still write their line.
  }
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
