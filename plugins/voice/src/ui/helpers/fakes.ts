/**
 * @module harness-voice/ui/helpers/fakes
 * @description The fakes of the specs: the voice server, and the browser objects of a capture (jsdom has no
 * microphone).
 */
import { vi } from "vitest";
import type { VoiceHealthRow } from "../../shared/health";
import { DEFAULT_VOICE_SETTINGS } from "../../shared/models/VoiceSettings";

export interface FakeTrack {
  label: string;
  stop: ReturnType<typeof vi.fn>;
  end(): void;
  addEventListener(event: string, listener: () => void): void;
}

export interface FakeSpeech {
  lang: string;
  onresult: ((event: unknown) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  abort: ReturnType<typeof vi.fn>;
  say(...texts: string[]): void;
}

export interface FakeBrowser {
  getUserMedia: ReturnType<typeof vi.fn>;
  enumerateDevices: ReturnType<typeof vi.fn>;
  tracks: FakeTrack[];
  gains: { value: number }[];
  speeches: FakeSpeech[];
  /** RMS the analyser reads. */
  level: number;
  /** Seconds of the recording. */
  seconds: number;
  /** Value of each sample of the recording. */
  sample: number;
  /** How many recorders were created. */
  recorders: number;
  /** A microphone is plugged in or taken out. */
  deviceChange(): void;
  /** Keeps the next permission waiting; answers how to give it. */
  holdPermission(): () => void;
}

/** Puts the fakes on the globals; `vi.unstubAllGlobals()` takes them away. */
export function fakeBrowser(): FakeBrowser {
  const changes = new Set<() => void>();
  const fake: FakeBrowser = {
    getUserMedia: vi.fn(async () => {
      let ended: () => void = () => undefined;
      const track: FakeTrack = {
        label: "Default mic",
        stop: vi.fn(),
        end: () => ended(),
        addEventListener: (_event, listener) => (ended = listener),
      };
      fake.tracks.push(track);
      return { getTracks: () => [track], getAudioTracks: () => [track] };
    }),
    enumerateDevices: vi.fn(async () => [
      { kind: "audioinput", deviceId: "usb", label: "USB mic" },
      { kind: "audioinput", deviceId: "web", label: "Webcam mic" },
      { kind: "videoinput", deviceId: "cam", label: "Camera" },
    ]),
    tracks: [],
    gains: [],
    speeches: [],
    level: 0.2,
    seconds: 1,
    sample: 0.25,
    recorders: 0,
    deviceChange: () => changes.forEach((listener) => listener()),
    holdPermission: () => {
      const open = fake.getUserMedia.getMockImplementation() as (...args: unknown[]) => Promise<unknown>;
      let give: () => void = () => undefined;
      const given = new Promise<void>((resolve) => (give = resolve));
      fake.getUserMedia.mockImplementationOnce(async (...args: unknown[]) => {
        await given;
        return open(...args);
      });
      return give;
    },
  };
  const node = () => ({ connect: () => undefined });
  vi.stubGlobal("navigator", {
    language: "pt-BR",
    userAgent: "jsdom",
    clipboard: { writeText: vi.fn(async () => undefined) },
    mediaDevices: {
      getUserMedia: fake.getUserMedia,
      enumerateDevices: fake.enumerateDevices,
      addEventListener: (_event: string, listener: () => void) => changes.add(listener),
      removeEventListener: (_event: string, listener: () => void) => changes.delete(listener),
    },
  });
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      resume = async () => undefined;
      close = async () => undefined;
      createGain = () => {
        const gain = { value: 1 };
        fake.gains.push(gain);
        return { ...node(), gain };
      };
      createMediaStreamDestination = () => ({ stream: {} });
      createAnalyser = () => ({
        ...node(),
        fftSize: 0,
        getFloatTimeDomainData: (data: Float32Array) => data.fill(fake.level),
      });
      createMediaStreamSource = node;
      decodeAudioData = async () => ({ duration: fake.seconds });
    }
  );
  vi.stubGlobal(
    "OfflineAudioContext",
    class {
      destination = {};
      constructor(
        _channels: number,
        private readonly length: number
      ) {}
      createBufferSource = () => ({ ...node(), start: () => undefined });
      startRendering = async () => ({ getChannelData: () => new Float32Array(this.length).fill(fake.sample) });
    }
  );
  vi.stubGlobal(
    "MediaRecorder",
    class {
      state = "inactive";
      mimeType = "audio/webm";
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor() {
        fake.recorders += 1;
      }
      start = () => (this.state = "recording");
      stop = () => {
        this.state = "inactive";
        const data = new Blob(["sound"]);
        // jsdom's Blob has no `arrayBuffer`.
        this.ondataavailable?.({ data });
        this.onstop?.();
      };
    }
  );
  vi.stubGlobal(
    "Blob",
    class {
      size = 5;
      arrayBuffer = async () => new ArrayBuffer(5);
    }
  );
  vi.stubGlobal(
    "SpeechRecognition",
    class {
      lang = "";
      onresult: FakeSpeech["onresult"] = null;
      onerror: FakeSpeech["onerror"] = null;
      onend: FakeSpeech["onend"] = null;
      onstart: FakeSpeech["onstart"] = null;
      onaudiostart: FakeSpeech["onaudiostart"] = null;
      onspeechstart: FakeSpeech["onspeechstart"] = null;
      start = vi.fn();
      stop = vi.fn(() => this.onend?.());
      abort = vi.fn();
      say = (...texts: string[]) => this.onresult?.({ results: texts.map((transcript) => [{ transcript }]) });
      constructor() {
        fake.speeches.push(this as unknown as FakeSpeech);
      }
    }
  );
  vi.stubGlobal("isSecureContext", true);
  return fake;
}

