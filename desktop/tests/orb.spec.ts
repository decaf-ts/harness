/**
 * Microphone orb page tests (C10, C11, C24-C29). The page is served from
 * `plugins/voice/src/desktop/orb.html` with a false microphone, a false
 * server and a recording bridge in the place of Tauri.
 */
import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "../..");
const orbFile = path.join(repoRoot, "plugins/voice/src/desktop/orb.html");

interface ApiState {
  settings: Record<string, unknown>;
  status: Record<string, unknown>;
  statusCode: number;
  transcription: { status: number; body: unknown };
  bodies: Buffer[];
  urls: string[];
  puts: Record<string, unknown>[];
  deliverResult: { clipboard: boolean; pasted: boolean; reason?: string | null };
  holdTranscription: Promise<void> | null;
  delivered: string[];
  devices: { deviceId: string; kind: string; label: string }[];
}

const DEFAULT_SETTINGS = {
  id: "voice",
  enabled: true,
  backend: "native",
  device: "",
  gain: 1,
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: true,
  normalize: false,
  silenceSeconds: 1.5,
  noiseGate: 0.01,
  desktopOpacity: 0.9,
  desktopDisplay: "floating",
  desktopAlwaysOnTop: true,
  shortcut: "F8",
  shortcutMode: "toggle",
};

const DEFAULT_STATUS = {
  enabled: true,
  backend: "native",
  resolved: "native",
  engines: [{ id: "native", usable: true }],
  limits: { silenceSeconds: 1.5, noiseGate: 0.01 },
  shortcut: "F8",
  shortcutMode: "toggle",
};

function freshApi(): ApiState {
  return {
    settings: { ...DEFAULT_SETTINGS },
    status: { ...DEFAULT_STATUS },
    statusCode: 200,
    transcription: { status: 200, body: { text: "hello", engine: "native", device: null } },
    bodies: [],
    urls: [],
    puts: [],
    deliverResult: { clipboard: true, pasted: true, reason: null },
    holdTranscription: null,
    delivered: [],
    devices: [
      { deviceId: "usb-1", kind: "audioinput", label: "USB Mic" },
      { deviceId: "sys-1", kind: "audioinput", label: "System Mic" },
      { deviceId: "cam", kind: "videoinput", label: "Camera" },
    ],
  };
}

async function startServer(api: ApiState): Promise<{ server: Server; origin: string }> {
  const html = await readFile(orbFile, "utf8");
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const json = (status: number, body: unknown): void => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body));
    };
    if (request.method === "GET" && url.pathname === "/desktop/orb.html") {
      response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      response.end(html);
      return;
    }
    if (url.pathname === "/api/voice/settings") {
      if (request.method === "GET") {
        json(200, api.settings);
        return;
      }
      if (request.method === "PUT") {
        const chunks: Buffer[] = [];
        request.on("data", (chunk) => chunks.push(chunk));
        request.on("end", () => {
          const patch = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}") as Record<string, unknown>;
          api.puts.push(patch);
          Object.assign(api.settings, patch);
          json(200, api.settings);
        });
        return;
      }
    }
    if (url.pathname === "/api/voice/status") {
      json(api.statusCode, api.status);
      return;
    }
    if (url.pathname === "/api/voice/transcriptions" && request.method === "POST") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk) => chunks.push(chunk));
      request.on("end", () => {
        api.bodies.push(Buffer.concat(chunks));
        api.urls.push(request.url ?? "");
        json(api.transcription.status, api.transcription.body);
      });
      return;
    }
    json(404, { message: "not found" });
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return { server, origin: `http://127.0.0.1:${port}` };
}

