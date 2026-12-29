/**
 * @module harness/tests/unit/desktop/voice-desktop.test
 * @summary Checks C16, C17 and C18: the desktop fields of `VoiceSettings` have
 * defaults and limits, survive the filesystem adapter, and `start.mjs` writes
 * the one `voice` line of door 2 at start, after each save and on plugin toggle.
 */
import "reflect-metadata";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Adapter } from "@decaf-ts/core";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import { RamAdapter } from "@decaf-ts/core/ram";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { VoiceSettings } from "../../../plugins/voice/src/shared/models/VoiceSettings";
import { VoiceSettingsService } from "../../../plugins/voice/src/backend/services/VoiceSettingsService";
import { FakeSecrets, resetVoiceServices } from "../../../plugins/voice/tests/unit/support";
import { removeDir } from "../core/tools/support";

const ROOT = resolve(__dirname, "../../..");
const START = join(ROOT, "desktop/server/start.mjs");

describe("voice desktop settings", () => {
  let adapter: RamAdapter;

  beforeAll(async () => {
    adapter = await new RamAdapter({}, "voice-desktop-settings");
    Adapter.setCurrent("voice-desktop-settings");
  });

  beforeEach(() => {
    Adapter.setCurrent("voice-desktop-settings");
    resetVoiceServices();
  });

  it("the built orb page copy matches the plugin page", () => {
    const source = readFileSync(join(ROOT, "plugins/voice/src/desktop/orb.html"), "utf8");
    const copy = readFileSync(join(ROOT, "src/frontend/src/assets/desktop/orb.html"), "utf8");
    expect(copy).toBe(source);
  });

  it("the desktop fields have defaults and limits", async () => {
    const service = new VoiceSettingsService();
    service.attachSecrets(new FakeSecrets() as never);
    const fresh = await service.get();
    expect({
      desktopDisplay: fresh.desktopDisplay,
      desktopOpacity: fresh.desktopOpacity,
      desktopAlwaysOnTop: fresh.desktopAlwaysOnTop,
      desktopX: fresh.desktopX,
      desktopY: fresh.desktopY,
    }).toEqual({
      desktopDisplay: "floating",
      desktopOpacity: 0.9,
      desktopAlwaysOnTop: true,
      desktopX: null,
      desktopY: null,
    });

    for (const [field, value] of [
      ["desktopOpacity", 0.1],
      ["desktopOpacity", 1.1],
      ["desktopDisplay", "both"],
      ["desktopX", "a"],
    ] as const) {
      await expect(service.update({ [field]: value })).rejects.toMatchObject({
        code: 400,
        message: expect.stringContaining(field),
      });
    }

    const saved = await service.update({
      desktopDisplay: "docked",
      desktopOpacity: 0.5,
      desktopAlwaysOnTop: false,
      desktopX: 120,
      desktopY: 64,
    });
    expect(saved).toMatchObject({
      desktopDisplay: "docked",
      desktopOpacity: 0.5,
      desktopAlwaysOnTop: false,
      desktopX: 120,
      desktopY: 64,
    });

    // An older row without the fields reads their defaults.
    const repo = (service as never as { repo(): { delete(id: string): Promise<unknown>; create(row: VoiceSettings): Promise<unknown> } }).repo();
    const old = new VoiceSettings({ id: "voice" });
    for (const field of ["desktopDisplay", "desktopOpacity", "desktopAlwaysOnTop", "desktopX", "desktopY"] as const) {
      delete (old as unknown as Record<string, unknown>)[field];
    }
    await repo.delete("voice");
    await repo.create(old);
    const read = await service.get();
    expect({
      desktopDisplay: read.desktopDisplay,
      desktopOpacity: read.desktopOpacity,
      desktopAlwaysOnTop: read.desktopAlwaysOnTop,
      desktopX: read.desktopX,
      desktopY: read.desktopY,
    }).toEqual({
      desktopDisplay: "floating",
      desktopOpacity: 0.9,
      desktopAlwaysOnTop: true,
      desktopX: null,
      desktopY: null,
    });
    expect(adapter).toBeDefined();
  });

  it("the desktop fields come back as saved", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-voice-desktop-fs-"));
    const alias = `voice-desktop-fs-${Date.now()}`;
    const first = new FilesystemAdapter({ user: "harness", rootDir: root, watch: false }, alias);
    await first.initialize();
    Adapter.setCurrent(alias);
    resetVoiceServices();
    try {
      const service = new VoiceSettingsService();
      service.attachSecrets(new FakeSecrets() as never);
      await service.update({
        desktopDisplay: "docked",
        desktopOpacity: 0.4,
        desktopAlwaysOnTop: false,
        desktopX: 180,
        desktopY: null,
      });
      await service.update({ desktopX: null, desktopY: 240 });

      const secondAlias = `${alias}-reload`;
      const second = new FilesystemAdapter({ user: "harness", rootDir: root, watch: false }, secondAlias);
      await second.initialize();
      Adapter.setCurrent(secondAlias);
      resetVoiceServices();
      const fresh = new VoiceSettingsService();
      fresh.attachSecrets(new FakeSecrets() as never);
      const row = await fresh.get();
      expect({
        desktopDisplay: row.desktopDisplay,
        desktopOpacity: row.desktopOpacity,
        desktopAlwaysOnTop: row.desktopAlwaysOnTop,
        desktopX: row.desktopX,
        desktopY: row.desktopY,
      }).toEqual({
        desktopDisplay: "docked",
        desktopOpacity: 0.4,
        desktopAlwaysOnTop: false,
        desktopX: null,
        desktopY: 240,
      });
      Adapter.unregister(secondAlias);
    } finally {
      Adapter.unregister(alias);
      await removeDir(root);
    }
  });

  it("the voice line follows the settings and the plugin", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-voice-line-"));
    // A free port for the control server of the fixture.
    const port = await new Promise<number>((done, fail) => {
      const server = createTcpServer();
      server.once("error", fail);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        const value = typeof address === "object" && address ? address.port : 0;
        server.close(() => done(value));
      });
    });
    const write = (file: string, content: string): void => {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, content);
    };
    write(join(root, "desktop/server/start.mjs"), readFileSync(START, "utf8"));
    write(join(root, "package.json"), JSON.stringify({ name: "@decaf-ts/harness", version: "9.9.9", type: "module" }));
    write(
      join(root, "lib/esm/backend/server/index.js"),
      `import http from "node:http";
const registry = (globalThis.__voiceLineServices ??= new Map());
const row = {
  id: "voice",
  enabled: true,
  shortcut: "F8",
  shortcutMode: "toggle",
  desktopDisplay: "floating",
  desktopOpacity: 0.9,
  desktopAlwaysOnTop: true,
  desktopX: null,
  desktopY: null,
  endpoint: "https://secret-endpoint.example/v1",
  credential: "\\\${credential:HARNESS_VOICE_API_KEY}",
  keywords: "private words",
};
const voicePlugin = { id: "voice", name: "@decaf-ts/harness-voice", enabled: true };
const listeners = [];
const catalog = [];
registry.set("harness-general-settings", {
  async attachDesktopSettings(listener) {
    listener({ closeToTray: true, startWithComputer: false });
  },
});
registry.set("harness-voice-settings", {
  async get() {
    return { ...row };
  },
  addListener(listener) {
    listeners.push(listener);
    return () => {
      const at = listeners.indexOf(listener);
      if (at >= 0) listeners.splice(at, 1);
    };
  },
});
registry.set("harness-plugins", {
  async status() {
    return [{ ...voicePlugin }];
  },
});
registry.set("harness-event-bus", {
  observable() {
    return {
      subscribe(next) {
        catalog.push(next.next ?? next);
        return { unsubscribe() {} };
      },
    };
  },
});
registry.set("harness-desktop-isolation", { async isolated() { return false; } });
export const DEFAULT_ENABLED_PLUGINS = [];
export async function startHarnessServer() {
  const server = http.createServer((request, response) => {
    const body = [];
    request.on("data", (chunk) => body.push(chunk));
    request.on("end", () => {
      if (request.url === "/status") {
        response.end(JSON.stringify({ listeners: listeners.length, catalog: catalog.length }));
        return;
      }
      if (request.url === "/control") {
        const message = JSON.parse(Buffer.concat(body).toString("utf8") || "{}");
        if (message.save) {
          Object.assign(row, message.save);
          for (const listener of [...listeners]) listener({ ...row });
        }
        if (typeof message.plugin === "boolean") {
          voicePlugin.enabled = message.plugin;
          for (const next of [...catalog]) next({});
        }
        response.end("ok");
        return;
      }
      response.statusCode = 404;
      response.end();
    });
  });
  await new Promise((resolveListen) => server.listen(Number(process.env.CONTROL_PORT), "127.0.0.1", resolveListen));
  return { port: 17480 };
}
export function closeOnSignal() {
  return new Promise(() => {});
}
`
    );
    write(
      join(root, "node_modules/@decaf-ts/core/package.json"),
      JSON.stringify({ name: "@decaf-ts/core", version: "1.0.0", type: "module", main: "index.js" })
    );
    write(
      join(root, "node_modules/@decaf-ts/core/index.js"),
      `const registry = (globalThis.__voiceLineServices ??= new Map());
export const Service = {
  get(key) {
    if (!registry.has(key)) throw new Error(\`unexpected service \${key}\`);
    return registry.get(key);
  },
};
`
    );

    const child: ChildProcessWithoutNullStreams = spawn(process.execPath, [join(root, "desktop/server/start.mjs")], {
      cwd: root,
      env: { PATH: process.env.PATH ?? "", HOME: root, CONTROL_PORT: String(port) },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk.toString("utf8")));
    child.stderr.on("data", (chunk) => (stderr += chunk.toString("utf8")));
    const voiceLines = (): Record<string, unknown>[] =>
      stdout
        .split("\n")
        .filter((line) => line.trim().length > 0)
        .map((line) => JSON.parse(line) as Record<string, unknown>)
        .filter((line) => line.event === "voice");
    const waitFor = async (check: () => boolean, label: string): Promise<void> => {
      const deadline = Date.now() + 10_000;
      while (Date.now() < deadline && !check()) await new Promise((done) => setTimeout(done, 25));
      expect(check(), `${label}; stdout: ${stdout}; stderr: ${stderr}`).toBe(true);
    };
    const control = async (message: Record<string, unknown>): Promise<void> => {
      await fetch(`http://127.0.0.1:${port}/control`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(message),
      });
    };
    try {
      await waitFor(() => voiceLines().length >= 1, "no initial voice line");
      expect(voiceLines()[0]).toEqual({
        event: "voice",
        enabled: true,
        shortcut: "F8",
        shortcutMode: "toggle",
        display: "floating",
        opacity: 0.9,
        alwaysOnTop: true,
        x: null,
        y: null,
      });
      expect(stdout).not.toContain("secret-endpoint");
      expect(stdout).not.toContain("private words");
      expect(stdout).not.toContain("credential:");

      // Wait until both listeners are attached.
      const deadline = Date.now() + 5_000;
      while (Date.now() < deadline) {
        const status = (await (await fetch(`http://127.0.0.1:${port}/status`)).json()) as { listeners: number; catalog: number };
        if (status.listeners >= 1 && status.catalog >= 1) break;
        await new Promise((done) => setTimeout(done, 25));
      }

      await control({ save: { shortcut: "F9", desktopDisplay: "docked", desktopOpacity: 0.5, desktopAlwaysOnTop: false, desktopX: 120, desktopY: 80 } });
      await waitFor(() => voiceLines().some((line) => line.shortcut === "F9"), "save did not write a voice line");
      const saved = voiceLines().at(-1)!;
      expect(saved).toMatchObject({
        event: "voice",
        enabled: true,
        shortcut: "F9",
        display: "docked",
        opacity: 0.5,
        alwaysOnTop: false,
        x: 120,
        y: 80,
      });

      await control({ plugin: false });
      await waitFor(() => voiceLines().some((line) => line.enabled === false), "plugin off did not write a voice line");
      expect(voiceLines().at(-1)).toMatchObject({ event: "voice", enabled: false });

      await control({ plugin: true });
      await waitFor(() => voiceLines().at(-1)?.enabled === true, "plugin on did not write a voice line");
      expect(voiceLines().at(-1)).toMatchObject({ event: "voice", enabled: true });
      expect(stdout).not.toContain("secret-endpoint");
    } finally {
      child.kill("SIGKILL");
      await new Promise<void>((done) => child.once("exit", () => done()));
      rmSync(root, { recursive: true, force: true });
    }
  });
});
