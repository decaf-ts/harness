import "reflect-metadata";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { RamAdapter } from "@decaf-ts/core/ram";
import { PARAKEET_MODEL_ID, VOICE_MODELS } from "../../src/shared/catalog.js";
import { piece, until, voiceStack } from "./support.js";

describe("voice models", () => {
  let stack: Awaited<ReturnType<typeof voiceStack>>;

  beforeAll(async () => {
    await new RamAdapter({}, "voice-models");
  });

  afterEach(async () => {
    await stack.close();
  });

  const GB = 1024 ** 3;
  const nvidia = async () => ({ vendor: "nvidia" as const, name: "card", computeCapability: 8.9 });

  it("C4 lists the models and recommends one", async () => {
    stack = await voiceStack({ models: { totalRamBytes: 32 * GB, cpuCores: 8, locale: "pt-BR", card: async () => null } });
    const list = await stack.models.list();
    expect(list.map((model) => [model.id, model.bytes])).toEqual([
      ["tiny", 77691713],
      ["base", 147951465],
      ["small", 487601967],
      ["medium", 1533763059],
      ["large", 3095033483],
      ["turbo", 1624555275],
      [PARAKEET_MODEL_ID, 671607391],
    ]);
    const recommended = async (options: object) => {
      await stack.close();
      stack = await voiceStack({ models: { totalRamBytes: 32 * GB, cpuCores: 8, card: async () => null, ...options } });
      return (await stack.models.list()).filter((model) => model.recommended).map((model) => model.id);
    };
    expect(await recommended({ totalRamBytes: 4 * GB })).toEqual(["base"]);
    expect(await recommended({ cpuCores: 2 })).toEqual(["base"]);
    expect(await recommended({ card: nvidia })).toEqual(["turbo"]);
    expect(await recommended({ locale: "pt-BR" })).toEqual([PARAKEET_MODEL_ID]);
    expect(await recommended({ locale: "ja-JP" })).toEqual(["small"]);
  });

  it("C5 installs a model in the models folder", async () => {
    stack = await voiceStack();
    await stack.models.install("turbo");
    await until(async () => (await stack.models.state("turbo")).state === "ready");
    expect(stack.installer.started).toEqual(["voice.engine.whisper", "voice.model.turbo"]);
    const plan = stack.installer.plans.get("voice.model.turbo") as any;
    expect([plan.destination, plan.downloads[0].hash.sha256]).toEqual([
      "models/whisper/turbo",
      "1fc70f774d38eb169993ac391eea357ef47c88757ef72ee5943879b7e8e2bc69",
    ]);
    const parakeet = stack.installer.plans.get(`voice.model.${PARAKEET_MODEL_ID}`) as any;
    expect([parakeet.destination, parakeet.downloads.length]).toEqual([
      `models/parakeet/${PARAKEET_MODEL_ID}`,
      4,
    ]);
    expect(VOICE_MODELS).toHaveLength(7);
  });

  async function installed() {
    stack = await voiceStack();
    stack.installer.ready("voice.engine.whisper");
    await stack.models.install("base");
    await until(async () => (await stack.models.state("base")).state === "ready");
    const folder = stack.installer.path("models/whisper/base");
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${folder}/ggml-base.bin`, "x");
    await stack.settings.update({ backend: "whisper", whisperModel: "base" });
    return folder;
  }

  it("C6 removes a model", async () => {
    const folder = await installed();
    expect((await stack.models.remove("base")).state).toBe("absent");
    expect(existsSync(folder)).toBe(false);
    expect((await stack.settings.get()).whisperModel).toBe("");
  });

  it("C7 keeps a model in use", async () => {
    const folder = await installed();
    stack.engines.control({ silent: true });
    const caller = new AbortController();
    const running = stack.transcription.transcribe(piece(), caller.signal).catch((error) => error);
    await until(() => stack.engines.calls().length);
    await expect(stack.models.remove("base")).rejects.toMatchObject({ code: 409 });
    caller.abort();
    await running;

    stack.installer.held.add("voice.model.small");
    await stack.models.install("small");
    await expect(stack.models.remove("small")).rejects.toMatchObject({ code: 409 });
    expect(existsSync(folder)).toBe(true);
    await expect(stack.models.remove("huge")).rejects.toMatchObject({ code: 404 });
  });

  it("C32 the health list has the engines", async () => {
    stack = await voiceStack({ gpu: { run: async () => "card, 8.9\n" } });
    // The model row is there only for an engine that has a model.
    await stack.settings.update({ backend: "whisper" });
    const ids = async () => (await stack.health.list()).items.map((row) => row.id);
    await until(async () => (await ids()).includes("gpu"));
    expect(await ids()).toEqual(["ffmpeg", "for-os", "whisper-engine", "parakeet-engine", "model", "gpu"]);
  });

  it("R3 says that the engine of a model failed to install", async () => {
    stack = await voiceStack();
    (stack.installer.plans.get("voice.engine.whisper") as any).verify = async () => {
      throw new Error("does not load");
    };
    await stack.models.install("base");
    await until(async () => (await stack.models.state("base")).state !== "downloading");
    expect(await stack.models.state("base")).toEqual({ id: "base", state: "failed", code: "verify" });
    // Another model was never asked for.
    expect((await stack.models.state("tiny")).state).toBe("absent");
    await stack.models.cancel("base");
    expect((await stack.models.state("base")).state).toBe("absent");
  });

  it("R4 keeps the engine install another model waits for", async () => {
    stack = await voiceStack();
    stack.installer.held.add("voice.engine.whisper");
    await stack.models.install("base");
    await stack.models.install("tiny");
    await stack.models.cancel("base");
    expect((await stack.models.state("tiny")).state).toBe("downloading");
    expect((await stack.installer.state("voice.engine.whisper")).state).toBe("downloading");
    await stack.models.cancel("tiny");
    expect((await stack.installer.state("voice.engine.whisper")).state).toBe("absent");
  });

  it("warns about a missing model only for the engines that have one", async () => {
    stack = await voiceStack();
    const row = async () => (await stack.health.list()).items.find((item) => item.id === "model");
    for (const backend of ["native", "browser", "remote"]) {
      await stack.settings.update({ backend });
      expect(await row()).toBeUndefined();
    }
    for (const backend of ["whisper", "parakeet"]) {
      await stack.settings.update({ backend });
      expect(await row()).toMatchObject({ ok: false, detail: "voice.health.model.missing" });
    }
  });
});
