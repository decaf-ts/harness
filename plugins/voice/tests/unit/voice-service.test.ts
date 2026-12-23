import "reflect-metadata";
import { RamAdapter } from "@decaf-ts/core/ram";
import type { VoiceEngine, VoiceEngineAvailability, VoiceEngineSession } from "../../src/backend/engines/contract.js";
import { VoiceService } from "../../src/backend/services/VoiceService.js";
import { VoiceSettingsService } from "../../src/backend/services/VoiceSettingsService.js";
import { resetVoiceServices } from "./support.js";

/** What the fake engine saw, per call. */
interface EngineLog {
  probed: number;
  prepared: number;
  started: number;
  stopped: number;
  cancelled: number;
  disposed: number;
}

/** A promise a test resolves to release a held step of the fake engine. */
interface TestGate {
  readonly promise: Promise<void>;
  resolve(): void;
}

function testGate(): TestGate {
  let resolve!: () => void;
  const promise = new Promise<void>((release) => {
    resolve = release;
  });
  return { promise, resolve };
}

/** A recording engine of the tests, driven by the knobs each test sets. */
interface FakeEngineKnobs {
  /** Answer of `available()`; a test may change it later. */
  availability?: VoiceEngineAvailability;
  /** Resolved when `available()` is asked, so a test holds the probe mid-flight. */
  gateProbe?: TestGate;
  /** Resolved when `prepare()` is asked, so a test holds the start mid-flight. */
  gatePrepare?: TestGate;
  /** Resolved when `start()` is asked, so a test holds the seat mid-flight. */
  gateStart?: TestGate;
  /** Resolved when `stop()` is asked, so a test holds the transcription mid-flight. */
  gateStop?: TestGate;
  /** Text answered by `stop()`. */
  text?: string;
  /** When set, `stop()` rejects with this message. */
  stopError?: string;
}

function fakeEngine(knobs: FakeEngineKnobs = {}): { engine: VoiceEngine; log: EngineLog } {
  const log: EngineLog = { probed: 0, prepared: 0, started: 0, stopped: 0, cancelled: 0, disposed: 0 };
  let session = 0;
  const engine: VoiceEngine = {
    id: "fake",
    label: "fake",
    available: async () => {
      log.probed += 1;
      if (knobs.gateProbe) await knobs.gateProbe.promise;
      return knobs.availability ?? { available: true, detail: "fake ok" };
    },
    prepare: async () => {
      log.prepared += 1;
      if (knobs.gatePrepare) await knobs.gatePrepare.promise;
    },
    start: async (): Promise<VoiceEngineSession> => {
      log.started += 1;
      if (knobs.gateStart) await knobs.gateStart.promise;
      return { startedAt: ++session };
    },
    stop: async () => {
      log.stopped += 1;
      if (knobs.gateStop) await knobs.gateStop.promise;
      if (knobs.stopError) throw new Error(knobs.stopError);
      return knobs.text ?? "spoken words";
    },
    cancel: async () => {
      log.cancelled += 1;
    },
    dispose: async () => {
      log.disposed += 1;
    },
  };
  return { engine, log };
}

/** The engine the next engine build receives; named for the jest.mock hoisting rule. */
let mockNextEngine: { engine: VoiceEngine; log: EngineLog } | undefined;

/** Engines built since the start of the test; named for the jest.mock hoisting rule. */
let mockBuilt = 0;

jest.mock("../../src/backend/engines/index.js", () => ({
  createVoiceEngine: () => {
    mockBuilt += 1;
    if (!mockNextEngine) throw new Error("the test set no fake engine");
    return mockNextEngine.engine;
  },
}));

/** Drains pending microtasks, so an in-flight start reaches its awaited step. */
async function flushAsync(): Promise<void> {
  for (let tick = 0; tick < 200; tick += 1) await Promise.resolve();
}

