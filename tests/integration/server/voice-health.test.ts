import "reflect-metadata";
import { EventEmitter } from "node:events";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "voice-health-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-voice-health-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: voice health routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const calls: Array<{ command: string; args: readonly string[]; child: EventEmitter }> = [];
  const asked: string[] = [];

  const call = (method: string, path: string, headers: Record<string, string> = bearer, body?: unknown) =>
    request<Record<string, any>>(`${baseUrl}/voice/health${path}`, {
      method,
      headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "voice-health" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-voice"],
    });
    baseUrl = serverUrl(server);
    const installer = await libService<any>("harness-external-installer");
    const health = await libService<any>("harness-voice-health");
    installer.configure({
      platform: "linux",
      osRelease: async () => "ID=debian\n",
      spawn: (command: string, args: readonly string[]) => {
        const child = Object.assign(new EventEmitter(), { kill: () => true });
        calls.push({ command, args, child });
        return child;
      },
      fetch: async (url: string) => {
        asked.push(url);
        return new Response("no", { status: 404 });
      },
    });
    health.attach(installer, { platform: "linux", arch: "x64", env: { PATH: join(harnessHome, "empty") } });
    installer.register({ id: "test.admin", packages: { apt: ["libvulkan1"] } });
    health.addRow({
      id: "admin",
      level: "warn",
      plan: "test.admin",
      check: async () => ({ ok: false, detail: "test", fix: { kind: "admin" } }),
    });
    health.addRow({ id: "fine", level: "warn", check: async () => ({ ok: true, detail: "test" }) });
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("C18 answers the health rows", async () => {
    const answer = await call("GET", "");
    expect(answer.status).toBe(200);
    expect(answer.body.os).toBe("linux");
    expect(answer.body.items.map((row: any) => row.id)).toEqual(["ffmpeg", "for-os", "admin", "fine"]);
    expect([asked, calls]).toEqual([[], []]);
  });

  it("C19 only the machine repairs itself", async () => {
    expect((await call("GET", "", {})).status).toBe(401);
    expect((await call("POST", "/admin/fix", {})).status).toBe(401);
    expect((await call("POST", "/admin/cancel", {})).status).toBe(401);
    const { VoiceHealthController } = await import("../../../plugins/voice/dist/backend/index.js");
    const controller = new VoiceHealthController({} as never);
    const remote = { socket: { remoteAddress: "10.0.0.2" } };
    expect(() => controller.fix("admin", remote)).toThrow(expect.objectContaining({ code: 403 }));
    expect(() => controller.cancel("admin", remote)).toThrow(expect.objectContaining({ code: 403 }));
    expect([asked, calls]).toEqual([[], []]);
  });

  it("C21 ignores what the request brings", async () => {
    const answer = await call("POST", "/admin/fix", bearer, {
      command: "rm",
      url: "https://evil.test/x",
      packages: ["evil"],
    });
    expect(answer.status).toBe(202);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.map(({ command, args }) => [command, args])).toEqual([
      ["pkexec", ["/usr/bin/apt-get", "install", "-y", "libvulkan1"]],
    ]);
    calls[0]!.child.emit("close", 0);
  });

  it("C20 repairs only a row that has a repair", async () => {
    expect((await call("POST", "/nope/fix")).status).toBe(404);
    expect((await call("POST", "/nope/cancel")).status).toBe(404);
    expect((await call("POST", "/fine/fix")).status).toBe(409);
    expect((await call("POST", "/ffmpeg/fix")).status).toBe(202);
    expect((await call("POST", "/ffmpeg/cancel")).status).toBe(200);
  });
});
