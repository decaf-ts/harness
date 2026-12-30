import { beforeAll, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import manifest from "../../package.json";
import { getPluginContributions } from "@decaf-ts/ui-decorators/plugin";
import { VoiceSettings, voiceBackendOptions } from "../../src/shared/models/VoiceSettings.js";
import {
  VOICE_SECRET_NAME,
  VoiceSettingsService,
  isVoiceCredentialToken,
  voiceCredentialToken,
} from "../../src/backend/services/VoiceSettingsService.js";
import { VoiceService } from "../../src/backend/services/VoiceService.js";
import { FakeSecrets, resetVoiceServices } from "./support.js";

describe("voice settings service", () => {
  let service: VoiceSettingsService;
  let secrets: FakeSecrets;

  let adapter: RamAdapter;

  beforeAll(async () => {
    adapter = await new RamAdapter({}, "voice-settings");
  });

  beforeEach(() => {
    resetVoiceServices();
    secrets = new FakeSecrets();
    service = new VoiceSettingsService();
    service.attachSecrets(secrets as never);
  });

  it("start with the defaults and keep a valid patch", async () => {
    expect({ ...(await service.get()) }).toEqual({
      id: "voice",
      enabled: true,
      backend: "native",
      language: "auto",
      endpoint: "",
      model: "whisper-1",
      credential: "",
      device: "",
      keywords: "",
      shortcut: "F8",
      shortcutMode: "toggle",
      whisperModel: "",
      silenceSeconds: 1.5,
      noiseGate: 0.01,
      gpuEnabled: false,
      gpuVariant: "",
      gain: 1,
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: true,
      normalize: true,
      desktopDisplay: "floating",
      desktopOpacity: 0.9,
      desktopAlwaysOnTop: true,
      desktopX: null,
      desktopY: null,
    });
    const saved = await service.update({
      enabled: true,
      backend: "remote",
      language: "en",
      endpoint: "http://localhost:8080",
      silenceSeconds: "3",
    });
    expect(saved.enabled).toBe(true);
    expect(saved.backend).toBe("remote");
    expect(saved.silenceSeconds).toBe(3);
  });

  it("survive a restart: a fresh service reads the stored row", async () => {
    await service.update({ enabled: true, device: "pulse-device" });
    // The next boot builds its own service; the row is what survives.
    const stored = JSON.parse(JSON.stringify(await service.get()));
    resetVoiceServices();
    const fresh = new VoiceSettingsService();
    fresh.attachSecrets(secrets as never);
    expect({ ...(await fresh.get()) }).toEqual(stored);
    expect(stored.device).toBe("pulse-device");
  });

  it.each([
    [{ backend: "voxtype" }],
    [{ language: "xx" }],
    [{ endpoint: "notaurl" }],
    [{ endpoint: "ftp://x" }],
    [{ shortcut: "Escape" }],
    [{ shortcut: "Ctrl+F8" }],
    [{ shortcut: "KeyA" }],
    [{ shortcut: "Digit1" }],
    [{ shortcut: "Space" }],
    [{ shortcut: "F25" }],
    [{ enabled: "yes" }],
    [{ unknownField: 1 }],
    ["not-an-object"],
    [[]],
  ])("refuse %j and change nothing", async (patch) => {
    await service.update({ shortcut: "F8" });
    const before = JSON.parse(JSON.stringify(await service.get()));
    await expect(service.update(patch)).rejects.toThrow();
    expect(JSON.parse(JSON.stringify(await service.get()))).toEqual(before);
  });

  it("the shortcut accepts only F1 to F24, with a clear refusal", async () => {
    await service.update({ shortcut: "F24" });
    expect((await service.get()).shortcut).toBe("F24");
    await expect(service.update({ shortcut: "KeyA" })).rejects.toThrow(/F1 to F24/);
  });

  it("move a raw key to the secret store and keep only the reference on the row", async () => {
    const saved = await service.update({ credential: "sk-super-secret" });
    expect(saved.credential).toBe(voiceCredentialToken());
    expect(isVoiceCredentialToken(saved.credential)).toBe(true);
    expect(secrets.stored.get(VOICE_SECRET_NAME)).toBe("sk-super-secret");
    // No answer carries the key material.
    expect(JSON.stringify(saved)).not.toContain("sk-super-secret");
    const read = await service.get();
    expect(JSON.stringify(read)).not.toContain("sk-super-secret");
  });

  it("keep a stored key when a save does not touch the credential", async () => {
    await service.update({ credential: "sk-super-secret" });
    await service.update({ enabled: true });
    expect((await service.get()).credential).toBe(voiceCredentialToken());
    expect(secrets.stored.get(VOICE_SECRET_NAME)).toBe("sk-super-secret");
    expect(secrets.stored.size).toBe(1);
  });

  it("delete the stored secret when the credential is cleared", async () => {
    await service.update({ credential: "sk-super-secret" });
    await service.update({ credential: "" });
    expect(secrets.deleted).toEqual([VOICE_SECRET_NAME]);
    expect((await service.get()).credential).toBe("");
  });

  it("resolve the key only through the store, and answer nothing when it is absent", async () => {
    await service.update({ credential: "sk-super-secret" });
    const row = await service.get();
    expect(await service.resolveKey(row)).toBe("sk-super-secret");
    await service.update({ credential: "" });
    expect(await service.resolveKey(await service.get())).toBeUndefined();
  });

  it("refuse a raw key when no secret store is wired", async () => {
    // A server that never wired the store: a fresh service without `attachSecrets`.
    resetVoiceServices();
    const bare = new VoiceSettingsService();
    await expect(bare.update({ credential: "sk-super-secret" })).rejects.toThrow(/credential store/);
    expect((await service.get()).credential).toBe("");
  });

  it("notify the listeners of every persisted update, once each", async () => {
    const updates: string[] = [];
    const dispose = service.addListener((next) => updates.push(next.shortcut));
    await service.update({ shortcut: "F9" });
    dispose();
    await service.update({ shortcut: "F10" });
    expect(updates).toEqual(["F9"]);
  });

  it("declare no panel of the model and no settings block: the section is a layout of the screen", () => {
    expect(getPluginContributions(VoiceSettings, "panel")).toEqual([]);
    expect((manifest.decaf.plugin as { settings?: unknown }).settings).toBeUndefined();
  });

  it("M22 keeps the way of the shortcut", async () => {
    const status = async () => {
      const voice = new VoiceService();
      voice.attach(service);
      return (await voice.status()).shortcutMode;
    };
    for (const shortcutMode of ["hold", "toggle"]) {
      expect((await service.update({ shortcutMode })).shortcutMode).toBe(shortcutMode);
      expect((await service.get()).shortcutMode).toBe(shortcutMode);
      expect(await status()).toBe(shortcutMode);
    }
    for (const shortcutMode of ["", "press", "Hold", true, null]) {
      await expect(service.update({ shortcutMode })).rejects.toMatchObject({
        code: 400,
        message: expect.stringContaining("shortcutMode must be one of: toggle, hold"),
      });
    }
    expect((await service.get()).shortcutMode).toBe("toggle");
    await service.update({ shortcutMode: "hold" });
    // A row as the earlier version stored it: without the field.
    const old = new VoiceSettings({ id: "voice" });
    delete (old as any).shortcutMode;
    await (service as any).repo().delete("voice");
    await (service as any).repo().create(old);
    expect((await service.get()).shortcutMode).toBe("toggle");
    expect(await status()).toBe("toggle");
  });

  it("C1 an old row keeps its values", async () => {
    expect((await service.get()).backend).toBeDefined();
    const repo = (service as any).repo();
    // A row as the earlier version stored it: none of the new fields.
    const old = new VoiceSettings({ backend: "native" });
    for (const field of ["silenceSeconds", "noiseGate"] as const) delete (old as any)[field];
    await repo.update(old);
    const read = await service.get();
    expect([read.backend, read.silenceSeconds, read.noiseGate]).toEqual([
      "native",
      1.5,
      0.01,
    ]);
    const fresh = new VoiceSettings();
    expect(fresh.backend).toBe("native");
  });

  it("C2 refuses a value outside the limits", async () => {
    const wrong: Record<string, unknown> = {
      backend: "voxtype",
      whisperModel: "huge",
      silenceSeconds: 1.2,
      noiseGate: 0.6,
      gpuEnabled: "yes",
      gpuVariant: "metal",
      gain: 0.2,
      echoCancellation: 1,
      noiseSuppression: 1,
      autoGainControl: 1,
      normalize: 1,
    };
    for (const [field, value] of Object.entries(wrong)) {
      await expect(service.update({ [field]: value })).rejects.toMatchObject({
        code: 400,
        message: expect.stringContaining(field),
      });
    }
    const saved = await service.update({ silenceSeconds: 0, language: "pt" });
    expect([saved.silenceSeconds, saved.language]).toEqual([0, "pt"]);
  });

  it("P1 has no automatic mode", async () => {
    expect(voiceBackendOptions().map((option) => option.value)).toEqual([
      "native",
      "browser",
      "whisper",
      "parakeet",
      "remote",
    ]);
    expect(new VoiceSettings().backend).toBe("native");
    for (const backend of ["browser", "whisper", "parakeet", "native", "remote"]) {
      expect((await service.update({ backend })).backend).toBe(backend);
    }
    await expect(service.update({ backend: "auto" })).rejects.toMatchObject({
      code: 400,
      message: expect.stringContaining("backend"),
    });
    // A row an earlier version stored, written past the model.
    await service.update({ backend: "browser" });
    const stored = () => [...(adapter as any).client.values()].flatMap((table: Map<string, any>) => [...table.values()]);
    const row = stored().find((record) => record.backend !== undefined && record.shortcut !== undefined);
    row.backend = "auto";
    expect((await service.get()).backend).toBe("native");
    expect((await service.update({ keywords: "again" })).backend).toBe("native");
    expect(stored().map((record) => record.backend)).not.toContain("auto");
    expect((await service.get()).backend).toBe("native");
  });

  it("N8 has no longest recording to choose", async () => {
    await service.get();
    await expect(service.update({ maxRecordingSeconds: 60 })).rejects.toMatchObject({
      code: 400,
      message: expect.stringContaining("maxRecordingSeconds"),
    });
    const voice = new VoiceService();
    voice.attach(service);
    expect(Object.keys((await voice.status()).limits).sort()).toEqual(["noiseGate", "silenceSeconds"]);
    // A row as the earlier version stored it, written past the model.
    const stored = () => [...(adapter as any).client.values()].flatMap((table: Map<string, any>) => [...table.values()]);
    const row = stored().find((record) => record.backend !== undefined && record.shortcut !== undefined);
    row.maxRecordingSeconds = 120;
    row.keywords = "stored";
    const read = await service.get();
    expect(read.keywords).toBe("stored");
    expect(read).not.toHaveProperty("maxRecordingSeconds");
    const saved = await service.update({ keywords: "again" });
    expect(saved).not.toHaveProperty("maxRecordingSeconds");
    expect(saved.keywords).toBe("again");
    expect(JSON.stringify(await service.get())).not.toContain("maxRecordingSeconds");
  });
});
