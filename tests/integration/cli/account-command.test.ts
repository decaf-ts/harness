/**
 * @module harness/tests/integration/cli/account-command.test
 * @summary `harness account set` in a second process closes the door of a running server and
 * ends its sessions within two seconds, reading the password from standard input only.
 */
import "reflect-metadata";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./../server/server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import WebSocket from "ws";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const ROOT = resolve(process.cwd());
const LAUNCHER = resolve(ROOT, "bin/harness.cjs");
const USERNAME = "owner";
const PASSWORD = "correct-horse-9";
const NEW_PASSWORD = "another-horse-7";
const ALIAS = "account-cli";

interface Run {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runAccountSet(
  dataDir: string,
  home: string,
  password: string,
  username?: string
): Promise<Run> {
  return new Promise<Run>((resolveRun, rejectRun) => {
    const args = [LAUNCHER, "account", "set", "--persistence", "fs", "--data-dir", dataDir, "--alias", ALIAS];
    if (username) args.push("--username", username);
    const child = spawn(process.execPath, args, {
      cwd: ROOT,
      env: {
        ...process.env,
        HARNESS__HOME: home,
        HARNESS__LLM__PROVIDER: "mock",
        HARNESS__GUARD: "auto",
        HARNESS__AUTH__TOKEN: "",
        HARNESS__APPROVAL__TOKEN: "",
        HARNESS__HOST__TOKEN: "",
        HARNESS__AUTH__SESSION_DAYS: "",
      },
    });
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
      rejectRun(new Error("account command timed out"));
    }, 120_000);
    timer.unref?.();
    child.on("error", (error) => {
      clearTimeout(timer);
      rejectRun(error);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolveRun({ code, stdout, stderr });
    });
    child.stdin.end(`${password}\n`);
  });
}

async function openSse(url: string, headers: Record<string, string> = {}): Promise<{ status: number; ended: Promise<void>; close(): void }> {
  const controller = new AbortController();
  const response = await fetch(url, { headers: { accept: "text/event-stream", ...headers }, signal: controller.signal });
  if (response.status !== 200 || !response.body) {
    return { status: response.status, ended: Promise.resolve(), close: () => controller.abort() };
  }
  let finish!: () => void;
  const ended = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const reader = response.body.getReader();
  void (async () => {
    try {
      for (;;) {
        const { done } = await reader.read();
        if (done) break;
      }
    } catch {
      // aborted
    }
    finish();
  })();
  return { status: response.status, ended, close: () => controller.abort() };
}

async function waitEnded(ended: Promise<void>, ms = 2000): Promise<boolean> {
  return Promise.race([
    ended.then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), ms)),
  ]);
}

describe("[C14] harness account set applies to a running server without a restart", () => {
  let server: HarnessServer;
  let base = "";
  let dir = "";
  let home = "";

  beforeAll(async () => {
    resetHarnessProcessState();
    dir = mkdtempSync(join(tmpdir(), "harness-account-cli-data-"));
    home = mkdtempSync(join(tmpdir(), "harness-account-cli-home-"));
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__HOME = home;
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = mkdtempSync(join(tmpdir(), "harness-account-cli-ws-"));
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__APPROVAL__TOKEN;
    delete process.env.HARNESS__HOST__TOKEN;
    delete process.env.HARNESS__AUTH__SESSION_DAYS;
    server = await bootHarness({
      persistence: { adapter: "fs", alias: ALIAS, root: dir } as any,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(dir);
    await removeDir(home);
  });

  test("[C14] the command closes the door and a reset ends the sessions within two seconds", async () => {
    expect((await request(`${base}/sessions`)).status).toBe(200);
    const anonymousStream = await openSse(`${base}/events/stream`);
    expect(anonymousStream.status).toBe(200);
    const anonymousWs = new WebSocket(`${base.replace(/^http/, "ws")}/updates`);
    anonymousWs.on("error", () => undefined);
    const anonymousClosed = new Promise<number>((resolve) => anonymousWs.on("close", (code) => resolve(code)));
    await new Promise<void>((resolve) => anonymousWs.on("open", () => resolve()));
    anonymousWs.send(JSON.stringify({ topics: [] }));

    const created = await runAccountSet(dir, home, PASSWORD, USERNAME);
    expect(created.code).toBe(0);
    expect(`${created.stdout}${created.stderr}`).not.toContain(PASSWORD);
    await waitFor(async () => (await request(`${base}/sessions`)).status, (status) => status === 401, 2000, 50);
    expect(await waitEnded(anonymousStream.ended)).toBe(true);
    expect(await Promise.race([anonymousClosed, new Promise((resolve) => setTimeout(() => resolve(undefined), 2000))])).toBeDefined();
    anonymousStream.close();

    const login = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(login.status).toBe(200);
    const cookie = (login.headers.get("set-cookie") ?? "").split(";")[0];
    expect((await request(`${base}/sessions`, { headers: { cookie } })).status).toBe(200);
    const sessionStream = await openSse(`${base}/events/stream`, { cookie });
    expect(sessionStream.status).toBe(200);

    const reset = await runAccountSet(dir, home, NEW_PASSWORD);
    expect(reset.code).toBe(0);
    expect(`${reset.stdout}${reset.stderr}`).not.toContain(NEW_PASSWORD);
    expect(`${reset.stdout}${reset.stderr}`).not.toContain(PASSWORD);
    await waitFor(
      async () => (await request(`${base}/sessions`, { headers: { cookie } })).status,
      (status) => status === 401,
      2000,
      50
    );
    expect(await waitEnded(sessionStream.ended)).toBe(true);
    sessionStream.close();

    const oldLogin = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: PASSWORD }),
    });
    expect(oldLogin.status).toBe(401);
    const newLogin = await fetch(`${base}/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ username: USERNAME, password: NEW_PASSWORD }),
    });
    expect(newLogin.status).toBe(200);
  });

  test("[C14] account set does not rename the existing account", async () => {
    const renamed = await runAccountSet(dir, home, "renamed-horse-9", "renamed");
    expect(renamed.code).not.toBe(0);
    expect(`${renamed.stdout}${renamed.stderr}`).not.toContain("renamed-horse-9");
    const owner = JSON.parse(readFileSync(join(dir, "fs", "harness_accounts", "owner.json"), "utf8")) as {
      record: { username: string };
    };
    expect(owner.record.username).toBe(USERNAME);
    const sameName = await runAccountSet(dir, home, "renamed-horse-9", USERNAME);
    expect(sameName.code).toBe(0);
  });
});
