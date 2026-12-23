/**
 * Phase 5.10 (AP-06) — apps and host parity scenario.
 *
 * One deterministic scripted scenario exercises the four Phase-5 application
 * surfaces together:
 *
 *  - **host routes** — the in-process harness server's `/host/*` surface
 *    (static shell, directory picker, open-in-app catalog, plugin inventory,
 *    bearer/desktop auth) on an ephemeral isolated port;
 *  - **headless** — `harness run` one-shot, spawned through the real launcher
 *    with no listener left behind;
 *  - **SDK** — the JSON-RPC stdio client against a compiled runtime subprocess;
 *  - **CLI** — the `harness web` launcher lifecycle on a free isolated port,
 *    including SIGTERM shutdown and port rebind.
 *
 * Every surface runs on its own ephemeral/free port so nothing collides. The
 * returned transcript is normalized (no ports, pids, temp paths, session ids,
 * or timestamps) so two independent runs — and two independent OS processes —
 * can be compared byte-for-byte.
 */
import "reflect-metadata";
import net from "node:net";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn, type ChildProcess } from "node:child_process";
import { randomUUID } from "node:crypto";
import { Service } from "@decaf-ts/core";
import { bootHarness, request, serverUrl } from "../server/server-support";
import {
  HarnessSdkClient,
  type HarnessSdkNotification,
  type HarnessSdkSubscription,
} from "../../../src/backend/sdk/client";

export const APPS_PARITY_SCENARIO = "apps-host-parity-v1";

const ROOT = resolve(__dirname, "../../..");
const LAUNCHER = resolve(ROOT, "bin/harness.cjs");
const BUILT_CLI = resolve(ROOT, "lib/cjs/backend/cli/bin.cjs");
const BUILT_SDK_SERVER = resolve(ROOT, "lib/cjs/backend/sdk/server.cjs");

/** Whether the compiled CLI needed by the headless/CLI steps is present. */
export const HAS_BUILT_CLI = existsSync(BUILT_CLI);

/** Whether the compiled SDK stdio runtime needed by the SDK step is present. */
export const HAS_BUILT_SDK = existsSync(BUILT_SDK_SERVER);

/** The whole combined gate needs both build artifacts. */
export const HAS_BUILT_ARTIFACTS = HAS_BUILT_CLI && HAS_BUILT_SDK;

const HEADLESS_PROMPT = "apps parity headless";
const SDK_SESSION_ID = "apps-parity-sdk";
const SDK_PROMPT = "hello from apps parity";

const HOST_ENV_KEYS = [
  "HARNESS__HOST__MODE",
  "HARNESS__HOST__TOKEN",
  "HARNESS__AUTH__TOKEN",
  "HARNESS__HOST__DESKTOP_SECRET",
  "HARNESS__HOST__DESKTOP__SECRET",
  "HARNESS__HOST__STATIC_ROOT",
  "HARNESS__HOST__STATIC_INDEX",
  "HARNESS__HOST__OPEN__DRY_RUN",
  "HARNESS__HOST__OPEN_DRY_RUN",
] as const;

export interface HostRoutesStep {
  shell: {
    rootStatus: number;
    rootHasTitle: boolean;
    assetStatus: number;
    assetHasConsole: boolean;
    fallbackStatus: number;
    fallbackHasTitle: boolean;
    missingStatus: number;
  };
  directory: {
    listStatus: number;
    entries: Array<{ name: string; type: string }>;
    relativeStatus: number;
    traversalStatus: number;
    missingStatus: number;
    fileStatus: number;
    createStatus: number;
    createJoined: boolean;
    duplicateStatus: number;
    invalidNameStatus: number;
    missingNameStatus: number;
  };
  apps: {
    listStatus: number;
    catalog: Array<{ id: string; name: string }>;
    openStatus: number;
    openOpened: boolean;
    openApp: string | undefined;
    openAction: string | undefined;
    openDryRun: boolean;
    revealStatus: number;
    revealApp: string | undefined;
    revealDryRun: boolean;
    relativeStatus: number;
    missingStatus: number;
    unknownAppStatus: number;
  };
  plugins: {
    status: number;
    trustModel: string;
    total: number;
    enabled: number;
    disabled: number;
    names: string[];
    aliasMatches: boolean;
  };
  auth: {
    tokenMissingStatus: number;
    tokenInvalidStatus: number;
    tokenValidStatus: number;
    desktopMissingStatus: number;
    desktopWrongStatus: number;
    desktopValidStatus: number;
  };
}

