import "reflect-metadata";
import { buildForOsConfig, captureEnvironment, createForOsEngine } from "../../src/backend/engines/for-os.js";
import type { VoiceEngineInput } from "../../src/backend/engines/for-os.js";
import type { VoiceEngineAvailability } from "../../src/backend/engines/contract.js";

/** The calls one fake for-os engine face saw. */
interface FaceLog {
  probed: number;
  prepared: number;
  started: number;
  stopped: string[];
  transcripts: string[];
  cleanups: string[];
  disposed: number;
}

/** Fake of the `VoiceEngine` face the for-os module would build. */
function fakeFace(
  log: FaceLog,
  transcriptText = "hello world",
  options: { transcriptError?: string } = {}
) {
  let session = 0;
  return {
    probe: async (): Promise<VoiceEngineAvailability> => {
      log.probed += 1;
      return { available: true, detail: "ffmpeg found" };
    },
    prepare: async (): Promise<void> => {
      log.prepared += 1;
    },
    start: async () => {
      log.started += 1;
      return { startedAt: ++session };
    },
    stop: async (_context: unknown, raw: { startedAt: number }): Promise<void> => {
      log.stopped.push(String(raw.startedAt));
    },
    transcript: async (_context: unknown, raw: { startedAt: number }) => {
      log.transcripts.push(String(raw.startedAt));
      if (options.transcriptError) throw new Error(options.transcriptError);
      return { text: transcriptText };
    },
    cleanup: async (_context: unknown, raw: { startedAt: number }): Promise<void> => {
      log.cleanups.push(String(raw.startedAt));
    },
    dispose: async (): Promise<void> => {
      log.disposed += 1;
    },
  };
}

/** Fake of the `@decaf-ts/for-os/voice` module surface the engine uses. */
function fakeModule(
  log: FaceLog,
  transcriptText?: string,
  options: { transcriptError?: string } = {}
) {
  const face = fakeFace(log, transcriptText, options);
  return {
    createEngine: (id: string) => {
      if (id !== "native" && id !== "remote") throw new Error(`unknown engine ${id}`);
      return face;
    },
    createEngineContext: (config: Record<string, unknown>) => ({ config }),
    createRuntime: () => ({ fake: true }),
  };
}

const input: VoiceEngineInput = {
  backend: "native",
  language: "auto",
  device: "",
  keywords: ["Claude"],
  maxRecordingSeconds: 29,
  endpoint: "",
  model: "whisper-1",
};

describe("for-os engine", () => {
  it("reports the absent package instead of failing, and refuses to record", async () => {
    const engine = createForOsEngine(input, async () => null);
    const availability = await engine.available();
    expect(availability.available).toBe(false);
    expect(availability.detail).toMatch(/for-os is not installed/);
    await expect(engine.prepare()).rejects.toThrow(/not installed/);
    await expect(engine.start()).rejects.toThrow(/not installed/);
    await expect(engine.dispose()).resolves.toBeUndefined();
  });

  it("finds the package installed after a first probe", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    let installed = false;
    const engine = createForOsEngine(input, async () => (installed ? (fakeModule(log) as never) : null));
    expect((await engine.available()).available).toBe(false);
    installed = true;
    expect(await engine.available()).toEqual({ available: true, detail: "ffmpeg found" });
  });

  it("probes, prepares once, records and answers the transcript text", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    const engine = createForOsEngine(input, async () => fakeModule(log) as never);
    const availability = await engine.available();
    expect(availability).toEqual({ available: true, detail: "ffmpeg found" });
    await engine.prepare();
    const session = await engine.start();
    expect(session.startedAt).toBe(1);
    const text = await engine.stop(session);
    expect(text).toBe("hello world");
    expect({ ...log }).toEqual({
      probed: 1,
      prepared: 1,
      started: 1,
      stopped: ["1"],
      transcripts: ["1"],
      cleanups: ["1"],
      disposed: 0,
    });
    await engine.dispose();
    expect(log.disposed).toBe(1);
  });

  it("cleans the artifacts up even when the transcription fails", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    const engine = createForOsEngine(
      input,
      async () => fakeModule(log, "hello world", { transcriptError: "the endpoint is down" }) as never
    );
    await engine.prepare();
    const session = await engine.start();
    await expect(engine.stop(session)).rejects.toThrow(/endpoint is down/);
    expect(log.stopped).toEqual(["1"]);
    expect(log.transcripts).toEqual(["1"]);
    // No temporary recording survives a failed transcription.
    expect(log.cleanups).toEqual(["1"]);
  });

  it("cancels without transcribing and leaves no artifact behind", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    const engine = createForOsEngine(input, async () => fakeModule(log) as never);
    await engine.prepare();
    const session = await engine.start();
    await engine.cancel(session);
    expect(log.stopped).toEqual(["1"]);
    expect(log.transcripts).toEqual([]);
    expect(log.cleanups).toEqual(["1"]);
    // A cancel with nothing live is a no-op, not an error.
    await expect(engine.cancel()).resolves.toBeUndefined();
    expect(log.stopped).toEqual(["1"]);
  });

  it("dispose ends a recording nobody ended", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    const engine = createForOsEngine(input, async () => fakeModule(log) as never);
    const session = await engine.start();
    await engine.dispose();
    expect(log.stopped).toEqual(["1"]);
    expect(log.cleanups).toEqual(["1"]);
    expect(log.transcripts).toEqual([]);
    expect(session.startedAt).toBe(1);
  });

  it("keeps one engine face while alive, so the model is prepared once", async () => {
    const log: FaceLog = { probed: 0, prepared: 0, started: 0, stopped: [], transcripts: [], cleanups: [], disposed: 0 };
    let faces = 0;
    const module = () => {
      faces += 1;
      return fakeModule(log) as never;
    };
    const engine = createForOsEngine(input, async () => module());
    await engine.available();
    await engine.prepare();
    const session = await engine.start();
    await engine.stop(session);
    expect(faces).toBe(1);
    expect(log.prepared).toBe(1);
  });
});

