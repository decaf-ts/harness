import "reflect-metadata";
import { statSync, existsSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname } from "node:path";
import type { AddressInfo } from "node:net";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Logging, LogLevel } from "@decaf-ts/logging";
import { PARAKEET_MODEL_ID } from "../../src/shared/catalog.js";
import { piece, until, voiceStack } from "./support.js";

const PARAKEET = ["voice.engine.parakeet", `voice.model.${PARAKEET_MODEL_ID}`];
const WHISPER = ["voice.engine.whisper", "voice.model.turbo"];

describe("voice choice of the engine", () => {
  let stack: Awaited<ReturnType<typeof voiceStack>>;
  let server: Server;
  let base = "";
  let status = 200;
  let said = "from the endpoint";
  const requests: { url: string; key?: string; body: string }[] = [];
  const signal = () => new AbortController().signal;
  const ask = () => stack.transcription.transcribe(piece(), signal());

  beforeAll(async () => {
    await new RamAdapter({}, "voice-transcription");
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        requests.push({
          url: request.url!,
          key: request.headers.authorization,
          body: Buffer.concat(chunks).toString("latin1"),
        });
        response.writeHead(status, status === 302 ? { location: "/elsewhere" } : {});
        response.end(JSON.stringify({ text: said }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(() => new Promise((resolve) => server.close(resolve)));

  beforeEach(async () => {
    requests.length = 0;
    status = 200;
    stack = await voiceStack();
  });

  afterEach(async () => {
    await stack.close();
  });

  const resolved = async () => (await stack.transcription.describe(await stack.settings.get())).resolved;

  it("C23 automatic takes the first usable engine", async () => {
    expect(await resolved()).toBe("browser");
    await stack.settings.update({ endpoint: base });
    expect(await resolved()).toBe("browser");
    await stack.settings.update({ credential: "a-key" });
    expect(await resolved()).toBe("remote");
    await stack.settings.update({ whisperModel: "turbo" });
    stack.installer.ready(...WHISPER);
    expect(await resolved()).toBe("whisper");
    stack.installer.ready(...PARAKEET);
    expect(await resolved()).toBe("parakeet");
  });

  it("C24 automatic goes to the next engine", async () => {
    stack.installer.ready(...PARAKEET, ...WHISPER);
    await stack.settings.update({ whisperModel: "turbo" });
    // Only Parakeet fails: its library does not decode.
    stack.engines.control({ failDecode: true } as object);
    expect((await ask()).engine).toBe("whisper");
    expect((await ask()).engine).toBe("whisper");
    const parakeet = () => stack.engines.calls().filter((call) => call.load?.engine === "parakeet").length;
    expect(parakeet()).toBe(1);
    await stack.settings.update({ keywords: "again" });
    await ask();
    expect(parakeet()).toBe(2);
  });

  it("C25 an explicit choice never changes engine", async () => {
    stack.installer.ready(...WHISPER);
    await stack.settings.update({ backend: "whisper", whisperModel: "turbo", endpoint: base, credential: "a-key" });
    stack.engines.control({ failLoad: "no library" });
    await expect(ask()).rejects.toMatchObject({ code: 503 });
    expect(requests).toEqual([]);
  });

  it("C27 asks the endpoint for each piece", async () => {
    const paths = [
      [base, "/v1/audio/transcriptions"],
      [`${base}/v1`, "/v1/audio/transcriptions"],
      [`${base}/custom/audio/transcriptions`, "/custom/audio/transcriptions"],
    ];
    for (const [endpoint, path] of paths) {
      await stack.settings.update({ backend: "remote", endpoint, model: "remote-model", credential: "the-key" });
      expect(await ask()).toEqual({ text: said, engine: "remote", device: null });
      const request = requests.at(-1)!;
      expect([request.url, request.key]).toEqual([path, "Bearer the-key"]);
      expect(request.body).toContain("remote-model");
    }
    for (const code of [302, 500]) {
      status = code;
      const before = requests.length;
      await expect(ask()).rejects.toMatchObject({ code: 502, message: expect.not.stringContaining("the-key") });
      expect(requests.length).toBe(before + 1);
    }
  });

  it("C28 gives for-os a file and removes it", async () => {
    const seen: { file: string; mode: number; rate: number }[] = [];
    let behaviour: "text" | "fail" | "hang" = "text";
    const module = {
      createEngine: () => ({
        prepare: async () => undefined,
        dispose: async () => undefined,
        transcript: async (_context: unknown, session: { file: string }) => {
          const { readFileSync } = jest.requireActual<typeof import("node:fs")>("node:fs");
          seen.push({
            file: session.file,
            mode: statSync(dirname(session.file)).mode & 0o777,
            rate: readFileSync(session.file).readUInt32LE(24),
          });
          if (behaviour === "fail") throw new Error("model failed");
          if (behaviour === "hang") await new Promise(() => undefined);
          return { text: "light" };
        },
      }),
      createEngineContext: () => ({}),
      createRuntime: () => ({}),
    };
    await stack.close();
    stack = await voiceStack({ transcription: { load: async () => module as never } });
    await stack.settings.update({ backend: "native" });
    expect(await ask()).toEqual({ text: "light", engine: "native", device: null });
    behaviour = "fail";
    await expect(ask()).rejects.toMatchObject({ code: 503 });
    behaviour = "hang";
    const caller = new AbortController();
    const running = stack.transcription.transcribe(piece(), caller.signal).catch((error) => error);
    await until(() => seen.length === 3);
    caller.abort();
    expect(await running).toMatchObject({ code: 499 });
    expect(seen.map((call) => [call.mode, call.rate, existsSync(dirname(call.file))])).toEqual([
      [0o700, 16000, false],
      [0o700, 16000, false],
      [0o700, 16000, false],
    ]);
  });

  it("C31 keeps speech and key out of the log", async () => {
    const lines: string[] = [];
    const keep = (...parts: unknown[]) => void lines.push(parts.map((part) => JSON.stringify(part) ?? "").join(" "));
    const spies = (["log", "info", "debug", "warn", "error", "trace"] as const).map((name) =>
      jest.spyOn(console, name).mockImplementation(keep)
    );
    const out = jest.spyOn(process.stdout, "write").mockImplementation((chunk) => (keep(String(chunk)), true));
    Logging.setConfig({ level: LogLevel.silly });
    try {
      said = "segredo falado";
      await stack.settings.update({ backend: "remote", endpoint: base, credential: "chave-muito-secreta" });
      expect((await ask()).text).toBe("segredo falado");
      status = 500;
      await ask().catch(() => undefined);
    } finally {
      for (const spy of [...spies, out]) spy.mockRestore();
      Logging.setConfig({ level: LogLevel.info });
    }
    const log = lines.join("\n");
    expect(log).toContain("Transcribed a piece");
    expect(log).not.toContain("segredo falado");
    expect(log).not.toContain("chave-muito-secreta");
  });
});