export interface HeadlessStep {
  exitCode: number | null;
  finishReason: string;
  text: string;
  stepsAtLeastOne: boolean;
  sessionIdNonEmpty: boolean;
  turnIdNonEmpty: boolean;
}

export interface SdkStep {
  serverName: string;
  protocolVersion: string;
  pong: boolean;
  promptSessionEcho: boolean;
  promptFinishReason: string;
  promptHasMock: boolean;
  promptStepsAtLeastOne: boolean;
  promptEventsAtLeastOne: boolean;
  notificationMethod: string;
  notificationSessionEcho: boolean;
  eventHasType: boolean;
  eventSeqNumber: boolean;
  afterCloseRejects: boolean;
}

export interface CliStep {
  profile: string;
  listened: boolean;
  urlHasPort: boolean;
  tcpAccepted: boolean;
  hostPluginsStatus: number;
  sigtermHandled: boolean;
  cleanExit: boolean;
  portRebindable: boolean;
}

export interface AppsParityTranscript {
  scenario: string;
  steps: {
    hostRoutes: HostRoutesStep;
    headless: HeadlessStep;
    sdk: SdkStep;
    cli: CliStep;
  };
}

interface OpenInAppSeam {
  configure(options: Record<string, unknown>): unknown;
}

function snapshotHostEnv(): Map<string, string | undefined> {
  const snapshot = new Map<string, string | undefined>();
  for (const key of HOST_ENV_KEYS) snapshot.set(key, process.env[key]);
  return snapshot;
}

function restoreHostEnv(snapshot: Map<string, string | undefined>): void {
  for (const [key, value] of snapshot) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function freePort(): Promise<number> {
  return new Promise<number>((resolvePort, rejectPort) => {
    const server = net.createServer();
    server.once("error", rejectPort);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        rejectPort(new Error("could not resolve an ephemeral TCP port"));
        return;
      }
      const port = address.port;
      server.close(() => resolvePort(port));
    });
  });
}

function connectTcp(port: number): Promise<void> {
  return new Promise<void>((resolveConnect, rejectConnect) => {
    const socket = net.connect(port, "127.0.0.1", () => {
      socket.end();
      resolveConnect();
    });
    socket.once("error", rejectConnect);
    socket.setTimeout(15000, () => {
      socket.destroy();
      rejectConnect(new Error(`TCP connect to port ${port} timed out`));
    });
  });
}

function waitForExit(
  child: ChildProcess,
  timeoutMs: number
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  if (child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve({ code: child.exitCode, signal: child.signalCode });
  }
  return new Promise((resolveExit, rejectExit) => {
    const timer = setTimeout(
      () => rejectExit(new Error("subprocess did not exit within timeout")),
      timeoutMs
    );
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      resolveExit({ code, signal });
    });
  });
}

async function canRebind(port: number): Promise<boolean> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    const rebound = await new Promise<boolean>((resolveRebind) => {
      const server = net.createServer();
      server.once("error", () => resolveRebind(false));
      server.listen(port, "127.0.0.1", () =>
        server.close(() => resolveRebind(true))
      );
    });
    if (rebound) return true;
    await new Promise((next) => setTimeout(next, 100));
  }
  return false;
}

interface ProcessResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runProcess(
  args: string[],
  env: NodeJS.ProcessEnv,
  timeoutMs: number
): Promise<ProcessResult> {
  return new Promise<ProcessResult>((resolveRun, rejectRun) => {
    const child = spawn(process.execPath, args, { cwd: ROOT, env });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      rejectRun(new Error(`${args.join(" ")} timed out after ${timeoutMs}ms`));
    }, timeoutMs);
    timer.unref?.();
    child.on("error", (error) => {
      clearTimeout(timer);
      rejectRun(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveRun({ code, stdout, stderr });
    });
  });
}

