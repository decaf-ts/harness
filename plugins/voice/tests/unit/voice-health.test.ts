import { afterAll, beforeAll, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { EventEmitter } from "node:events";
import { RamAdapter } from "@decaf-ts/core/ram";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import { VoiceHealthController } from "../../src/backend/http/VoiceHealthController.js";
import { VoiceHealthService } from "../../src/backend/services/VoiceHealthService.js";
import { captureEnvironment } from "../../src/backend/engines/for-os.js";
import { resetVoiceServices } from "./support.js";

vi.mock(
  "@decaf-ts/for-os/voice",
  async () => {
    const fs = await vi.importActual<typeof import("node:fs")>("node:fs");
    const path = await vi.importActual<typeof import("node:path")>("node:path");
    return {
      createEngine: () => ({
        probe: async (context: { environment: NodeJS.ProcessEnv }) => ({
          available: String(context.environment["PATH"])
            .split(path.delimiter)
            .some((folder: string) => fs.existsSync(path.join(folder, "ffmpeg"))),
          detail: "probe",
        }),
        dispose: async () => undefined,
      }),
      createEngineContext: (_config: unknown, _platform: unknown, environment: unknown) => ({ environment }),
      createRuntime: () => ({}),
    };
  },
  { virtual: true }
);

const home = mkdtempSync(join(tmpdir(), "harness-voice-health-"));
const RELEASE = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest";
const ASSET = "ffmpeg-master-latest-linux64-gpl.tar.xz";

/** A release archive whose `ffmpeg` ends with the given code. */
function release(exit: number): Buffer {
  const source = join(home, `release-${exit}`);
  mkdirSync(join(source, "build", "bin"), { recursive: true });
  for (const name of ["ffmpeg", "ffprobe"]) {
    writeFileSync(join(source, "build", "bin", name), `#!/bin/sh\nexit ${exit}\n`);
    chmodSync(join(source, "build", "bin", name), 0o755);
  }
  execFileSync("tar", ["-cJf", join(source, ASSET), "-C", source, "build"]);
  return readFileSync(join(source, ASSET));
}

function host(archive: Buffer) {
  const asked: string[] = [];
  const digest = createHash("sha256").update(archive).digest("hex");
  const request = (async (url: string) => {
    asked.push(url);
    if (url === `${RELEASE}/checksums.sha256`) return new Response(`${digest}  ${ASSET}\n`);
    return new Response(archive);
  }) as unknown as typeof fetch;
  return { asked, request };
}

const installer = new ExternalInstallerService();
const health = new VoiceHealthService();
let detach: () => void = () => undefined;

function attach(request: typeof fetch, options: { path?: string; platform?: string; arch?: string } = {}): void {
  detach();
  installer.configure({ fetch: request });
  detach = health.attach(installer, {
    platform: options.platform ?? "linux",
    arch: options.arch ?? "x64",
    env: { PATH: options.path ?? join(home, "empty") },
    osRelease: async () => "ID=ubuntu\n",
    load: async () => ({}),
  });
}

const ffmpegRow = async () => (await health.list()).items.find((row) => row.id === "ffmpeg");

async function settled() {
  for (let tick = 0; tick < 500; tick += 1) {
    const state = await installer.state("voice.ffmpeg");
    if (["ready", "failed"].includes(state.state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("the install did not end");
}

describe("voice health", () => {
  beforeAll(async () => {
    process.env["HARNESS__HOME"] = home;
    await new RamAdapter({}, "voice-health");
  });
  afterAll(() => {
    detach();
    rmSync(home, { recursive: true, force: true });
  });
  beforeEach(() => {
    rmSync(join(home, "externals"), { recursive: true, force: true });
  });

  it("C14 uses the ffmpeg of the machine", async () => {
    const bin = join(home, "machine");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, "ffmpeg"), "#!/bin/sh\n", { mode: 0o755 });
    const { request, asked } = host(Buffer.from(""));
    attach(request, { path: [join(home, "empty"), bin].join(delimiter) });
    expect(await ffmpegRow()).toEqual({ id: "ffmpeg", level: "error", ok: true, detail: join(bin, "ffmpeg") });
    await expect(health.fix("ffmpeg")).rejects.toMatchObject({ code: 409 });
    expect(asked).toEqual([]);
  });

  it("C15 installs its own ffmpeg", async () => {
    const good = host(release(0));
    attach(good.request);
    expect(await ffmpegRow()).toMatchObject({ ok: false, fix: { kind: "install" }, install: { state: "absent" } });
    expect((await health.fix("ffmpeg")).state).toBe("downloading");
    expect(await settled()).toEqual({ id: "voice.ffmpeg", state: "ready" });
    expect(good.asked).toEqual([`${RELEASE}/checksums.sha256`, `${RELEASE}/${ASSET}`]);
    expect(await ffmpegRow()).toEqual({
      id: "ffmpeg",
      level: "error",
      ok: true,
      detail: join(home, "externals", "ffmpeg", "bin", "ffmpeg"),
    });

    for (const [archive, code] of [
      [Buffer.from("not an archive"), "extract"],
      [release(1), "verify"],
    ] as const) {
      rmSync(join(home, "externals"), { recursive: true, force: true });
      attach(host(archive).request);
      await health.fix("ffmpeg");
      expect(await settled()).toEqual({ id: "voice.ffmpeg", state: "failed", code });
    }
  });

  it("C16 the engine finds the installed ffmpeg", async () => {
    const before = process.env["PATH"];
    resetVoiceServices();
    attach(host(release(0)).request);
    try {
      expect((await ffmpegRow()).ok).toBe(false);
      await health.fix("ffmpeg");
      await settled();
      // The install runs the system tar: the real PATH stays until it ends.
      // The environment starts from the real PATH, which may hold an ffmpeg.
      process.env["PATH"] = join(home, "empty");
      const environment = captureEnvironment();
      expect((await ffmpegRow()).ok).toBe(true);
      expect(environment["PATH"]).toContain(join(home, "externals"));
      expect(process.env["PATH"]).toBe(join(home, "empty"));
    } finally {
      process.env["PATH"] = before;
    }
  });

  it("C17 a machine without a build gets the command", async () => {
    const { request, asked } = host(Buffer.from(""));
    for (const [platform, arch, command] of [
      ["darwin", "arm64", "brew install ffmpeg"],
      ["linux", "arm64", "sudo apt-get install -y ffmpeg"],
    ] as const) {
      attach(request, { platform, arch });
      expect(await ffmpegRow()).toMatchObject({ ok: false, fix: { kind: "manual", command } });
      await expect(health.fix("ffmpeg")).rejects.toMatchObject({ code: 409 });
    }
    expect(asked).toEqual([]);
  });

  // The same rules the server test proves over HTTP, asked of the controller.
  it("C19 C20 C21 the routes keep to the machine and to the plan of the row", async () => {
    detach();
    const calls: Array<[string, readonly string[]]> = [];
    const child = Object.assign(new EventEmitter(), { kill: () => true });
    installer.configure({
      platform: "linux",
      osRelease: async () => "ID=debian\n",
      spawn: (command, args) => {
        calls.push([command, args]);
        return child as never;
      },
    });
    resetVoiceServices();
    const shared = new VoiceHealthService();
    detach = shared.attach(installer, { load: async () => ({}), env: { PATH: "" } });
    installer.register({ id: "test.admin", packages: { apt: ["libvulkan1"] } });
    shared.addRow({
      id: "admin",
      level: "warn",
      plan: "test.admin",
      check: async () => ({ ok: false, detail: "test", fix: { kind: "admin" } }),
    });
    const { ctx } = await (shared as any).logCtx([], "list", true);
    const controller = new VoiceHealthController(ctx);
    const local = { socket: { remoteAddress: "127.0.0.1" } };
    const remote = { socket: { remoteAddress: "10.0.0.2" } };
    expect(() => controller.fix("admin", remote)).toThrow(expect.objectContaining({ code: 403 }));
    expect(() => controller.cancel("admin", remote)).toThrow(expect.objectContaining({ code: 403 }));
    await expect(controller.fix("nope", local)).rejects.toMatchObject({ code: 404 });
    await expect(controller.cancel("nope", local)).rejects.toMatchObject({ code: 404 });
    await expect(controller.fix("for-os", local)).rejects.toMatchObject({ code: 409 });
    expect(calls).toEqual([]);
    expect((await controller.fix("admin", local)).state).toBe("authorizing");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls).toEqual([["pkexec", ["/usr/bin/apt-get", "install", "-y", "libvulkan1"]]]);
    child.emit("close", 0);
  });
});
