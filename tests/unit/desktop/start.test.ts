/**
 * @module harness/tests/unit/desktop/start.test
 * @summary Checks of `desktop/server/start.mjs` with doubles for the server
 * module and `@decaf-ts/core`: a failed read of the desktop settings keeps the
 * server alive and sends the defaults, and the isolation check runs once at
 * start without a page asking.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");
const START = join(ROOT, "desktop", "server", "start.mjs");

const roots: string[] = [];

function write(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), "harness-desktop-start-"));
  roots.push(root);
  write(join(root, "desktop/server/start.mjs"), readFileSync(START, "utf8"));
  write(
    join(root, "package.json"),
    JSON.stringify({ name: "@decaf-ts/harness", version: "9.9.9", type: "module" })
  );
  write(
    join(root, "lib/esm/backend/server/index.js"),
    [
      "export const DEFAULT_ENABLED_PLUGINS = [];",
      "export async function startHarnessServer() { return { port: 17480 }; }",
      "export function closeOnSignal() { return new Promise(() => {}); }",
    ].join("\n")
  );
  write(
    join(root, "node_modules/@decaf-ts/core/package.json"),
    JSON.stringify({ name: "@decaf-ts/core", version: "1.0.0", type: "module", main: "index.js" })
  );
  write(
    join(root, "node_modules/@decaf-ts/core/index.js"),
    [
      "export const Service = {",
      "  get(key) {",
      '    if (key === "harness-general-settings") throw new Error("settings row unreadable");',
      '    if (key === "harness-desktop-isolation") {',
      "      return { isolated: async () => {",
      '        console.error("isolation-asked");',
      "        return false;",
      "      } };",
      "    }",
      '    throw new Error(`unexpected service ${key}`);',
      "  },",
      "};",
    ].join("\n")
  );
  return root;
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("desktop server entry", () => {
  it("logs a failed settings read without a settings line and asks the isolation check at start", async () => {
    const root = fixture();
    const child = spawn(process.execPath, [join(root, "desktop/server/start.mjs")], {
      cwd: root,
      env: { PATH: process.env.PATH ?? "", HOME: root },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk) => (stderr += chunk.toString("utf8")));
    const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)));
    const deadline = Date.now() + 15_000;
    while (
      Date.now() < deadline &&
      (!stderr.includes("Could not read the desktop settings") || !stderr.includes("isolation-asked"))
    ) {
      await new Promise((done) => setTimeout(done, 50));
    }
    const exitAfterStart = await Promise.race([
      exited,
      new Promise<undefined>((done) => setTimeout(() => done(undefined), 200)),
    ]);
    child.kill("SIGTERM");
    await exited;
    expect(exitAfterStart).toBeUndefined();

    const lines = stdout
      .split("\n")
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line) as Record<string, unknown>);
    expect(lines).toEqual([{ event: "ready", port: 17480 }]);
    expect(stderr).toContain("Could not read the desktop settings: settings row unreadable");
    expect(stderr).toContain("isolation-asked");
  });

  it(
    "keeps the orderly stop when the app closes its output pipes first",
    async () => {
      const root = fixture();
      const marker = join(root, "closed.txt");
      write(
        join(root, "lib/esm/backend/server/index.js"),
        [
          'import { writeFileSync } from "node:fs";',
          "export const DEFAULT_ENABLED_PLUGINS = [];",
          "export async function startHarnessServer() {",
          "  return {",
          "    port: 17480,",
          "    async close() {",
          `      writeFileSync(${JSON.stringify(marker)}, "closed");`,
          "      await new Promise((resolve) => setTimeout(resolve, 30));",
          "    },",
          "  };",
          "}",
          "export function closeOnSignal(server, say) {",
          "  return new Promise(() => {",
          "    const shutdown = async (signal) => {",
          "      say(`received ${signal}, shutting down`);",
          "      await server.close();",
          "      console.error('stopped');",
          "      process.exit(0);",
          "    };",
          "    for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => void shutdown(signal));",
          "  });",
          "}",
        ].join("\n")
      );
      const child = spawn(process.execPath, [join(root, "desktop/server/start.mjs")], {
        cwd: root,
        env: { PATH: process.env.PATH ?? "", HOME: root },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      child.stdout.on("data", (chunk) => (stdout += chunk.toString("utf8")));
      const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)));
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline && !stdout.includes('"ready"')) {
        await new Promise((done) => setTimeout(done, 20));
      }
      // The app died: its read ends of both output pipes are gone too.
      child.stdout.destroy();
      child.stderr.destroy();
      await new Promise((done) => setTimeout(done, 50));
      child.stdin.end();
      const code = await Promise.race([
        exited,
        new Promise<"hung">((done) => setTimeout(() => done("hung"), 5_000)),
      ]);
      if (code === "hung") child.kill("SIGKILL");
      expect(code).toBe(0);
      expect(readFileSync(marker, "utf8")).toBe("closed");
    },
    10_000
  );

  it(
    "ends itself 20 s after standard input closes when shutdown hangs",
    async () => {
      const root = fixture();
      write(
        join(root, "lib/esm/backend/server/index.js"),
        [
          "export const DEFAULT_ENABLED_PLUGINS = [];",
          "const realSetTimeout = globalThis.setTimeout;",
          "globalThis.setTimeout = (fn, ms, ...args) => realSetTimeout(fn, Math.min(Number(ms) || 0, 100), ...args);",
          "export async function startHarnessServer() { return { port: 17480 }; }",
          "export function closeOnSignal() { process.on('SIGTERM', () => {}); return new Promise(() => {}); }",
        ].join("\n")
      );
      const child = spawn(process.execPath, [join(root, "desktop/server/start.mjs")], {
        cwd: root,
        env: { PATH: process.env.PATH ?? "", HOME: root },
        stdio: ["pipe", "pipe", "pipe"],
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk) => (stdout += chunk.toString("utf8")));
      child.stderr.on("data", (chunk) => (stderr += chunk.toString("utf8")));
      const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)));
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline && !stdout.includes('"ready"')) {
        await new Promise((done) => setTimeout(done, 20));
      }
      child.stdin.end();
      const code = await Promise.race([
        exited,
        new Promise<"hung">((done) => setTimeout(() => done("hung"), 5_000)),
      ]);
      if (code === "hung") child.kill("SIGKILL");
      expect(code).toBe(0);
      expect(stderr).toContain("The server did not stop within 20 s; ending it");
    },
    10_000
  );

  it("passes the app home default and record file to the server start options", async () => {
    const root = fixture();
    const marker = join(root, "harness-home-options.json");
    write(
      join(root, "lib/esm/backend/server/index.js"),
      [
        'import { writeFileSync } from "node:fs";',
        "export const DEFAULT_ENABLED_PLUGINS = [];",
        "export async function startHarnessServer(options) {",
        `  writeFileSync(${JSON.stringify(marker)}, JSON.stringify(options.harnessHome ?? null));`,
        "  return { port: 17480 };",
        "}",
        "export function closeOnSignal() { return new Promise(() => {}); }",
      ].join("\n")
    );
    const child = spawn(
      process.execPath,
      [
        join(root, "desktop/server/start.mjs"),
        "--harness-home-default",
        "/data/decaf-harness/home",
        "--harness-home-record",
        "/config/decaf-harness/desktop-home.json",
      ],
      {
        cwd: root,
        env: { PATH: process.env.PATH ?? "", HOME: root },
        stdio: ["pipe", "pipe", "pipe"],
      }
    );
    const exited = new Promise<number | null>((done) => child.once("exit", (code) => done(code)));
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      try {
        if (readFileSync(marker, "utf8").length > 0) break;
      } catch {
        // wait for the server module to record its options
      }
      await new Promise((done) => setTimeout(done, 20));
    }
    expect(JSON.parse(readFileSync(marker, "utf8"))).toEqual({
      defaultHome: "/data/decaf-harness/home",
      configFile: "/config/decaf-harness/desktop-home.json",
    });
    child.kill("SIGKILL");
    await exited;
  });

  it("prints the reason code of a folder failure so the opening window can say what to do", async () => {
    const root = fixture();
    write(
      join(root, "lib/esm/backend/server/index.js"),
      [
        "export const DEFAULT_ENABLED_PLUGINS = [];",
        "export async function startHarnessServer() {",
        '  const error = new Error(\'The harness folder "/data/home" is missing. Mount or restore that folder.\');',
        '  error.reason = "HARNESS_HOME_FOLDER_MISSING";',
        "  throw error;",
        "}",
      ].join("\n")
    );
    const child = spawn(process.execPath, [join(root, "desktop/server/start.mjs")], {
      cwd: root,
      env: { PATH: process.env.PATH ?? "", HOME: root },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => (stderr += chunk.toString("utf8")));
    const code = await new Promise<number | null>((done) => child.once("exit", (value) => done(value)));
    expect(code).toBe(1);
    expect(stderr).toContain('[HARNESS_HOME_FOLDER_MISSING] The harness folder "/data/home" is missing.');
  });
});