async function runHostRoutesStep(): Promise<HostRoutesStep> {
  const shellRoot = await mkdtemp(join(tmpdir(), "harness-apps-shell-"));
  const workspace = await mkdtemp(join(tmpdir(), "harness-apps-workspace-"));
  const workspaceFile = join(workspace, "notes.txt");
  await writeFile(
    join(shellRoot, "index.html"),
    "<!doctype html><title>host shell</title>",
    "utf8"
  );
  await mkdir(join(shellRoot, "assets"), { recursive: true });
  await writeFile(
    join(shellRoot, "assets", "app.js"),
    "console.log('host shell');",
    "utf8"
  );
  await writeFile(workspaceFile, "notes", "utf8");
  await mkdir(join(workspace, "sub"), { recursive: true });

  const env = snapshotHostEnv();
  let server: Awaited<ReturnType<typeof bootHarness>> | undefined;
  try {
    for (const key of HOST_ENV_KEYS) delete process.env[key];
    process.env.HARNESS__HOST__MODE = "web";
    process.env.HARNESS__HOST__STATIC_ROOT = shellRoot;
    process.env.HARNESS__HOST__OPEN__DRY_RUN = "1";

    server = await bootHarness({
      persistence: { adapter: "ram", alias: `saa-2643-apps-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    const baseUrl = serverUrl(server);

    const openInApp = Service.get(
      "harness-host-open-in-app"
    ) as unknown as OpenInAppSeam;
    openInApp.configure({
      platform: "linux",
      dryRun: true,
      isFile: async (path: string) => path === "xdg-open",
      isDirectory: async () => false,
      resolveExecutable: async (name: string) =>
        name === "code" ? "/usr/bin/code" : null,
    });

    // ---- static shell -----------------------------------------------------
    const root = await request(`${baseUrl}/host/shell`);
    const asset = await request(`${baseUrl}/host/shell/assets/app.js`);
    const fallback = await request(`${baseUrl}/host/shell/dashboard/settings`);
    const missingAsset = await request(
      `${baseUrl}/host/shell/assets/missing.js`
    );

    // ---- directory picker -------------------------------------------------
    const listing = await request<Record<string, any>>(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(workspace)}`
    );
    const relative = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent("relative/path")}`
    );
    const traversal = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent("../../etc")}`
    );
    const missingDir = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(
        join(workspace, "missing")
      )}`
    );
    const fileAsDir = await request(
      `${baseUrl}/host/directory/list?path=${encodeURIComponent(workspaceFile)}`
    );
    const created = await request<Record<string, any>>(
      `${baseUrl}/host/directory/create`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ path: workspace, name: "created" }),
      }
    );
    const duplicate = await request(`${baseUrl}/host/directory/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: workspace, name: "created" }),
    });
    const invalidName = await request(`${baseUrl}/host/directory/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: workspace, name: "../escape" }),
    });
    const missingName = await request(`${baseUrl}/host/directory/create`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: workspace }),
    });

    // ---- open-in-app ------------------------------------------------------
    const apps = await request<Array<Record<string, any>>>(
      `${baseUrl}/host/apps`
    );
    const opened = await request<Record<string, any>>(`${baseUrl}/host/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: workspaceFile }),
    });
    const revealed = await request<Record<string, any>>(
      `${baseUrl}/host/open`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          app: "vscode",
          path: workspaceFile,
          action: "reveal",
        }),
      }
    );
    const openRelative = await request(`${baseUrl}/host/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: "notes.txt" }),
    });
    const openMissing = await request(`${baseUrl}/host/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: join(workspace, "missing.txt") }),
    });
    const openUnknown = await request(`${baseUrl}/host/open`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ app: "bogus", path: workspaceFile }),
    });

    // ---- plugin inventory -------------------------------------------------
    const inventory = await request<Record<string, any>>(
      `${baseUrl}/host/plugins`
    );
    const inventorAlias = await request<Record<string, any>>(
      `${baseUrl}/host/plugins/inventory`
    );

    // ---- bearer token auth ------------------------------------------------
    process.env.HARNESS__HOST__TOKEN = "apps-host-token";
    const tokenMissing = await request(`${baseUrl}/host/plugins`);
    const tokenInvalid = await request(`${baseUrl}/host/plugins`, {
      headers: { authorization: "Bearer wrong-token" },
    });
    const tokenValid = await request(`${baseUrl}/host/plugins`, {
      headers: { authorization: "Bearer apps-host-token" },
    });
    delete process.env.HARNESS__HOST__TOKEN;

    // ---- desktop secret auth ---------------------------------------------
    process.env.HARNESS__HOST__DESKTOP_SECRET = "apps-desktop-secret";
    const desktopMissing = await request(`${baseUrl}/host/plugins`);
    const desktopWrong = await request(`${baseUrl}/host/plugins`, {
      headers: { "x-harness-desktop-secret": "not-the-secret" },
    });
    const desktopValid = await request(`${baseUrl}/host/plugins`, {
      headers: { "x-harness-desktop-secret": "apps-desktop-secret" },
    });
    delete process.env.HARNESS__HOST__DESKTOP_SECRET;

    const entries = Array.isArray(listing.body?.entries)
      ? (listing.body.entries as Array<Record<string, any>>)
          .map((entry) => ({ name: String(entry.name), type: String(entry.type) }))
          .sort((left, right) =>
            left.name < right.name ? -1 : left.name > right.name ? 1 : 0
          )
      : [];

    const catalog = Array.isArray(apps.body)
      ? (apps.body as Array<Record<string, any>>).map((app) => ({
          id: String(app.id),
          name: String(app.name),
        }))
      : [];

    const pluginNames = Array.isArray(inventory.body?.plugins)
      ? (inventory.body.plugins as Array<Record<string, any>>)
          .map((plugin) => String(plugin.name))
          .sort((left, right) =>
            left < right ? -1 : left > right ? 1 : 0
          )
      : [];

    return {
      shell: {
        rootStatus: root.status,
        rootHasTitle: root.text.includes("<title>host shell</title>"),
        assetStatus: asset.status,
        assetHasConsole: asset.text.includes("console.log"),
        fallbackStatus: fallback.status,
        fallbackHasTitle: fallback.text.includes("<title>host shell</title>"),
        missingStatus: missingAsset.status,
      },
      directory: {
        listStatus: listing.status,
        entries,
        relativeStatus: relative.status,
        traversalStatus: traversal.status,
        missingStatus: missingDir.status,
        fileStatus: fileAsDir.status,
        createStatus: created.status,
        createJoined: created.body === join(workspace, "created"),
        duplicateStatus: duplicate.status,
        invalidNameStatus: invalidName.status,
        missingNameStatus: missingName.status,
      },
      apps: {
        listStatus: apps.status,
        catalog,
        openStatus: opened.status,
        openOpened: opened.body?.opened === true,
        openApp: opened.body?.app,
        openAction: opened.body?.action,
        openDryRun: opened.body?.dryRun === true,
        revealStatus: revealed.status,
        revealApp: revealed.body?.app,
        revealDryRun: revealed.body?.dryRun === true,
        relativeStatus: openRelative.status,
        missingStatus: openMissing.status,
        unknownAppStatus: openUnknown.status,
      },
      plugins: {
        status: inventory.status,
        trustModel: String(inventory.body?.trustModel),
        total: Number(inventory.body?.total ?? -1),
        enabled: Number(inventory.body?.enabled ?? -1),
        disabled: Number(inventory.body?.disabled ?? -1),
        names: pluginNames,
        aliasMatches:
          inventorAlias.status === 200 &&
          JSON.stringify(inventorAlias.body) === JSON.stringify(inventory.body),
      },
      auth: {
        tokenMissingStatus: tokenMissing.status,
        tokenInvalidStatus: tokenInvalid.status,
        tokenValidStatus: tokenValid.status,
        desktopMissingStatus: desktopMissing.status,
        desktopWrongStatus: desktopWrong.status,
        desktopValidStatus: desktopValid.status,
      },
    };
  } finally {
    await server?.close();
    await rm(shellRoot, { recursive: true, force: true });
    await rm(workspace, { recursive: true, force: true });
    restoreHostEnv(env);
  }
}

