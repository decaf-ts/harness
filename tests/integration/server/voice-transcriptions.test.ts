import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";

const TOKEN = "voice-pieces-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-voice-pieces-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

jest.setTimeout(90000);

describe("harness server integration: voice pieces, models and card", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let endpoint: Server;
  let endpointUrl = "";
  let card = "";
  let attachGpu: () => void;
  const bearer = { authorization: `Bearer ${TOKEN}` };

  const call = (method: string, path: string, body?: unknown, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(`${baseUrl}/voice${path}`, {
      method,
      headers: { ...headers, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  const save = async (patch: object) => expect((await call("PUT", "/settings", patch)).status).toBe(200);
  const pcm = (bytes: number) => Buffer.alloc(bytes).toString("base64");

  beforeAll(async () => {
    endpoint = createServer((incoming, response) => {
      incoming.resume();
      incoming.on("end", () => response.end(JSON.stringify({ text: "from the endpoint" })));
    });
    await new Promise<void>((resolve) => endpoint.listen(0, "127.0.0.1", resolve));
    endpointUrl = `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}`;
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "voice-pieces" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-voice"],
    });
    baseUrl = serverUrl(server);
    const installer = await libService<any>("harness-external-installer");
    const settings = await libService<any>("harness-voice-settings");
    const health = await libService<any>("harness-voice-health");
    const gpu = await libService<any>("harness-voice-gpu");
    const drivers = await libService<any>("harness-gpu-driver");
    const models = await libService<any>("harness-voice-models");
    // No download and no real card: the fakes answer.
    installer.configure({ fetch: async () => new Response("no", { status: 404 }) });
    attachGpu = () => {
      installer.configure({ fetch: async () => new Response("no", { status: 404 }) });
      drivers.configure({
        installer,
        pollMs: 5,
        run: async () => {
          if (!card) throw new Error("no card");
          return card;
        },
      });
      gpu.attach(drivers, settings, health, { platform: "linux", arch: "x64" });
      models.attach(installer, settings, health, { platform: "linux", arch: "x64", pollMs: 5 });
    };
    attachGpu();
  });

  afterAll(async () => {
    await server?.close();
    await new Promise((resolve) => endpoint.close(resolve));
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("C26 the browser engine takes no audio here", async () => {
    await save({ backend: "browser" });
    expect((await call("POST", "/transcriptions", { pcm: pcm(3200) })).status).toBe(409);
    await save({ backend: "auto" });
    expect((await call("POST", "/transcriptions", { pcm: pcm(3200) })).status).toBe(409);
  });

  it("C29 says which engine a dictation uses", async () => {
    const answer = await call("GET", "/status");
    expect(answer.status).toBe(200);
    expect(answer.body.resolved).toBe("browser");
    expect(answer.body.limits).toEqual({ maxRecordingSeconds: 120, silenceSeconds: 1.5, noiseGate: 0.01 });
    const engines = answer.body.engines as { id: string; usable: boolean; reason?: string }[];
    expect(engines.map((engine) => engine.id)).toEqual(["parakeet", "whisper", "native", "remote", "browser"]);
    for (const engine of engines) expect(Boolean(engine.reason)).toBe(!engine.usable);
  });

  it("C30 checks the piece it receives", async () => {
    await save({ backend: "remote", endpoint: endpointUrl });
    const send = async (value: string) => (await call("POST", "/transcriptions", { pcm: value })).status;
    expect(await send("not base64!!")).toBe(400);
    expect(await send(pcm(3201))).toBe(400);
    expect(await send(pcm(30.1 * 32_000))).toBe(413);
    const good = await call("POST", "/transcriptions", { pcm: pcm(30 * 32_000) });
    expect([good.status, good.body]).toEqual([200, { text: "from the endpoint", engine: "remote", device: null }]);
  });

  it("C33 answers the statuses of models and card", async () => {
    const routes: [string, string][] = [
      ["GET", "/status"],
      ["POST", "/transcriptions"],
      ["GET", "/models"],
      ["POST", "/models/base/install"],
      ["POST", "/models/base/cancel"],
      ["DELETE", "/models/base"],
      ["GET", "/gpu"],
      ["POST", "/gpu/enable"],
      ["POST", "/gpu/disable"],
    ];
    for (const [method, path] of routes) {
      expect([method, path, (await call(method, path, undefined, {})).status]).toEqual([method, path, 401]);
    }
    const { VoiceModelsController } = await import("../../../plugins/voice/dist/backend/index.js");
    const controller = new VoiceModelsController({} as never);
    const remote = { socket: { remoteAddress: "10.0.0.2" } };
    for (const act of [
      () => controller.install("base", remote),
      () => controller.cancel("base", remote),
      () => controller.remove("base", remote),
      () => controller.enable(remote),
      () => controller.disable(remote),
    ]) {
      expect(act).toThrow(expect.objectContaining({ code: 403 }));
    }
    const status = async (method: string, path: string) => (await call(method, path)).status;
    expect(await status("POST", "/models/huge/install")).toBe(404);
    expect(await status("POST", "/models/huge/cancel")).toBe(404);
    expect(await status("DELETE", "/models/huge")).toBe(404);
    const list = await call("GET", "/models");
    expect([list.status, list.body.items.length]).toEqual([200, 7]);
    expect(await status("POST", "/models/base/install")).toBe(202);
    expect(await status("POST", "/models/base/cancel")).toBe(200);
    expect(await status("DELETE", "/models/base")).toBe(200);
    expect(await status("GET", "/gpu")).toBe(200);
    expect(await status("POST", "/gpu/enable")).toBe(409);
    card = "NVIDIA, 8.9\n";
    attachGpu();
    expect(await status("POST", "/gpu/enable")).toBe(202);
    expect(await status("POST", "/gpu/disable")).toBe(200);
  });
});
