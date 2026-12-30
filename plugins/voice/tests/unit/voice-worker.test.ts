import { afterEach, beforeAll, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { existsSync } from "node:fs";
import { dirname } from "node:path";
import { RamAdapter } from "@decaf-ts/core/ram";
import { PARAKEET_MODEL_ID } from "../../src/shared/catalog.js";
import { gone, piece, voiceStack } from "./support.js";

describe("voice local engines", () => {
  let stack: Awaited<ReturnType<typeof voiceStack>>;
  const signal = () => new AbortController().signal;

  beforeAll(async () => {
    await new RamAdapter({}, "voice-worker");
  });

  afterEach(async () => {
    vi.useRealTimers();
    await stack.close();
  });

  async function start(patch: object, options: Parameters<typeof voiceStack>[0] = {}) {
    stack = await voiceStack(options);
    stack.installer.ready(
      "voice.engine.whisper",
      "voice.engine.parakeet",
      "voice.model.base",
      `voice.model.${PARAKEET_MODEL_ID}`
    );
    await stack.settings.update({ backend: "whisper", whisperModel: "base", ...patch });
  }

  const pieces = () => stack.engines.calls().flatMap((call) => (call.piece ? [call.piece] : []));
  const loads = () => stack.engines.calls().flatMap((call) => (call.load ? [call.load] : []));
  const callsPid = () => stack.engines.calls().at(-1)!.pid;

  it("C8 whisper gets the model and the language", async () => {
    await start({ language: "pt" });
    await stack.transcription.transcribe(piece(), signal());
    await stack.settings.update({ language: "auto" });
    await stack.transcription.transcribe(piece(), signal());
    expect(pieces().map((call) => call.language)).toEqual(["pt", "auto"]);
    expect(loads()[0]!.options).toMatchObject({
      filePath: stack.installer.path("models/whisper/base/ggml-base.bin"),
    });
  });

  it("C9 parakeet runs on the processor", async () => {
    await start({ backend: "parakeet", language: "pt" });
    expect(await stack.transcription.transcribe(piece(), signal())).toEqual({
      text: "piece",
      engine: "parakeet",
      device: "cpu",
    });
    const model = (loads()[0]!.options as any).modelConfig;
    const folder = stack.installer.path(`models/parakeet/${PARAKEET_MODEL_ID}`);
    expect([model.transducer, model.tokens, model.provider, "language" in model]).toEqual([
      {
        encoder: `${folder}/encoder.int8.onnx`,
        decoder: `${folder}/decoder.int8.onnx`,
        joiner: `${folder}/joiner.int8.onnx`,
      },
      `${folder}/tokens.txt`,
      "cpu",
      false,
    ]);
  });

  it("C10 loads the model once for a dictation", async () => {
    await start({});
    stack.engines.control({ text: ["one", "two", "three"] });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "process.hrtime", "captureStackTrace", "requestAnimationFrame", "cancelAnimationFrame", "requestIdleCallback", "cancelIdleCallback", "performance", "Date"] });
    const answers = await Promise.all([1, 2, 3].map(() => stack.transcription.transcribe(piece(), signal())));
    expect(answers.map((answer) => answer.text)).toEqual(["one", "two", "three"]);
    const pids = new Set(stack.engines.calls().map((call) => call.pid));
    expect([pids.size, loads().length]).toEqual([1, 1]);
    const [pid] = pids;
    // The timing log has what it needs: load time, inference time and whether the warm child was reused.
    const worker = (stack.transcription as unknown as { worker: { process: { loadMs?: number; lastMs: number; calls: number } } }).worker.process;
    expect(worker.calls).toBe(3);
    expect(worker.loadMs).toBeGreaterThanOrEqual(0);
    expect(worker.lastMs).toBeGreaterThanOrEqual(0);
    // A save that changes no engine choice keeps the warm child.
    await stack.settings.update({ keywords: "keep" });
    await stack.transcription.transcribe(piece(), signal());
    expect(callsPid()).toBe(pid);
    // Another model restarts it.
    stack.installer.ready("voice.model.turbo");
    await stack.settings.update({ whisperModel: "turbo" });
    await stack.transcription.transcribe(piece(), signal());
    const restarted = callsPid();
    expect(restarted).not.toBe(pid);
    await vi.advanceTimersByTimeAsync(299_000);
    expect(() => process.kill(restarted, 0)).not.toThrow();
    await vi.advanceTimersByTimeAsync(1_000);
    vi.useRealTimers();
    expect(await gone(restarted)).toBe(true);
  });

  it("C11 leaves nothing behind", async () => {
    const left = async () => {
      const call = stack.engines.calls().at(-1)!;
      expect(await gone(call.pid)).toBe(true);
    };
    await start({});
    await stack.transcription.transcribe(piece(), signal());
    const folder = dirname(pieces()[0]!.file);
    expect(existsSync(pieces()[0]!.file)).toBe(false);

    // The caller goes away while the engine works.
    stack.engines.control({ silent: true });
    const caller = new AbortController();
    const running = stack.transcription.transcribe(piece(), caller.signal).catch((error) => error);
    await new Promise((resolve) => setTimeout(resolve, 100));
    caller.abort();
    expect(await running).toMatchObject({ code: 499 });
    await left();
    expect(existsSync(folder)).toBe(false);

    // The plugin goes off with a warm process.
    await stack.close();
    await start({});
    stack.engines.control({});
    await stack.transcription.transcribe(piece(), signal());
    const warm = dirname(pieces()[0]!.file);
    const { pid } = stack.engines.calls().at(-1)!;
    await stack.close();
    expect(await gone(pid)).toBe(true);
    expect(existsSync(warm)).toBe(false);

    // The process crashes.
    await start({});
    await stack.transcription.transcribe(piece(), signal());
    const crashed = dirname(pieces()[0]!.file);
    stack.engines.control({ crash: true });
    await expect(stack.transcription.transcribe(piece(), signal())).rejects.toMatchObject({ code: 503 });
    await left();
    expect(existsSync(crashed)).toBe(false);
  });

  it("C12 names why there is no text", async () => {
    await start({ whisperModel: "" }, { transcription: { timeoutMs: 1500 } });
    const ask = () => stack.transcription.transcribe(piece(), signal());
    await expect(ask()).rejects.toMatchObject({ code: 422, message: expect.stringContaining("noActiveModel") });
    await stack.settings.update({ whisperModel: "base" });
    stack.engines.control({ failLoad: "libfoo is missing" });
    await expect(ask()).rejects.toMatchObject({ code: 503, message: expect.stringContaining("libfoo") });
    // A change of the settings asks the engine that failed again.
    await stack.settings.update({ keywords: "again" });
    stack.engines.control({ silent: true });
    await expect(ask()).rejects.toMatchObject({ code: 504, message: expect.stringContaining("in time") });
  });

  it("C17 the processor finishes the piece", async () => {
    await start({ gpuEnabled: true, gpuVariant: "cuda" }, { gpu: { run: async () => "A, 8.9\n" } });
    stack.installer.ready("voice.gpu.cuda");
    stack.engines.control({ failVariant: true, text: "from the processor" });
    expect(await stack.transcription.transcribe(piece(), signal())).toEqual({
      text: "from the processor",
      engine: "whisper",
      device: "cpu",
    });
    expect(loads().map((load) => load.variant)).toEqual(["cuda", null]);
  });
});