const bridgeScript = `
(() => {
  const invokeLog = [];
  window.__invokes = invokeLog;
  window.__cues = [];
  window.__failCue = false;
  window.__audioContexts = [];
  window.__deliveredTexts = [];
  window.__deliverResult = { clipboard: true, pasted: true, reason: null };
  window.__listeners = {};
  window.__emitKey = (action) => {
    const handler = window.__listeners["voice-key"];
    if (handler) handler({ payload: { action } });
  };
  window.__TAURI__ = {
    core: {
      invoke: async (command, args) => {
        invokeLog.push({ command, args });
        if (command === "dictation_deliver") {
          window.__deliveredTexts.push(args && args.text);
          return window.__deliverResult;
        }
        if (command === "orb_drag_end") return { x: 120, y: 80 };
        return null;
      },
    },
    event: {
      listen: async (name, handler) => {
        window.__listeners[name] = handler;
        return () => { delete window.__listeners[name]; };
      },
    },
  };
  window.__micCalls = [];
  window.__micTracks = [];
  window.__rejectMic = null;
  window.__holdMic = false;
  window.__releaseMic = null;
  window.__denyMic = null;
  const makeStream = () => {
    const track = {
      label: "Default Mic",
      stopped: 0,
      listeners: {},
      stop() { this.stopped += 1; },
      addEventListener(name, listener) { this.listeners[name] = listener; },
    };
    window.__micTracks.push(track);
    return { getTracks: () => [track], getAudioTracks: () => [track] };
  };
  const mediaDevices = {
    getUserMedia: (constraints) => {
      window.__micCalls.push(constraints);
      if (window.__rejectMic) {
        const mode = window.__rejectMic;
        return new Promise((_resolve, rejectFn) => {
          rejectFn({ name: mode, message: "refused" });
        });
      }
      if (window.__holdMic) {
        return new Promise((resolve, reject) => {
          window.__releaseMic = () => resolve(makeStream());
          window.__denyMic = (name) => reject({ name: name || "NotAllowedError", message: "refused" });
        });
      }
      return Promise.resolve(makeStream());
    },
    enumerateDevices: async () => window.__devices || [],
    addEventListener: () => {},
    removeEventListener: () => {},
  };
  Object.defineProperty(navigator, "mediaDevices", { value: mediaDevices, configurable: true });
  window.__audioLevel = 0;
  window.__audioEmitEvery = 100000;
  window.__sampleRate = 16000;
  window.__gains = [];
  class FakeAudioContext {
    constructor() {
      this.sampleRate = window.__sampleRate || 16000;
      this.state = "running";
      this.id = (window.__nextAudioContextId = (window.__nextAudioContextId || 0) + 1);
      this.kind = { oscillator: false, mediaSource: false, scriptProcessor: false };
      this.currentTime = 0;
      this.destination = { kind: "destination" };
      window.__audioContexts.push(this);
    }
    resume() { return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
    createMediaStreamSource() { this.kind.mediaSource = true; return { connect() {}, disconnect() {} }; }
    createOscillator() {
      if (window.__failCue) throw new Error("cue failed");
      this.kind.oscillator = true;
      const destination = this.destination;
      const contextId = this.id;
      const oscillator = {
        type: "sine",
        frequency: {
          value: 0,
          setValueAtTime(value) { this.value = value; },
        },
        connect(target) { this._target = target; },
        start() { this._started = true; },
        stop() {
          window.__cues.push({
            frequency: this.frequency.value,
            type: this.type,
            contextId,
            toDestination: Boolean(this._target && this._target.down === destination),
          });
        },
      };
      return oscillator;
    }
    createGain() {
      const node = {
        gain: {
          value: 1,
          setValueAtTime() {},
          exponentialRampToValueAtTime() {},
        },
        down: null,
        connect(target) {
          this.down = target;
          if (target && typeof target._setGain === "function") target._setGain(this);
        },
        disconnect() {},
      };
      window.__gains.push(node.gain);
      return node;
    }
    createScriptProcessor() {
      this.kind.scriptProcessor = true;
      const proc = {
        _fn: null,
        _gain: null,
        _emitted: false,
        _timer: null,
        _setGain(gainNode) { this._gain = gainNode; },
        connect() {
          if (!this._emitted && this._fn) {
            this._emitted = true;
            emit();
            this._timer = setInterval(emit, Number(window.__audioEmitEvery) || 100000);
          }
        },
        disconnect() { if (this._timer) clearInterval(this._timer); },
      };
      const emit = () => {
        if (!proc._fn) return;
        const data = new Float32Array(4096);
        const gain = proc._gain && proc._gain.gain ? Number(proc._gain.gain.value) : 1;
        data.fill(Number(window.__audioLevel || 0) * gain);
        proc._fn({ inputBuffer: { getChannelData: () => data } });
      };
      Object.defineProperty(proc, "onaudioprocess", {
        set(value) { proc._fn = value; },
        get() { return proc._fn; },
      });
      return proc;
    }
  }
  window.AudioContext = FakeAudioContext;
  window.webkitAudioContext = FakeAudioContext;
  window.MediaRecorder = function () { throw new Error("MediaRecorder must not be used"); };
})();
`;