describe("for-os configuration", () => {
  it("is built in code from the settings, with no environment and no config file", () => {
    const config = buildForOsConfig({ ...input, backend: "remote", language: "en", endpoint: "http://localhost:8080", device: "mic-1" });
    expect(config.engine).toBe("remote");
    expect(config.output).toBe("active");
    expect(config.language).toBe("en");
    expect(config.device).toBe("mic-1");
    expect(config.maxSeconds).toBe(29);
    expect(config.endpoint).toBe("http://localhost:8080");
    expect(config.model).toBe("whisper-1");
    expect(config.apiKey).toBeUndefined();
    expect(config.hotkey).toBe("Ctrl+Shift+Space");
    expect(config.targetLock).toBe(false);
  });

  it("keeps auto language and the default microphone out of the configuration", () => {
    const config = buildForOsConfig(input);
    expect(config.language).toBeUndefined();
    expect(config.device).toBeUndefined();
    expect(config.engine).toBe("native");
    expect(config.endpoint).toBeUndefined();
  });

  it("carries the key only for the remote backend, and never on the native one", () => {
    const remote = buildForOsConfig({ ...input, backend: "remote", endpoint: "http://localhost:8080", key: "sk-secret" });
    expect(remote.apiKey).toBe("sk-secret");
    const native = buildForOsConfig({ ...input, key: "sk-secret" });
    expect(native.apiKey).toBeUndefined();
    expect(JSON.stringify(native)).not.toContain("sk-secret");
  });

  it("scrubs the capture environment down to what a microphone needs", () => {
    const environment = captureEnvironment({
      PATH: "/usr/bin",
      HOME: "/home/tester",
      LANG: "en_US.UTF-8",
      PULSE_RUNTIME: "/run/pulse",
      HARNESS__LLM__PROVIDER: "openai",
      VOICE_ENGINE: "superwhisper",
      SOME_API_KEY: "sk-nope",
    });
    expect(environment).toEqual({
      PATH: "/usr/bin",
      HOME: "/home/tester",
      LANG: "en_US.UTF-8",
      PULSE_RUNTIME: "/run/pulse",
    });
  });
});

describe("for-os and Portuguese", () => {
  it("C3 never gives Portuguese to for-os", () => {
    const config = buildForOsConfig({
      backend: "native",
      language: "pt",
      device: "",
      keywords: [],
      maxRecordingSeconds: 600,
      endpoint: "",
      model: "whisper-1",
    });
    expect("language" in config).toBe(false);
    expect(config.maxSeconds).toBe(29);
  });
});
