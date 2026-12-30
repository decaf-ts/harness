import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { statSync, existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { dirname } from "node:path";
import type { AddressInfo } from "node:net";
import { RamAdapter } from "@decaf-ts/core/ram";
import { Logging, LogLevel } from "@decaf-ts/logging";
import { engineTimeoutMs } from "../../src/backend/engines/wav.js";
import { VOICE_FOR_OS_MAX_SECONDS, VOICE_PIECE_SECONDS } from "../../src/shared/models/VoiceSettings.js";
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

  const described = async (locale?: string) =>
    stack.transcription.describe(await stack.settings.get(), locale);
  /** The engine used and why it is not the chosen one. */
  const used = async (locale?: string) => {
    const { resolved, fallback } = await described(locale);
    return fallback ? [resolved, fallback] : [resolved];
  };
  /** for-os whose model does what the test says. */
  const lightThat = (transcript: () => Promise<{ text: string }>) => ({
    createEngine: () => ({ prepare: async () => undefined, dispose: async () => undefined, transcript }),
    createEngineContext: () => ({}),
    createRuntime: () => ({}),
  });
  const rebuild = async (transcription: NonNullable<Parameters<typeof voiceStack>[0]>["transcription"]) => {
    await stack.close();
    stack = await voiceStack({ transcription });
  };

  it("P2 falls to the browser and to no other engine", async () => {
    let forOs = true;
    await rebuild({ load: async () => (forOs ? ({} as never) : null), ffmpeg: undefined });
    stack.health.attach(stack.installer, { env: { PATH: "" } });
    const browser = (reason: string) => ["browser", `voice.engine.${reason}`];
    // The real check of the health list, on a lookup path with nothing in it.
    expect(await used()).toEqual(browser("noFfmpeg"));
    forOs = false;
    expect(await used()).toEqual(browser("noForOs"));
    // Every other engine ready changes nothing for the chosen one.
    stack.installer.ready(...PARAKEET, ...WHISPER);
    await stack.settings.update({ whisperModel: "turbo", endpoint: base });
    expect(await used()).toEqual(browser("noForOs"));

    await stack.settings.update({ backend: "whisper" });
    expect(await used()).toEqual(["whisper"]);
    // Downloaded and not active.
    await stack.settings.update({ whisperModel: "" });
    expect(await used()).toEqual(browser("noActiveModel"));
    // Active and not on the disk.
    await stack.settings.update({ whisperModel: "small" });
    expect(await used()).toEqual(browser("noModel"));
    await stack.settings.update({ whisperModel: "turbo" });
    const engine = vi.spyOn(stack.models, "engineReady").mockResolvedValue(false);
    expect(await used()).toEqual(browser("noEngine"));
    await stack.settings.update({ backend: "parakeet" });
    expect(await used()).toEqual(browser("noEngine"));
    engine.mockRestore();
    expect(await used()).toEqual(["parakeet"]);
    const model = vi.spyOn(stack.models, "modelReady").mockResolvedValue(false);
    expect(await used()).toEqual(browser("noModel"));
    model.mockRestore();

    await stack.settings.update({ backend: "remote" });
    expect(await used()).toEqual(["remote"]);
    await stack.settings.update({ endpoint: "" });
    expect(await used()).toEqual(browser("noEndpoint"));
    await expect(ask()).rejects.toMatchObject({ code: 422 });
    expect(stack.engines.calls()).toEqual([]);
    await stack.settings.update({ backend: "browser" });
    expect(await used()).toEqual(["browser"]);
    await expect(ask()).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining("The browser is the engine: no audio comes to the server"),
    });
  });

  it("D1 hides and refuses the browser engine in the desktop app", async () => {
    await rebuild({ desktop: true });
    await stack.settings.update({ backend: "browser" });
    expect(await used()).toEqual(["browser", "voice.engine.noBrowser"]);
    await stack.settings.update({ backend: "remote", endpoint: base });
    expect(await used()).toEqual(["remote"]);
  });

  it("T1 the server stays responsive while a local engine transcribes", async () => {
    stack.installer.ready(...WHISPER);
    await stack.settings.update({ backend: "whisper", whisperModel: "turbo" });
    stack.engines.control({ silent: true });
    const caller = new AbortController();
    const running = stack.transcription.transcribe(piece(), caller.signal).catch((error) => error);
    // The event loop answers other work while the engine child holds the piece.
    const ticked = await Promise.race([
      new Promise((resolve) => setTimeout(() => resolve("tick"), 50)),
      new Promise((resolve) => setTimeout(() => resolve("slow"), 2_000)),
    ]);
    expect(ticked).toBe("tick");
    const answer = await described();
    expect(answer.resolved).toBe("whisper");
    caller.abort();
    await running;
  });

  it("S7 gives one reason for any unknown language", async () => {
    await rebuild({ load: async () => ({}) as never });
    for (const locale of ["pt", "zh-CN", "ja", "ru"]) expect(await used(locale)).toEqual(["browser", "voice.engine.noLanguage"]);
  });

  it("P3 leaves Portuguese to the browser", async () => {
    await rebuild({ load: async () => ({}) as never });
    const portuguese = ["browser", "voice.engine.noLanguage"];
    for (const locale of ["pt", "pt-BR", "pt_PT"]) expect(await used(locale)).toEqual(portuguese);
    expect(await used("en")).toEqual(["native"]);
    expect(await used("en-US")).toEqual(["native"]);
    expect(await used("zh-CN")).toEqual(["browser", "voice.engine.noLanguage"]);
    // Without a language of the application, or with one that is no tag, detection stays with for-os.
    for (const locale of [undefined, "", "português, por favor", "x".repeat(40)]) {
      expect(await used(locale)).toEqual(["native"]);
    }
    await expect(stack.transcription.transcribe(piece(), signal(), "pt-BR")).rejects.toMatchObject({ code: 503 });
    await stack.settings.update({ language: "en" });
    expect(await used("pt-BR")).toEqual(["native"]);
    await stack.settings.update({ language: "pt" });
    expect(await used("en")).toEqual(portuguese);
    await stack.settings.update({ backend: "browser" });
    expect(await used("pt")).toEqual(["browser"]);
  });

  it("P4 uses the browser after an engine that failed", async () => {
    let behaviour: "fail" | "hang" | "text" = "fail";
    const module = lightThat(async () => {
      if (behaviour === "fail") throw new Error("no cactus");
      if (behaviour === "hang") await new Promise(() => undefined);
      return { text: "light" };
    });
    await rebuild({ timeoutMs: 1500, load: async () => module as never });
    stack.installer.ready(...WHISPER);
    await stack.settings.update({ whisperModel: "turbo" });
    const browser = ["browser", "voice.engine.unavailable"];
    await expect(ask()).rejects.toMatchObject({ code: 503, message: expect.stringContaining("voice.engine.failed:native:no cactus") });
    expect(await used()).toEqual(browser);
    // The second try of the client says the same, and no other engine is taken.
    await expect(ask()).rejects.toMatchObject({
      code: 409,
      message: expect.stringMatching(/voice\.engine\.failed:native:no cactus$/),
    });
    expect(stack.engines.calls()).toEqual([]);
    // A change of the settings, or of the installs, asks it again.
    behaviour = "text";
    await stack.settings.update({ keywords: "again" });
    expect((await ask()).engine).toBe("native");
    behaviour = "hang";
    await expect(ask()).rejects.toMatchObject({ code: 504 });
    expect(await used()).toEqual(browser);
    stack.installer.ready(...PARAKEET);
    expect(await used()).toEqual(["native"]);

    // Whisper that does not load is left out the same way.
    await stack.settings.update({ backend: "whisper" });
    stack.engines.control({ failLoad: "no library" });
    await expect(ask()).rejects.toMatchObject({ code: 503 });
    expect(await used()).toEqual(browser);

    // A server that answers an error stays, and says it each time.
    await stack.settings.update({ backend: "remote", endpoint: base });
    status = 500;
    for (let attempt = 0; attempt < 2; attempt += 1) await expect(ask()).rejects.toMatchObject({ code: 502 });
    expect(await used()).toEqual(["remote"]);
  });

  it("P5 saves the remote engine without an address", async () => {
    expect((await stack.settings.update({ backend: "remote" })).backend).toBe("remote");
    expect((await stack.settings.get()).backend).toBe("remote");
    expect(await used()).toEqual(["browser", "voice.engine.noEndpoint"]);
    await stack.settings.update({ endpoint: base });
    expect(await used()).toEqual(["remote"]);
    expect((await ask()).engine).toBe("remote");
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
    await stack.settings.update({ keywords: "again" });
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
      vi.spyOn(console, name).mockImplementation(keep)
    );
    const out = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => (keep(String(chunk)), true));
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
    expect(log).toContain("Transcribed a recording");
    expect(log).not.toContain("segredo falado");
    expect(log).not.toContain("chave-muito-secreta");
  });

  /** A second endpoint, another origin: what it receives. */
  async function other() {
    const keys: (string | undefined)[] = [];
    const second = createServer((request, response) => {
      request.resume();
      request.on("end", () => {
        keys.push(request.headers.authorization);
        response.end(JSON.stringify({ text: "x" }));
      });
    });
    await new Promise<void>((resolve) => second.listen(0, "127.0.0.1", resolve));
    const url = `http://127.0.0.1:${(second.address() as AddressInfo).port}`;
    return { url, keys, close: () => new Promise((resolve) => second.close(resolve)) };
  }

  const own = "${credential:HARNESS_VOICE_API_KEY}";

  it("R1 keeps a saved key at the origin it was typed for", async () => {
    const second = await other();
    try {
      await stack.settings.update({ backend: "remote", endpoint: base, credential: "key-of-first" });
      for (const patch of [{ endpoint: second.url }, { endpoint: second.url, credential: own }]) {
        await expect(stack.settings.update(patch)).rejects.toMatchObject({
          code: 400,
          message: expect.stringContaining("credential"),
        });
      }
      // Emptying the address does not free the key either.
      await stack.settings.update({ backend: "browser", endpoint: "" });
      await expect(stack.settings.update({ endpoint: second.url })).rejects.toMatchObject({ code: 400 });
      await stack.settings.update({ endpoint: base, credential: "key-of-first" });
      await stack.settings.update({ backend: "remote", endpoint: `${base}/v1`, credential: own });
      await ask();
      expect(requests.at(-1)!.key).toBe("Bearer key-of-first");

      // A row that cannot be saved leaves no new key beside the old host.
      const repo = (stack.settings as any).repo();
      const failing = vi.spyOn(repo, "update").mockRejectedValueOnce(new Error("disk full"));
      await expect(stack.settings.update({ endpoint: second.url, credential: "key-of-second" })).rejects.toThrow();
      failing.mockRestore();
      expect(stack.secrets.stored.get("HARNESS_VOICE_API_KEY")).toBe("key-of-first");

      await stack.settings.update({ endpoint: second.url, credential: "key-of-second" });
      await ask();
      expect(second.keys).toEqual(["Bearer key-of-second"]);
      await stack.settings.update({ endpoint: base, credential: "" });
      await ask();
      expect(requests.at(-1)!.key).toBeUndefined();
    } finally {
      await second.close();
    }
  });

  it("R2 follows only the reference of its own secret", async () => {
    const foreign = "${credential:HARNESS_PROVIDER_6162_API_KEY}";
    await stack.secrets.store("HARNESS_PROVIDER_6162_API_KEY", "fake-provider-key");
    await stack.settings.update({ backend: "remote", endpoint: base });
    await expect(stack.settings.update({ credential: foreign })).rejects.toMatchObject({
      code: 400,
      message: expect.stringContaining("credential"),
    });
    // A row an earlier version stored.
    const repo = (stack.settings as any).repo();
    const row = await stack.settings.get();
    row.credential = foreign;
    await repo.update(row);
    expect(await stack.settings.resolveKey(await stack.settings.get())).toBeUndefined();
    await ask();
    expect(requests.at(-1)!.key).toBeUndefined();
  });

  /** for-os that notes the seconds of each file it gets. */
  function lightModel(heard: number[]) {
    return {
      createEngine: () => ({
        prepare: async () => undefined,
        dispose: async () => undefined,
        transcript: async (_context: unknown, session: { file: string }) => {
          heard.push((readFileSync(session.file).length - 44) / 32_000);
          return { text: `light ${heard.length}` };
        },
      }),
      createEngineContext: () => ({}),
      createRuntime: () => ({}),
    };
  }

  const inPieces = async (heard: number[]) => {
    await stack.close();
    stack = await voiceStack({ transcription: { load: async () => lightModel(heard) as never } });
    stack.installer.ready(...PARAKEET, ...WHISPER);
  };

  it("N3 gives each engine the recording it takes", async () => {
    const forOs: number[] = [];
    await inPieces(forOs);
    const pieces = () => stack.engines.calls().flatMap((call) => (call.piece ? [call.piece.seconds] : []));
    const transcribe = () => stack.transcription.transcribe(piece(65), signal());

    await stack.settings.update({ backend: "whisper", whisperModel: "turbo" });
    stack.engines.control({ text: ["all of it"] });
    expect((await transcribe()).text).toBe("all of it");
    expect(pieces()).toEqual([65]);

    await stack.settings.update({ backend: "remote", endpoint: base });
    await transcribe();
    expect(requests).toHaveLength(1);
    // The multipart body holds the whole WAV.
    expect(requests[0].body.length).toBeGreaterThan(65 * 32_000);

    await stack.settings.update({ backend: "native" });
    expect((await transcribe()).text).toBe("light 1 light 2 light 3");
    expect(forOs).toHaveLength(3);
    for (const seconds of forOs) expect(seconds).toBeLessThanOrEqual(29);
    expect(forOs.reduce((sum, seconds) => sum + seconds)).toBeCloseTo(65);

    await stack.settings.update({ backend: "parakeet" });
    // Sound at every cut, so each piece begins 1 s early and its repeated word is taken out.
    stack.engines.control({ text: ["um dois", "dois três", "três quatro", "quatro cinco"] });
    const before = pieces().length;
    const loud = Buffer.from(new Int16Array(65 * 16_000).fill(8000).buffer);
    expect((await stack.transcription.transcribe(loud, signal())).text).toBe("um dois três quatro cinco");
    const parakeet = pieces().slice(before);
    expect(parakeet).toHaveLength(4);
    for (const seconds of parakeet) expect(seconds).toBeLessThanOrEqual(20);
  });

  it("N4 cuts for-os at 30 minus 1", async () => {
    expect(VOICE_PIECE_SECONDS).toEqual({ native: 30 - 1, parakeet: 20 });
    expect(VOICE_FOR_OS_MAX_SECONDS).toBe(30 - 1);
    const heard: number[] = [];
    await inPieces(heard);
    await stack.settings.update({ backend: "native" });
    await stack.transcription.transcribe(piece(29), signal());
    expect(heard).toEqual([29]);
    heard.length = 0;
    await stack.transcription.transcribe(piece(30), signal());
    expect(heard).toHaveLength(2);
  });

  it("N7 gives a long recording more time", async () => {
    expect(engineTimeoutMs(piece(1))).toBe(120_000);
    expect(engineTimeoutMs(piece(600))).toBe(1_200_000);
    // The same with a shorter least time, against an endpoint that takes 400 ms.
    await stack.close();
    stack = await voiceStack({ transcription: { timeoutMs: 100 } });
    const slow = createServer((request, response) => {
      request.resume();
      request.on("end", () => setTimeout(() => response.end(JSON.stringify({ text: "late" })), 400));
    });
    await new Promise<void>((resolve) => slow.listen(0, "127.0.0.1", resolve));
    try {
      await stack.settings.update({
        backend: "remote",
        endpoint: `http://127.0.0.1:${(slow.address() as AddressInfo).port}`,
      });
      await expect(stack.transcription.transcribe(piece(0.1), signal())).rejects.toMatchObject({ code: 504 });
      expect((await stack.transcription.transcribe(piece(1), signal())).text).toBe("late");
      // A length whose two times is not a whole number of milliseconds.
      const uneven = piece(65 + 1 / 16_000);
      expect(Number.isInteger(engineTimeoutMs(uneven))).toBe(true);
      expect((await stack.transcription.transcribe(uneven, signal())).text).toBe("late");
    } finally {
      await new Promise((resolve) => slow.close(resolve));
    }

    // for-os has the same limit, and the recording after it still runs.
    let hang = true;
    const light = {
      createEngine: () => ({
        prepare: async () => undefined,
        dispose: async () => undefined,
        transcript: async () => (hang ? new Promise<never>(() => undefined) : { text: "next" }),
      }),
      createEngineContext: () => ({}),
      createRuntime: () => ({}),
    };
    await stack.close();
    stack = await voiceStack({ transcription: { timeoutMs: 100, load: async () => light as never } });
    await stack.settings.update({ backend: "native" });
    await expect(stack.transcription.transcribe(piece(0.1), signal())).rejects.toMatchObject({ code: 504 });
    hang = false;
    await stack.settings.update({ keywords: "again" });
    expect((await stack.transcription.transcribe(piece(0.1), signal())).text).toBe("next");
  });
});