async function openOrb(
  page: Page,
  api: ApiState,
  origin: string,
  options: { locale?: string; devices?: ApiState["devices"] } = {}
): Promise<void> {
  await page.addInitScript(bridgeScript);
  await page.addInitScript((devices) => {
    (window as unknown as { __devices: unknown }).__devices = devices;
  }, options.devices ?? api.devices);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.pathname === "/api/voice/settings") {
      if (request.method() === "PUT") {
        const patch = JSON.parse(request.postData() ?? "{}") as Record<string, unknown>;
        api.puts.push(patch);
        Object.assign(api.settings, patch);
        await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(api.settings) });
        return;
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(api.settings) });
      return;
    }
    if (url.pathname === "/api/voice/status") {
      await route.fulfill({ status: api.statusCode, contentType: "application/json", body: JSON.stringify(api.status) });
      return;
    }
    if (url.pathname === "/api/voice/transcriptions") {
      if (api.holdTranscription) await api.holdTranscription;
      api.bodies.push(Buffer.from(request.postDataBuffer() ?? Buffer.alloc(0)));
      api.urls.push(request.url());
      await route.fulfill({
        status: api.transcription.status,
        contentType: "application/json",
        body: JSON.stringify(api.transcription.body),
      });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" });
  });
  const locale = options.locale ?? "en-US";
  await page.goto(`${origin}/desktop/orb.html?locale=${encodeURIComponent(locale)}`);
  await page.waitForFunction(() => Boolean((window as unknown as { __harnessOrb?: unknown }).__harnessOrb));
}

async function phase(page: Page): Promise<string> {
  return page.locator('[data-testid="orb"]').getAttribute("data-phase") ?? "";
}

async function statusText(page: Page): Promise<string> {
  return (await page.locator("#status-label").textContent()) ?? "";
}

async function clickOrb(page: Page): Promise<void> {
  await page.locator('[data-testid="orb"]').click({ position: { x: 10, y: 10 } });
  await page.waitForTimeout(5);
}

async function tap(page: Page, action: "press" | "release"): Promise<void> {
  await page.evaluate((value) => {
    (window as unknown as { __emitKey(action: string): void }).__emitKey(value);
  }, action);
}