async function runHeadlessStep(): Promise<HeadlessStep> {
  const result = await runProcess(
    [
      LAUNCHER,
      "run",
      HEADLESS_PROMPT,
      "--provider",
      "mock",
      "--model",
      "mock-model",
      "--persistence",
      "ram",
      "--alias",
      `saa-2643-headless-${randomUUID()}`,
      "--json",
    ],
    { ...process.env },
    180000
  );
  const outcome = JSON.parse(result.stdout.trim()) as Record<string, any>;
  return {
    exitCode: result.code,
    finishReason: String(outcome.finishReason),
    text: String(outcome.text),
    stepsAtLeastOne: Number(outcome.steps) >= 1,
    sessionIdNonEmpty:
      typeof outcome.sessionId === "string" && outcome.sessionId.length > 0,
    turnIdNonEmpty:
      typeof outcome.turnId === "string" && outcome.turnId.length > 0,
  };
}

function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
      timeoutMs
    );
  });
  try {
    return Promise.race([work, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const SDK_STDIO_BOOTSTRAP = `
"use strict";
const { serveSdkStdio } = require(${JSON.stringify(BUILT_SDK_SERVER)});
const report = (error) => {
  const message = error && error.stack ? error.stack : String(error);
  process.stderr.write(message + "\\n");
};
serveSdkStdio({
  boot: { persistence: { adapter: "ram", alias: "sdk-apps-" + process.pid } },
  onError: report,
}).catch((error) => {
  report(error);
  process.exit(1);
});
`;

async function runSdkStep(): Promise<SdkStep> {
  const client = new HarnessSdkClient({
    command: process.execPath,
    args: ["-e", SDK_STDIO_BOOTSTRAP],
    cwd: ROOT,
    initializeTimeoutMs: 90000,
    requestTimeoutMs: 90000,
    shutdownTimeoutMs: 15000,
  });
  let subscription: HarnessSdkSubscription | undefined;
  try {
    subscription = client.subscribeSession(SDK_SESSION_ID);

    const init = await withTimeout(
      client.initialize({ provider: "mock", model: "mock" }),
      90000,
      "sdk initialize"
    );
    const ping = await withTimeout(client.ping(), 45000, "sdk ping");
    const prompt = await withTimeout(
      client.prompt(SDK_SESSION_ID, SDK_PROMPT),
      90000,
      "sdk prompt"
    );
    const notification: HarnessSdkNotification = await withTimeout(
      subscription.next(),
      45000,
      "sdk notification"
    );
    await withTimeout(client.close(), 45000, "sdk close");

    let afterClose: unknown;
    try {
      await client.ping();
    } catch (error) {
      afterClose = error;
    }

    const event = notification.params.event as Record<string, unknown>;
    return {
      serverName: String(init.serverInfo.name),
      protocolVersion: String(init.protocolVersion),
      pong: ping.pong === true,
      promptSessionEcho: prompt.sessionId === SDK_SESSION_ID,
      promptFinishReason: String(prompt.finishReason),
      promptHasMock: String(prompt.text).includes("Mock response"),
      promptStepsAtLeastOne: Number(prompt.steps) >= 1,
      promptEventsAtLeastOne: Number(prompt.events) >= 1,
      notificationMethod: String(notification.method),
      notificationSessionEcho: notification.params.sessionId === SDK_SESSION_ID,
      eventHasType: typeof event?.type === "string",
      eventSeqNumber: typeof event?.seq === "number",
      afterCloseRejects: afterClose !== undefined,
    };
  } finally {
    subscription?.close();
    await client.close().catch(() => undefined);
  }
}

async function runCliStep(): Promise<CliStep> {
  const port = await freePort();
  const child = spawn(
    process.execPath,
    [LAUNCHER, "web", "--port", String(port), "--persistence", "ram"],
    { cwd: ROOT, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );
  let stdout = "";
  const stderr: string[] = [];
  child.stdout!.setEncoding("utf8");
  child.stderr!.setEncoding("utf8");
  child.stdout!.on("data", (chunk: string) => {
    stdout += chunk;
  });
  child.stderr!.on("data", (chunk: string) => {
    stderr.push(String(chunk));
  });

  try {
    await new Promise<void>((resolveListening, rejectListening) => {
      let settled = false;
      const finish = (error?: Error): void => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        clearInterval(poll);
        child.off("close", onExit);
        if (error) rejectListening(error);
        else resolveListening();
      };
      const timer = setTimeout(
        () =>
          finish(
            new Error(
              `harness web did not listen within timeout: ${stderr
                .join("")
                .slice(-1500)}`
            )
          ),
        120000
      );
      const poll = setInterval(() => {
        if (/listening on/.test(stdout)) finish();
      }, 100);
      const onExit = (code: number | null, signal: NodeJS.Signals | null): void =>
        finish(
          new Error(
            `harness web exited before listening (code=${String(
              code
            )}, signal=${String(signal)}): ${stderr.join("").slice(-1500)}`
          )
        );
      child.once("close", onExit);
    });

    const urlMatch = stdout.match(/listening on (http:\/\/\S+)/);
    const url = urlMatch?.[1];
    const urlHasPort = Boolean(url && url.endsWith(`:${port}`));
    await connectTcp(port);

    const plugins = await request(`${`http://127.0.0.1:${port}`}/host/plugins`);

    child.kill("SIGTERM");
    const exit = await waitForExit(child, 60000);
    const rebound = await canRebind(port);

    return {
      profile: stdout.includes("harness web listening on") ? "web" : "unknown",
      listened: true,
      urlHasPort,
      tcpAccepted: true,
      hostPluginsStatus: plugins.status,
      sigtermHandled: stdout.includes("received SIGTERM, shutting down"),
      cleanExit: exit.code === 0 || exit.signal === "SIGTERM",
      portRebindable: rebound,
    };
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      child.kill("SIGKILL");
    }
  }
}

/**
 * Runs the full combined apps/host parity scenario once and returns the
 * normalized transcript. Every surface uses its own isolated port and the
 * transcript carries no environment-specific values.
 */
export async function runAppsParityScenario(): Promise<AppsParityTranscript> {
  const hostRoutes = await runHostRoutesStep();
  const headless = await runHeadlessStep();
  const sdk = await runSdkStep();
  const cli = await runCliStep();
  return {
    scenario: APPS_PARITY_SCENARIO,
    steps: { hostRoutes, headless, sdk, cli },
  };
}
