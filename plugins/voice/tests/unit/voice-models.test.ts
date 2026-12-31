import { afterEach, beforeAll, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { RamAdapter } from "@decaf-ts/core/ram";
import { VoiceModelsController } from "../../src/backend/http/VoiceModelsController.js";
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

  /** Whisper with `base` (active) and `small` on the disk, and `turbo` held while it downloads. */
  async function replacing(active = "base") {
    stack = await voiceStack();
    stack.installer.ready("voice.engine.whisper");
    for (const id of ["base", "small"]) await stack.models.install(id);
    await until(async () => (await stack.models.state("small")).state === "ready");
    await stack.settings.update({ backend: "whisper", whisperModel: active });
    stack.installer.held.add("voice.model.turbo");
  }
  const folder = (id: string) => stack.installer.path("models/whisper", id);
  const state = async (id: string) => (await stack.models.state(id)).state;
  const activeModel = async () => (await stack.settings.get()).whisperModel;
  /** Ends the held download of `turbo` as the installer would. */
  async function end(how: "ready" | "failed" = "ready", code?: string) {
    if (how === "ready") {
      mkdirSync(folder("turbo"), { recursive: true });
      stack.installer.ready("voice.model.turbo");
    } else {
      (stack.installer as any).states.set("voice.model.turbo", { id: "voice.model.turbo", state: how, code });
    }
  }
  const later = () => new Promise((resolve) => setTimeout(resolve, 60));

  it("R3 removes the old models at the end", async () => {
    await replacing();
    await stack.models.install("turbo", ["base", "small"]);
    await later();
    // The model clicked is selected at once, while its download runs.
    expect([existsSync(folder("base")), existsSync(folder("small")), await activeModel()]).toEqual([true, true, "turbo"]);
    await end();
    await until(async () => (await state("turbo")) === "ready");
    expect([existsSync(folder("base")), existsSync(folder("small"))]).toEqual([false, false]);
  });

  it("R3 removes the old models after an engine installed first", async () => {
    stack = await voiceStack();
    mkdirSync(folder("base"), { recursive: true });
    await stack.models.install("turbo", ["base"]);
    await until(async () => (await state("turbo")) === "ready");
    expect(stack.installer.started).toEqual(["voice.engine.whisper", "voice.model.turbo"]);
    expect(existsSync(folder("base"))).toBe(false);
  });

  it("R4 keeps the old models when the download does not end well", async () => {
    for (const how of ["failed", "verify", "cancel", "again"]) {
      await stack?.close();
      await replacing();
      await stack.models.install("turbo", ["base", "small"]);
      if (how === "cancel") await stack.models.cancel("turbo");
      else if (how === "again") {
        await stack.models.install("turbo");
        await end();
      } else await end("failed", how);
      await later();
      // A later install without `replace` removes nothing.
      await stack.models.install("turbo");
      await end();
      await later();
      expect([how, existsSync(folder("base")), existsSync(folder("small")), await activeModel()]).toEqual([how, true, true, "turbo"]);
    }
  });

  it("R5 selects the model at the click and keeps it active when it is ready", async () => {
    for (const active of ["base", "tiny"]) {
      await stack?.close();
      await replacing(active);
      const updates: unknown[] = [];
      const update = stack.settings.update.bind(stack.settings);
      vi.spyOn(stack.settings, "update").mockImplementation((patch: any, ...args: any[]) => {
        updates.push([patch.whisperModel, existsSync(folder("base"))]);
        return update(patch, ...args);
      });
      await stack.models.install("turbo", ["base"]);
      // Selected at the click, while the old one is still on the disk.
      expect(await activeModel()).toBe("turbo");
      expect(updates).toEqual([["turbo", true]]);
      await end();
      await until(async () => (await state("turbo")) === "ready");
      expect([await activeModel(), (await stack.settings.get()).backend]).toEqual(["turbo", "whisper"]);
    }
  });

  it("R4 removes nothing when cancelled right as the download ends", async () => {
    await replacing();
    await stack.models.install("turbo", ["base"]);
    await end();
    await stack.models.cancel("turbo");
    await later();
    expect([existsSync(folder("base")), await activeModel(), await state("turbo")]).toEqual([true, "turbo", "ready"]);
  });

  it("R5 keeps a model removed by hand and downloaded again", async () => {
    await replacing();
    await stack.models.install("turbo", ["base"]);
    await stack.models.remove("base");
    await stack.models.install("base");
    await until(async () => (await state("base")) === "ready");
    await stack.settings.update({ whisperModel: "base" });
    await end();
    await until(async () => (await state("turbo")) === "ready");
    await later();
    expect([existsSync(folder("base")), await activeModel()]).toEqual([true, "base"]);
  });

  it("R5 keeps one of two models that replace each other", async () => {
    await replacing();
    stack.installer.held.add("voice.model.large");
    const release = stack.models.use("base");
    await Promise.all([
      stack.models.install("turbo", ["base", "large"]),
      stack.models.install("large", ["base", "turbo"]),
    ]);
    mkdirSync(folder("large"), { recursive: true });
    stack.installer.ready("voice.model.large");
    await end();
    await until(async () => (await state("turbo")) !== "verifying" && (await state("large")) !== "verifying");
    release();
    await until(() => !existsSync(folder("base")));
    await later();
    const left = ["turbo", "large"].filter((id) => existsSync(folder(id)));
    expect(left).toHaveLength(1);
    expect(await activeModel()).toBe(left[0]);
  });

  it("R6 waits for a model in use", async () => {
    await replacing();
    const release = stack.models.use("base");
    await stack.models.install("turbo", ["base", "tiny"]);
    await end();
    await until(async () => (await state("turbo")) === "ready");
    await later();
    expect([existsSync(folder("base")), await activeModel()]).toEqual([true, "turbo"]);
    const removing = async () => (await stack.models.list()).filter((model) => model.removing).map((model) => model.id);
    expect(await removing()).toEqual(["tiny", "base"]);
    release();
    await until(() => !existsSync(folder("base")));
    await until(async () => !(await removing()).length);

    // One that cannot be removed stays, the new one is ready and the log says it.
    await stack.close();
    await replacing();
    const remove = stack.models.remove.bind(stack.models);
    const logged: string[] = [];
    const spies = (["log", "warn", "error", "info", "debug"] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => void logged.push(parts.join(" ")))
    );
    vi.spyOn(stack.models, "remove").mockImplementation(async (id: string, ...args: any[]) => {
      if (id === "base") throw new Error("EACCES");
      return remove(id, ...args);
    });
    await stack.models.install("turbo", ["base", "small"]);
    await end();
    await until(async () => (await state("turbo")) === "ready");
    spies.forEach((spy) => spy.mockRestore());
    expect([existsSync(folder("base")), existsSync(folder("small")), await state("turbo")]).toEqual([true, false, "ready"]);
    expect(logged.join("\n")).toContain("An old voice model was not removed");
  });

  it("R6 stops waiting when the plugin goes off", async () => {
    await replacing();
    stack.models.use("base");
    await stack.models.install("turbo", ["base"]);
    await end();
    await until(async () => (await state("turbo")) === "ready");
    const remove = vi.spyOn(stack.models, "remove");
    await stack.close();
    await later();
    remove.mockClear();
    await later();
    expect(remove).not.toHaveBeenCalled();
  });

  it("R7 refuses a wrong list", async () => {
    await replacing();
    const started = stack.installer.started.length;
    const controller = new VoiceModelsController(undefined as never);
    const local = { socket: { remoteAddress: "127.0.0.1" } };
    for (const replace of [["huge"], [PARAKEET_MODEL_ID], ["turbo"], "base", [1], null]) {
      await expect(controller.install("turbo", local, { replace })).rejects.toMatchObject({ code: 400 });
    }
    await expect(stack.models.install(PARAKEET_MODEL_ID, ["base"])).rejects.toMatchObject({ code: 400 });
    expect(() => controller.install("turbo", { socket: { remoteAddress: "10.0.0.2" } }, { replace: ["base"] })).toThrow(
      expect.objectContaining({ code: 403 })
    );
    expect(stack.installer.started).toHaveLength(started);
  });
});