test.describe("microphone orb page", () => {
  let server: Server;
  let origin: string;
  let api: ApiState;

  test.beforeEach(async ({ page }) => {
    api = freshApi();
    const started = await startServer(api);
    server = started.server;
    origin = started.origin;
    await openOrb(page, api, origin);
  });

  test.afterEach(async () => {
    await new Promise<void>((done) => server.close(() => done()));
  });

  test("one tap is one recording", async ({ page }) => {
    const count = (name: "__micCalls" | "__micTracks") =>
      page.evaluate((key) => (window as unknown as Record<string, unknown[]>)[key].length, name);
    const openTracks = () =>
      page.evaluate(
        () =>
          (window as unknown as { __micTracks: { stopped: number }[] }).__micTracks.filter(
            (track) => track.stopped === 0
          ).length
      );
    await page.clock.install();
    await page.evaluate(() => { (window as unknown as { __devices: unknown }).__devices = []; });
    api.transcription = { status: 200, body: { text: "", engine: "native", device: null } };

    // First press and release: exactly one recording opens and one track stays open.
    await tap(page, "press");
    await tap(page, "release");
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    expect(await count("__micCalls")).toBe(1);
    expect(await openTracks()).toBe(1);

    // Second press ends that one recording and sends one transcription.
    await tap(page, "press");
    await tap(page, "release");
    await page.clock.fastForward(50);
    await expect.poll(() => api.bodies.length, { timeout: 3000 }).toBe(1);
    await expect.poll(() => phase(page), { timeout: 3000 }).not.toBe("recording");
    expect(await openTracks()).toBe(0);

    // Ten quick taps never open two recordings: one new recording and one open track.
    await page.clock.fastForward(2400);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("idle");
    await page.evaluate(() => {
      const emit = (window as unknown as { __emitKey(action: string): void }).__emitKey;
      for (let i = 0; i < 10; i++) {
        emit("press");
        emit("release");
      }
    });
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    expect(await count("__micCalls")).toBe(2);
    expect(await openTracks()).toBe(1);
    expect(api.bodies).toHaveLength(1);
  });

  test("hold records while the key is down", async ({ page }) => {
    await page.clock.install();
    api.settings.shortcutMode = "hold";
    api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
    await page.evaluate(() => { (window as unknown as { __holdMic: boolean }).__holdMic = true; });
    await tap(page, "press");
    expect(await phase(page)).toBe("starting");
    await tap(page, "release");
    await page.evaluate(() => {
      const release = (window as unknown as { __releaseMic: (() => void) | null }).__releaseMic;
      if (release) release();
    });
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("idle");
    expect(api.bodies).toHaveLength(0);
    const stopped = await page.evaluate(() => (window as unknown as { __micTracks: { stopped: number }[] }).__micTracks.every((track) => track.stopped > 0));
    expect(stopped).toBe(true);
    expect(await phase(page)).toBe("idle");

    // Held open it records, and letting go ends it.
    await page.evaluate(() => { (window as unknown as { __holdMic: boolean }).__holdMic = false; });
    await tap(page, "press");
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await tap(page, "release");
    await page.clock.fastForward(100);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    expect(api.bodies).toHaveLength(1);
  });

  test("click records, click ends, busy ignores", async ({ page }) => {
    api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
    await page.evaluate(() => { (window as unknown as { __audioEmitEvery: number }).__audioEmitEvery = 50; });
    await page.evaluate(() => { (window as unknown as { __audioLevel: number }).__audioLevel = 0.2; });
    await clickOrb(page);
    await page.waitForFunction(() => document.querySelector('[data-testid="orb"]')?.getAttribute("data-phase") === "recording");
    await expect(page.locator('[data-testid="orb"]')).toHaveClass(/recording/);
    const before = await page.locator(".wave-svg line").last().getAttribute("y1");
    await expect
      .poll(() => page.locator(".wave-svg line").last().getAttribute("y1"), { timeout: 3000 })
      .not.toBe(before);
    let release!: () => void;
    api.holdTranscription = new Promise<void>((done) => (release = done));
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("transcribing");
    await clickOrb(page);
    await tap(page, "press");
    await page.waitForTimeout(30);
    expect(await phase(page)).toBe("transcribing");
    release();
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    expect(api.bodies).toHaveLength(1);
  });

  test("silence and the longest time end it", async ({ page }) => {
    await page.clock.install();
    api.settings.silenceSeconds = 1.5;
    api.settings.noiseGate = 0.01;
    await page.evaluate(() => { (window as unknown as { __audioLevel: number }).__audioLevel = 0; });
    await clickOrb(page);
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await page.clock.fastForward(1600);
    await expect.poll(() => phase(page), { timeout: 3000 }).not.toBe("recording");
    expect(api.bodies).toHaveLength(1);

    // silenceSeconds 0 never ends by silence, but 600 s always ends it.
    api.bodies.length = 0;
    await page.clock.fastForward(2300);
    api.settings.silenceSeconds = 0;
    api.settings.gain = 1;
    await page.type("body", "").catch(() => undefined);
    await page.evaluate(() => {
      const setConfig = (window as unknown as { __harnessOrb: { setConfig(c: unknown): void } }).__harnessOrb.setConfig;
      setConfig({});
    });
    await clickOrb(page);
    await page.clock.fastForward(50);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await page.clock.fastForward(5_000);
    expect(await phase(page)).toBe("recording");
    await page.clock.fastForward(600_000);
    await expect.poll(() => phase(page), { timeout: 3000 }).not.toBe("recording");
  });

  test("sends raw samples at 16 kHz", async ({ page }) => {
    api.settings.gain = 2;
    api.settings.normalize = false;
    api.settings.echoCancellation = true;
    api.settings.noiseSuppression = true;
    api.settings.autoGainControl = false;
    await page.evaluate(() => { (window as unknown as { __audioLevel: number }).__audioLevel = 0.25; });
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    expect(api.bodies).toHaveLength(1);
    const body = api.bodies[0];
    expect(body.length).toBeGreaterThan(0);
    expect(body.length % 2).toBe(0);
    expect(body.length).toBe(4096 * 2);
    const first = body.readInt16LE(0);
    expect(Math.abs(first - Math.round(0.5 * 32767))).toBeLessThanOrEqual(2);
    expect(api.urls[0]).toContain("locale=en-US");
    const constraints = await page.evaluate(() => (window as unknown as { __micCalls: { audio: Record<string, unknown> }[] }).__micCalls[0]);
    expect(constraints.audio).toMatchObject({
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: false,
    });
  });

  test("a missing microphone falls back to the default", async ({ page }) => {
    api.settings.device = "USB Mic";
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    const matched = await page.evaluate(() => (window as unknown as { __micCalls: { audio: { deviceId?: unknown } }[] }).__micCalls[0]);
    expect(matched.audio.deviceId).toEqual({ exact: "usb-1" });
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    await page.waitForTimeout(2300);

    api.settings.device = "Missing Mic";
    const before = await page.evaluate(() => (window as unknown as { __micCalls: unknown[] }).__micCalls.length);
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    const fallback = await page.evaluate((index) => (window as unknown as { __micCalls: { audio: { deviceId?: unknown } }[] }).__micCalls[index], before);
    expect(fallback.audio.deviceId).toBeUndefined();
    expect(await phase(page)).toBe("recording");
  });

  test("every end says what happened", async ({ page }) => {
    await page.clock.install();
    const cases: Array<{
      title: string;
      setup: () => Promise<void> | void;
      text: string;
      delivered: boolean;
    }> = [
      {
        title: "pasted",
        setup: () => {
          api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
          api.deliverResult = { clipboard: true, pasted: true, reason: null };
        },
        text: "",
        delivered: true,
      },
      {
        title: "copied",
        setup: () => {
          api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
          api.deliverResult = { clipboard: true, pasted: false, reason: "Session does not support auto-paste" };
        },
        text: "Copied",
        delivered: true,
      },
      {
        title: "empty",
        setup: () => {
          api.transcription = { status: 200, body: { text: "", engine: "native", device: null } };
        },
        text: "Nothing heard",
        delivered: false,
      },
      {
        title: "refused microphone",
        setup: () => {
          api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
          return page.evaluate(() => { (window as unknown as { __rejectMic: string | null }).__rejectMic = "NotAllowedError"; }).then(() => undefined);
        },
        text: "Microphone access denied",
        delivered: false,
      },
      {
        title: "503",
        setup: () => {
          api.transcription = { status: 503, body: { message: "The engine is not usable" } };
        },
        text: "The engine is not usable",
        delivered: false,
      },
    ];
    for (const entry of cases) {
      await page.evaluate(() => {
        (window as unknown as { __rejectMic: string | null }).__rejectMic = null;
        (window as unknown as { __deliverResult: unknown }).__deliverResult = { clipboard: true, pasted: true, reason: null };
      });
      await entry.setup();
      await page.evaluate((result) => {
        (window as unknown as { __deliverResult: unknown }).__deliverResult = result;
      }, api.deliverResult);
      const deliveredBefore = await page.evaluate(() => (window as unknown as { __deliveredTexts: string[] }).__deliveredTexts.length);
      await clickOrb(page);
      await page.clock.fastForward(30);
      await expect.poll(() => phase(page), { timeout: 3000, message: entry.title }).toBe("notice");
      const notice = await statusText(page);
      expect(notice, entry.title).toBe(entry.text);
      if (entry.title === "pasted") {
        await page.clock.fastForward(400);
        const shown = await page.evaluate(() => {
          const root = document.getElementById("orb-root")!;
          const check = root.querySelector(".icon-check") as HTMLElement;
          const resizes = (window as unknown as { __invokes: { command: string; args?: { width?: number } }[] }).__invokes.filter(
            (call) => call.command === "orb_resize"
          );
          return { className: root.className, check: getComputedStyle(check).opacity, width: resizes.at(-1)?.args?.width };
        });
        expect(shown.className).toBe("done");
        expect(Number(shown.check)).toBeGreaterThan(0);
        expect(shown.width).toBe(44);
      }
      const deliveries = await page.evaluate(() => (window as unknown as { __deliveredTexts: string[] }).__deliveredTexts.length);
      if (entry.delivered) expect(deliveries, entry.title).toBeGreaterThan(deliveredBefore);
      else expect(deliveries, entry.title).toBe(deliveredBefore);
      await page.clock.fastForward(2300);
      await expect.poll(() => phase(page), { timeout: 3000, message: entry.title }).toBe("idle");
    }
  });

  test("no usable engine opens no microphone", async ({ page }) => {
    api.status = {
      ...DEFAULT_STATUS,
      resolved: "browser",
      fallback: "voice.engine.noForOs",
      engines: [{ id: "native", usable: false, reason: "voice.engine.noForOs" }],
    };
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    const calls = await page.evaluate(() => (window as unknown as { __micCalls: unknown[] }).__micCalls.length);
    expect(calls).toBe(0);
    expect(await statusText(page)).toContain("recording package is not installed");
  });

  test("the window grows before the pill and shrinks after it", async ({ page }) => {
    api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
    await page.evaluate(() => {
      const state = window as unknown as {
        __invokes: { command: string; args?: { width?: number } }[];
        __order: { width: string; resizes: (number | undefined)[] }[];
      };
      state.__order = [];
      const root = document.getElementById("orb-root")!;
      new MutationObserver(() => {
        const resizes = state.__invokes
          .filter((call) => call.command === "orb_resize")
          .map((call) => call.args?.width);
        state.__order.push({ width: root.style.width, resizes: resizes.slice() });
      }).observe(root, { attributes: true, attributeFilter: ["style"] });
    });
    const snapshot = () =>
      page.evaluate(() => {
        const state = window as unknown as {
          __invokes: { command: string; args?: { width?: number } }[];
          __order: { width: string; resizes: (number | undefined)[] }[];
        };
        const root = document.getElementById("orb-root") as HTMLElement;
        return {
          styleWidth: root.style.width,
          resizes: state.__invokes
            .filter((call) => call.command === "orb_resize")
            .map((call) => call.args?.width),
          order: state.__order,
          computedWidth: root.getBoundingClientRect().width,
        };
      });

    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await expect.poll(async () => (await snapshot()).styleWidth, { timeout: 3000 }).toBe("134px");
    const expanded = await snapshot();
    // The native window was already 134 when the pill started to grow.
    expect(expanded.order.find((entry) => entry.width === "134px")?.resizes.at(-1)).toBe(134);

    let release!: () => void;
    api.holdTranscription = new Promise<void>((done) => (release = done));
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("transcribing");
    await expect.poll(async () => (await snapshot()).styleWidth, { timeout: 3000 }).toBe("44px");
    const collapsing = await snapshot();
    // The pill collapses inside the still-wide window; the shrink comes last.
    expect(collapsing.order.find((entry) => entry.width === "44px")?.resizes.at(-1)).toBe(134);
    const samples: { computed: number; native: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const now = await snapshot();
      samples.push({ computed: now.computedWidth, native: now.resizes.at(-1) ?? 44 });
      await page.waitForTimeout(20);
    }
    await expect.poll(async () => (await snapshot()).resizes.at(-1), { timeout: 3000 }).toBe(44);
    for (const sample of samples) {
      expect(sample.native).toBe(134);
      expect(sample.computed).toBeGreaterThanOrEqual(43.5);
      expect(sample.computed).toBeLessThanOrEqual(sample.native + 0.5);
    }
    release();
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
  });

  test("start and end cues sound, stay out of the recorded audio, and a failed cue never stops recording", async ({ page }) => {
    api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
    await page.evaluate(() => { (window as unknown as { __audioLevel: number }).__audioLevel = 0.25; });
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __cues: unknown[] }).__cues.length), { timeout: 3000 })
      .toBe(1);
    const start = await page.evaluate(() => {
      const state = window as unknown as {
        __cues: { frequency: number; type: string; contextId: number; toDestination: boolean }[];
        __audioContexts: { id: number; kind: { oscillator: boolean; mediaSource: boolean; scriptProcessor: boolean } }[];
      };
      const cue = state.__cues[0];
      const context = state.__audioContexts.find((entry) => entry.id === cue.contextId)!;
      return { cue, kind: context.kind };
    });
    expect(start.cue.frequency).toBe(660);
    expect(start.cue.toDestination).toBe(true);
    expect(start.kind).toEqual({ oscillator: true, mediaSource: false, scriptProcessor: false });

    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    await expect
      .poll(() => page.evaluate(() => (window as unknown as { __cues: unknown[] }).__cues.length), { timeout: 3000 })
      .toBe(2);
    const end = await page.evaluate(() => (window as unknown as { __cues: { frequency: number; toDestination: boolean }[] }).__cues[1]);
    expect(end.frequency).toBe(440);
    expect(end.frequency).not.toBe(start.cue.frequency);
    expect(end.toDestination).toBe(true);
    // The posted audio holds only the microphone signal: the cue never mixed into it.
    expect(api.bodies).toHaveLength(1);
    expect(Math.abs(api.bodies[0].readInt16LE(0) - Math.round(0.25 * 32767))).toBeLessThanOrEqual(2);

    await expect.poll(() => phase(page), { timeout: 6000 }).toBe("idle");
    await page.evaluate(() => { (window as unknown as { __failCue: boolean }).__failCue = true; });
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("notice");
    expect(api.bodies).toHaveLength(2);
  });

  test("the recording bars are the chat capture row and respect reduced motion", async ({ page }) => {
    expect(await page.locator(".wave-svg line").count()).toBe(80);
    expect(await page.locator(".wave-svg").getAttribute("viewBox")).toBe("0 0 640 40");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __harnessOrb?: unknown }).__harnessOrb));
    api.transcription = { status: 200, body: { text: "hello", engine: "native", device: null } };
    await page.evaluate(() => { (window as unknown as { __audioLevel: number }).__audioLevel = 0.2; });
    await clickOrb(page);
    await expect.poll(() => phase(page), { timeout: 3000 }).toBe("recording");
    await expect
      .poll(() =>
        page.evaluate(() => {
          const lines = Array.from(document.querySelectorAll(".wave-svg line"));
          return Array.from(
            new Set(lines.map((line) => Math.round(Number(line.getAttribute("y2")) - Number(line.getAttribute("y1")))))
          );
        })
      )
      .toEqual([36]);
  });
});