describe("voice service", () => {
  let voice: VoiceService;
  let settings: VoiceSettingsService;

  const startSettings = async (): Promise<void> => {
    await settings.update({ enabled: true, maxRecordingSeconds: 2 });
  };

  beforeAll(async () => {
    await new RamAdapter({}, "voice-service");
  });

  beforeEach(async () => {
    jest.useFakeTimers();
    mockNextEngine = fakeEngine();
    resetVoiceServices();
    settings = new VoiceSettingsService();
    voice = new VoiceService();
    await voice.attach(settings);
    // The row persists across the tests of the file: every test starts from the defaults.
    await settings.update({
      enabled: false,
      backend: "native",
      language: "auto",
      endpoint: "",
      model: "whisper-1",
      credential: "",
      device: "",
      keywords: "",
      maxRecordingSeconds: 29,
      shortcut: "F8",
    });
  });

  afterEach(async () => {
    await voice.dispose().catch(() => undefined);
    jest.useRealTimers();
  });

  it("starts one recording and reports it, with no key and no transcript in the answer", async () => {
    await startSettings();
    const status = await voice.start();
    expect(status.phase).toBe("recording");
    expect(status.engineAvailable).toBe(true);
    expect(status.recording).toEqual({ startedAt: expect.any(Number), maxSeconds: 2 });
    expect(JSON.stringify(status)).not.toMatch(/credential|apiKey|spoken/);
  });

  it("refuses a second start while one recording holds the seat", async () => {
    await startSettings();
    await voice.start();
    await expect(voice.start()).rejects.toMatchObject({ code: 409 });
    // And while a stop runs.
    const stopping = voice.stop();
    await expect(voice.start()).rejects.toMatchObject({ code: 409 });
    await stopping;
  });

  it("refuses to start while dictation is disabled in the settings", async () => {
    await expect(voice.start()).rejects.toThrow(/VoiceDisabledError/);
    expect((await voice.status()).phase).toBe("idle");
  });

  it("refuses to start when the engine cannot record on this machine", async () => {
    mockNextEngine = fakeEngine({ availability: { available: false, detail: "ffmpeg is missing" } });
    await startSettings();
    await expect(voice.start()).rejects.toMatchObject({ code: 503 });
    const status = await voice.status();
    expect(status.engineAvailable).toBe(false);
    expect(status.detail).toBe("ffmpeg is missing");
  });

  it("answers the transcript on stop, and nothing recording is a clear error", async () => {
    await startSettings();
    await voice.start();
    expect(await voice.stop()).toBe("spoken words");
    await expect(voice.stop()).rejects.toThrow(/VoiceNotRecordingError/);
  });

  it("ends by the limit, hands the text to the late stop once, and refuses a second one", async () => {
    await startSettings();
    await voice.start();
    await jest.advanceTimersByTimeAsync(2000);
    const status = await voice.status();
    expect(status.phase).toBe("idle");
    expect(status.hasPendingText).toBe(true);
    expect(await voice.stop()).toBe("spoken words");
    await expect(voice.stop()).rejects.toMatchObject({ code: 409 });
    const after = await voice.status();
    expect(after.hasPendingText).toBe(false);
  });

  it("cancels the recording without a transcript", async () => {
    const { log } = mockNextEngine!;
    await startSettings();
    await voice.start();
    await voice.cancel();
    expect(log.cancelled).toBe(1);
    expect((await voice.status()).phase).toBe("idle");
    await expect(voice.stop()).rejects.toMatchObject({ code: 409 });
    // A cancel with nothing recording is a no-op, so Escape is always safe.
    await expect(voice.cancel()).resolves.toBeUndefined();
  });

  it("cancels while the recording is still preparing", async () => {
    const gate = testGate();
    mockNextEngine = fakeEngine({ gatePrepare: gate });
    const { log } = mockNextEngine;
    await startSettings();
    const starting = voice.start();
    await flushAsync();
    expect((await voice.status()).phase).toBe("preparing");
    await voice.cancel();
    gate.resolve();
    await expect(starting).rejects.toMatchObject({ code: 499 });
    expect(log.started).toBe(0);
    expect(log.cancelled).toBe(0);
    expect((await voice.status()).phase).toBe("idle");
  });

  it("cancels while the microphone is opening", async () => {
    const gate = testGate();
    mockNextEngine = fakeEngine({ gateStart: gate });
    const { log } = mockNextEngine;
    await startSettings();
    const starting = voice.start();
    await flushAsync();
    await voice.cancel();
    gate.resolve();
    await expect(starting).rejects.toMatchObject({ code: 499 });
    expect(log.cancelled).toBe(1);
    expect((await voice.status()).phase).toBe("idle");
  });

  it("a cancel during the transcription of the limit delivers no text", async () => {
    const gate = testGate();
    mockNextEngine = fakeEngine({ gateStop: gate });
    await startSettings();
    await voice.start();
    await jest.advanceTimersByTimeAsync(2000);
    await flushAsync();
    // The limit end is transcribing; the cancel arrives while it runs.
    await voice.cancel();
    gate.resolve();
    await flushAsync();
    const status = await voice.status();
    expect(status.hasPendingText).toBe(false);
    expect(status.recordingId).toBeNull();
    await expect(voice.stop()).rejects.toThrow(/Nothing is recording/);
  });

  it("a cancel during a stop delivers no text", async () => {
    const gate = testGate();
    mockNextEngine = fakeEngine({ gateStop: gate });
    await startSettings();
    await voice.start();
    const stopping = voice.stop();
    await flushAsync();
    await voice.cancel();
    gate.resolve();
    expect(await stopping).toBe("");
    expect((await voice.status()).hasPendingText).toBe(false);
  });

  it("discards the pending text of a limit end on cancel", async () => {
    await startSettings();
    await voice.start();
    await jest.advanceTimersByTimeAsync(2000);
    await voice.cancel();
    expect((await voice.status()).hasPendingText).toBe(false);
    await expect(voice.stop()).rejects.toMatchObject({ code: 409 });
  });

  it("the plugin going off ends the recording and refuses every later start", async () => {
    await startSettings();
    mockNextEngine = fakeEngine();
    const { log } = mockNextEngine;
    await voice.start();
    await voice.dispose();
    expect(log.cancelled).toBe(1);
    expect(log.disposed).toBe(1);
    expect((await voice.status()).phase).toBe("idle");
    await expect(voice.start()).rejects.toThrow(/VoiceNotRunningError/);
  });

  it("rebuilds the engine when the settings change", async () => {
    await startSettings();
    const first = fakeEngine();
    mockNextEngine = first;
    await voice.start();
    await voice.stop();
    const second = fakeEngine();
    mockNextEngine = second;
    await settings.update({ language: "en" });
    await voice.start();
    expect(second.log.started).toBe(1);
    expect(first.log.started).toBe(1);
    expect(first.log.disposed).toBe(1);
    await voice.stop();
  });

  it("a limit end that fails to transcribe names the reason in the status detail", async () => {
    mockNextEngine = fakeEngine({ stopError: "the endpoint is down" });
    await startSettings();
    await voice.start();
    await jest.advanceTimersByTimeAsync(2000);
    await flushAsync();
    const status = await voice.status();
    expect(status.phase).toBe("idle");
    expect(status.hasPendingText).toBe(false);
    expect(status.detail).toBe("the endpoint is down");
    // The recording is over: a next start works (the settings change rebuilds the engine).
    mockNextEngine = fakeEngine();
    await settings.update({ device: "mic-next" });
    await voice.start();
    expect((await voice.status()).phase).toBe("recording");
    await voice.stop();
  });

  it("a limit end that fails to transcribe leaves no recording id behind", async () => {
    mockNextEngine = fakeEngine({ stopError: "the endpoint is down" });
    await startSettings();
    expect((await voice.start()).recordingId).not.toBeNull();
    await jest.advanceTimersByTimeAsync(2000);
    await flushAsync();
    expect((await voice.status()).recordingId).toBeNull();
  });

  it("dispose removes the settings listener, so no turn-on cycle leaks one", async () => {
    const listeners = () =>
      (settings as unknown as { listeners: Set<unknown> }).listeners.size;
    expect(listeners()).toBe(1);
    await voice.dispose();
    expect(listeners()).toBe(0);
    // A next attach (the plugin turned on again) registers one listener, not two.
    await voice.attach(settings);
    expect(listeners()).toBe(1);
  });

  it("start answers the id of the recording, and stop consumes only its holder", async () => {
    await startSettings();
    const started = await voice.start();
    expect(typeof started.recordingId).toBe("string");
    expect(started.recordingId!.length).toBeGreaterThan(0);
    expect((await voice.status()).recordingId).toBe(started.recordingId);
    // A stop naming another id refuses with a clear error, and consumes nothing.
    await expect(voice.stop("voice-not-the-present-one")).rejects.toThrow(/not the present/);
    expect((await voice.status()).hasPendingText).toBe(false);
    expect(await voice.stop(started.recordingId!)).toBe("spoken words");
    expect((await voice.status()).recordingId).toBeNull();
  });

  it("a stop without an id keeps working as today", async () => {
    await startSettings();
    await voice.start();
    expect(await voice.stop()).toBe("spoken words");
    expect((await voice.status()).recordingId).toBeNull();
  });

  it("the id of the pending text survives the cap and is cleared when consumed", async () => {
    await startSettings();
    const started = await voice.start();
    await jest.advanceTimersByTimeAsync(2000);
    const status = await voice.status();
    expect(status.hasPendingText).toBe(true);
    expect(status.recordingId).toBe(started.recordingId);
    // A wrong id refuses even for a pending text; the right one consumes once.
    await expect(voice.stop("voice-stale")).rejects.toThrow(/not the present/);
    expect(status.hasPendingText).toBe(true);
    expect(await voice.stop(started.recordingId!)).toBe("spoken words");
    expect((await voice.status()).recordingId).toBeNull();
  });

  it("status reflects the settings row it read, enabled or not", async () => {
    const status = await voice.status();
    expect(status.enabled).toBe(false);
    expect(status.backend).toBe("native");
    await startSettings();
    expect((await voice.status()).enabled).toBe(true);
  });

  describe("engine availability without a start", () => {
    const DETAIL = "ffmpeg is not on PATH";

    /** Turns the plugin off and on again over the given engine, as a boot does. */
    const reattach = async (next: ReturnType<typeof fakeEngine>): Promise<void> => {
      await voice.dispose();
      mockNextEngine = next;
      mockBuilt = 0;
      await voice.attach(settings);
    };

    it("is known right after the attach, with nothing prepared or recorded", async () => {
      const next = fakeEngine();
      await reattach(next);
      expect(mockBuilt).toBe(1);
      expect(next.log).toMatchObject({ probed: 1, prepared: 0, started: 0 });
      const status = await voice.status();
      expect(status).toMatchObject({ engineAvailable: true, detail: "fake ok", phase: "idle" });
      expect(next.log.probed).toBe(1);
    });

    it("names what is missing right after the attach", async () => {
      await reattach(fakeEngine({ availability: { available: false, detail: DETAIL } }));
      expect(await voice.status()).toMatchObject({ engineAvailable: false, detail: DETAIL });
    });

    it("follows a settings change without a start", async () => {
      const first = fakeEngine();
      await reattach(first);
      mockNextEngine = fakeEngine({ availability: { available: false, detail: "endpoint down" } });
      await settings.update({ device: "other-mic" });
      expect(await voice.status()).toMatchObject({ engineAvailable: false, detail: "endpoint down" });
      expect(first.log.disposed).toBe(1);
    });

    it("a settings change during a recording waits for its end", async () => {
      const first = fakeEngine();
      await reattach(first);
      await startSettings();
      await voice.start();
      const second = fakeEngine({ availability: { available: false, detail: DETAIL } });
      mockNextEngine = second;
      await settings.update({ device: "during-recording" });
      expect(await voice.status()).toMatchObject({ phase: "recording", engineAvailable: true });
      expect(first.log).toMatchObject({ cancelled: 0 });
      expect(second.log.probed).toBe(0);
      expect(await voice.stop()).toBe("spoken words");
      expect(await voice.status()).toMatchObject({ engineAvailable: false, detail: DETAIL });
    });

    it("becomes available later, and a poll each second does not probe each second", async () => {
      const knobs: FakeEngineKnobs = { availability: { available: false, detail: DETAIL } };
      const next = fakeEngine(knobs);
      await reattach(next);
      knobs.availability = { available: true, detail: "found" };
      for (let second = 0; second < 9; second += 1) {
        await jest.advanceTimersByTimeAsync(1000);
        expect((await voice.status()).engineAvailable).toBe(false);
      }
      expect(next.log.probed).toBe(1);
      await jest.advanceTimersByTimeAsync(1000);
      await voice.status();
      await flushAsync();
      expect(await voice.status()).toMatchObject({ engineAvailable: true, detail: "found" });
      expect(next.log.probed).toBe(2);
      // An engine that is available is not probed again.
      await jest.advanceTimersByTimeAsync(60_000);
      await voice.status();
      await flushAsync();
      expect(next.log.probed).toBe(2);
      expect(mockBuilt).toBe(1);
    });

    it("calls at once build one engine", async () => {
      await reattach(fakeEngine());
      await startSettings();
      mockBuilt = 0;
      await Promise.all([voice.status(), voice.start(), voice.status()]);
      expect(mockBuilt).toBe(1);
    });

    it("the plugin going off during the probe leaves nothing behind", async () => {
      await voice.dispose();
      const gate = testGate();
      const next = fakeEngine({ gateProbe: gate });
      mockNextEngine = next;
      const attaching = voice.attach(settings);
      await flushAsync();
      await jest.advanceTimersByTimeAsync(100);
      expect(next.log.probed).toBe(1);
      await voice.dispose();
      expect(next.log.disposed).toBe(1);
      gate.resolve();
      await attaching;
      const status = await voice.status();
      expect(status.engineAvailable).toBe(false);
      expect(status.detail).toBeUndefined();
      expect(next.log.probed).toBe(1);
    });

    it("the plugin going off before the engine is built builds none", async () => {
      await voice.dispose();
      mockBuilt = 0;
      const attaching = voice.attach(settings);
      await voice.dispose();
      await attaching;
      expect(mockBuilt).toBe(0);
      await expect(voice.start()).rejects.toThrow(/VoiceNotRunningError/);
    });

    it("the plugin going off while a start prepares opens no microphone", async () => {
      const gate = testGate();
      const next = fakeEngine({ gatePrepare: gate });
      await reattach(next);
      await startSettings();
      const starting = voice.start();
      const refused = expect(starting).rejects.toThrow(/VoiceNotRunningError/);
      await flushAsync();
      await jest.advanceTimersByTimeAsync(100);
      expect(next.log.prepared).toBe(1);
      await voice.dispose();
      gate.resolve();
      await refused;
      expect(next.log.started).toBe(0);
    });
  });
});