/** One row of `GET /voice/models`. */
export const model = (name: string, state = "absent", more: object = {}) => ({
  id: name,
  engine: name.startsWith("parakeet") ? "parakeet" : "whisper",
  bytes: 487_601_967,
  params: 244_000_000,
  license: "MIT",
  state: { id: name, state },
  recommended: false,
  active: false,
  ...more,
});

/** The voice server, on the defaults of the settings row; serves both transports. */
export function server() {
  let stored: Record<string, unknown> = { ...DEFAULT_VOICE_SETTINGS };
  const api = {
    /** Empty follows the chosen engine. */
    resolved: "whisper",
    fallback: "",
    card: null as object | null,
    gpuView: { variants: ["cuda", "vulkan"], enabled: false, variant: "", state: "absent", failures: [] } as object,
    items: [model("small"), model("parakeet-tdt-0.6b-v3")] as ReturnType<typeof model>[],
    rows: [] as VoiceHealthRow[],
    stored: () => stored,
    engines: [] as { id: string; usable: boolean; reason?: string }[],
    status: vi.fn(async () => ({
      enabled: true,
      backend: stored["backend"],
      resolved: api.resolved || stored["backend"],
      ...(api.fallback && { fallback: api.fallback }),
      engines: api.engines,
      shortcut: stored["shortcut"],
      shortcutMode: stored["shortcutMode"],
    })),
    settings: vi.fn(async () => ({ ...stored })),
    save: vi.fn(async (patch: object) => ({ ...(stored = { ...stored, ...patch }) })),
    gpu: vi.fn(async () => ({ card: api.card, ...api.gpuView })),
    setGpu: vi.fn<(on: boolean) => Promise<object>>(async () => ({})),
    removeGpu: vi.fn<() => Promise<object>>(async () => ({})),
    models: vi.fn(async () => api.items),
    installModel: vi.fn<(id: string, replace?: string[]) => Promise<object>>(async () => ({})),
    importModel: vi.fn<(id: string) => Promise<object>>(async () => ({})),
    cancelModel: vi.fn<(id: string) => Promise<object>>(async () => ({})),
    removeModel: vi.fn<(id: string) => Promise<object>>(async () => ({})),
    health: vi.fn(async () => ({ os: "linux", items: api.rows })),
    fix: vi.fn<(id: string) => Promise<object>>(async () => ({})),
    cancelFix: vi.fn<(id: string) => Promise<object>>(async () => ({})),
    transcribe: vi.fn<(samples: Int16Array, signal?: AbortSignal) => Promise<{ text: string; engine: string }>>(async () => ({
      text: "olá mundo",
      engine: "whisper",
    })),
    set: (patch: object) => (stored = { ...stored, ...patch }),
  };
  return api;
}
