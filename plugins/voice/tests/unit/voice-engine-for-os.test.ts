import { describe, expect } from "vitest";
import "reflect-metadata";
import { buildForOsConfig, captureEnvironment, transcribeWithForOs } from "../../src/backend/engines/for-os.js";
import type { VoiceEngineInput } from "../../src/backend/engines/for-os.js";

const input: VoiceEngineInput = {
  backend: "native",
  language: "auto",
  device: "",
  keywords: ["Claude"],
  endpoint: "",
  model: "whisper-1",
};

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
      endpoint: "",
      model: "whisper-1",
    });
    expect("language" in config).toBe(false);
    expect(config.maxSeconds).toBe(29);
  });
});

describe("for-os given up", () => {
  it("closes a model that gets ready after the call was given up, and transcribes nothing", async () => {
    let ready: () => void = () => undefined;
    const done: string[] = [];
    const module = {
      createEngine: () => ({
        prepare: () => new Promise<void>((resolve) => (ready = resolve)),
        dispose: async () => void done.push("dispose"),
        transcript: async () => (done.push("transcript"), { text: "late" }),
      }),
      createEngineContext: () => ({}),
      createRuntime: () => ({}),
    };
    const signal = new AbortController().signal;
    await expect(
      transcribeWithForOs(input, Buffer.alloc(3200), signal, async () => module as never, 10)
    ).rejects.toMatchObject({ code: 504 });
    ready();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(done).toEqual(["dispose", "dispose"]);
  });
});
