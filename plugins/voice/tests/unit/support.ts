import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { GpuDriverService, type GpuDriverOptions } from "../../../../src/backend/core/gpu/GpuDriverService.js";
import type { VoiceInstallPlan } from "../../src/backend/install/installer.js";
import { VoiceGpuService, type VoiceGpuOptions } from "../../src/backend/services/VoiceGpuService.js";
import { VoiceHealthService } from "../../src/backend/services/VoiceHealthService.js";
import { VoiceModelsService, type VoiceModelsOptions } from "../../src/backend/services/VoiceModelsService.js";
import {
  VoiceTranscriptionService,
  type VoiceTranscriptionOptions,
} from "../../src/backend/services/VoiceTranscriptionService.js";
import { VoiceSettingsService } from "../../src/backend/services/VoiceSettingsService.js";
import type { VoiceInstallState } from "../../src/shared/health.js";
import { DEFAULT_VOICE_SETTINGS } from "../../src/shared/models/VoiceSettings.js";

/** Service keys the voice plugin registers; the `@service` decorator makes each a singleton. */
const VOICE_SERVICE_KEYS = [
  "harness-voice",
  "harness-voice-settings",
  "harness-voice-models",
  "harness-voice-gpu",
  "harness-gpu-driver",
  "harness-voice-transcription",
  "harness-voice-health",
];

/**
 * @description Drops the cached singleton of every voice service
 * @summary The decaf `@service` decorator turns the class into a factory of one shared
 * instance. Clearing the cached instance makes the next `new` build a fresh one, so a test
 * does not inherit the state of the previous one.
 * @return {void}
 * @function resetVoiceServices
 */
export function resetVoiceServices(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown } | undefined>;
  };
  for (const key of VOICE_SERVICE_KEYS) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
}

/** Encrypted secret store of the tests: keeps what was stored in memory. */
export class FakeSecrets {
  readonly stored = new Map<string, string>();
  readonly deleted: string[] = [];
  async store(name: string, value: string): Promise<void> {
    this.stored.set(name, value);
  }
  async retrieve(name: string): Promise<string> {
    const value = this.stored.get(name);
    if (value === undefined) throw new Error(`secret "${name}" does not exist`);
    return value;
  }
  async exists(name: string): Promise<boolean> {
    return this.stored.has(name);
  }
  async delete(name: string): Promise<void> {
    this.deleted.push(name);
    this.stored.delete(name);
  }
}

/** The installer of the tests: no download, only the folders and the states. */
export class FakeInstaller {
  readonly root = mkdtempSync(join(tmpdir(), "voice-externals-"));
  readonly plans = new Map<string, VoiceInstallPlan>();
  readonly started: string[] = [];
  /** Plans that stay downloading until cancelled. */
  readonly held = new Set<string>();
  private readonly states = new Map<string, VoiceInstallState>();

  register(plan: VoiceInstallPlan): () => void {
    this.plans.set(plan.id, plan);
    return () => void this.plans.delete(plan.id);
  }

  path(...segments: string[]): string {
    return join(this.root, ...segments);
  }

  /** Puts a plan on disk as installed. */
  ready(...ids: string[]): void {
    for (const id of ids) this.states.set(id, { id, state: "ready" });
  }

  start(id: string): VoiceInstallState {
    this.started.push(id);
    const state: VoiceInstallState = { id, state: "downloading", progress: 0 };
    this.states.set(id, state);
    if (!this.held.has(id)) void this.finish(id);
    return { ...state };
  }

  async cancel(id: string): Promise<VoiceInstallState> {
    if (this.states.get(id)?.state !== "ready") this.states.delete(id);
    return this.state(id);
  }

  async state(id: string): Promise<VoiceInstallState> {
    const plan = this.plans.get(id);
    const known = this.states.get(id);
    // A removed folder is an install that is gone, as on disk.
    if (known?.state === "ready" && plan && "destination" in plan && this.made.has(plan.destination)) {
      if (!existsSync(this.path(plan.destination))) return { id, state: "absent" };
    }
    // A marker written by an import is an install, as the host installer reads it.
    if (plan && "destination" in plan) {
      const marker = this.path(plan.destination, "INSTALLED.json");
      if (existsSync(marker)) {
        try {
          if (JSON.parse(readFileSync(marker, "utf8")).id === plan.id) return { id, state: "ready" };
        } catch {
          // An unreadable marker is not an install.
        }
      }
    }
    return { ...(known ?? { id, state: "absent" }) };
  }

  /** Destinations the fake wrote, so their removal shows. */
  private readonly made = new Set<string>();

  private async finish(id: string): Promise<void> {
    const plan = this.plans.get(id)!;
    try {
      if ("destination" in plan) {
        mkdirSync(this.path(plan.destination), { recursive: true });
        this.made.add(plan.destination);
        await plan.verify?.(this.path(plan.destination));
      }
      this.states.set(id, { id, state: "ready" });
    } catch {
      this.states.set(id, { id, state: "failed", code: "verify" });
    }
  }
}

/** What a fake engine was asked. */
export interface FakeEngineCall {
  pid: number;
  load?: { engine: string; options: unknown; variant: string | null };
  piece?: { file: string; language: string | null; text: string; seconds: number };
}

/** How the fake engines behave; written beside them, as the child gets no variable of the test. */
export interface FakeEngineControl {
  text?: string | string[];
  failLoad?: string;
  failVariant?: boolean;
  /** Whisper throws on a piece; Parakeet does not. */
  failWhisper?: boolean;
  silent?: boolean;
  crash?: boolean;
}

const FAKE_ENGINE = `
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname.slice(0, __dirname.indexOf('voice' + path.sep + 'runtime'));
const control = () => { try { return JSON.parse(fs.readFileSync(path.join(root, 'control.json'))); } catch { return {}; } };
const log = (entry) => fs.appendFileSync(path.join(root, 'log'), JSON.stringify({ pid: process.pid, ...entry }) + '\\n');
let count = 0;
function answer(file, language, samples = (fs.statSync(file).size - 44) / 2) {
  const { text = 'piece', crash } = control();
  if (crash) process.exit(3);
  const said = Array.isArray(text) ? text[count] : text;
  count++;
  log({ piece: { file, language, text: said, seconds: samples / 16000 } });
  return said;
}
exports.initWhisper = async (options, variant) => {
  if (control().failLoad) throw new Error(control().failLoad);
  log({ load: { engine: 'whisper', options, variant: variant || null } });
  return { transcribeFile: (file, { language }) => ({ promise: new Promise((resolve, reject) => {
    if (control().failWhisper) return reject(new Error('decode failed'));
    if (control().failVariant && variant) return process.exit(4);
    if (control().silent) return;
    resolve({ result: answer(file, language) });
  }) }) };
};
exports.OfflineRecognizer = class {
  constructor(options) {
    if (control().failLoad) throw new Error(control().failLoad);
    log({ load: { engine: 'parakeet', options, variant: null } });
  }
  createStream() { return { acceptWaveform: ({ samples }) => { this.samples = samples.length; } }; }
  decode() { if (control().failDecode) throw new Error('decode failed'); }
  getResult() { return { text: answer('', null, this.samples) }; }
};
`;

/** Puts both fake engines where the installer would. */
export function fakeEngines(installer: FakeInstaller): {
  control(value: FakeEngineControl): void;
  calls(): FakeEngineCall[];
} {
  for (const [engine, name] of [
    ["whisper", "@fugood/whisper.node"],
    ["parakeet", "sherpa-onnx-node"],
  ]) {
    const folder = installer.path("voice", "runtime", engine!, "node_modules", name!);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "index.js"), FAKE_ENGINE);
  }
  const log = installer.path("log");
  return {
    control: (value) => writeFileSync(installer.path("control.json"), JSON.stringify(value)),
    calls: () =>
      existsSync(log)
        ? readFileSync(log, "utf8").trim().split("\n").map((line) => JSON.parse(line) as FakeEngineCall)
        : [],
  };
}

/** Whether the process ends within two seconds. */
export async function gone(pid: number): Promise<boolean> {
  for (let i = 0; i < 200; i++) {
    try {
      process.kill(pid, 0);
    } catch {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return false;
}

/** A recording of silence of the given seconds: 16 kHz mono PCM16. */
export function piece(seconds = 0.1): Buffer {
  return Buffer.alloc(Math.round(seconds * 16_000) * 2);
}

/** Every voice service over one fake installer, as the bundle wires them. */
export async function voiceStack(
  options: {
    models?: VoiceModelsOptions;
    gpu?: VoiceGpuOptions & Pick<GpuDriverOptions, "run" | "pollMs">;
    transcription?: VoiceTranscriptionOptions;
  } = {}
) {
  resetVoiceServices();
  const installer = new FakeInstaller();
  const secrets = new FakeSecrets();
  const settings = new VoiceSettingsService();
  settings.attachSecrets(secrets);
  // The row survives between the cases of one file: each starts from the defaults.
  await settings.update({ ...DEFAULT_VOICE_SETTINGS, id: undefined });
  const health = new VoiceHealthService();
  health.attach(installer, { load: async () => ({}) });
  const gpu = new VoiceGpuService();
  const models = new VoiceModelsService();
  const offModels = models.attach(installer, settings, health, {
    platform: "linux",
    arch: "x64",
    pollMs: 5,
    card: () => gpu.card(),
    ...options.models,
  });
  const drivers = new GpuDriverService().configure({
    installer,
    pollMs: options.gpu?.pollMs ?? 5,
    run: options.gpu?.run ?? (async () => Promise.reject(new Error("no card"))),
  });
  const offGpu = gpu.attach(drivers, settings, health, {
    platform: "linux",
    arch: "x64",
    ...options.gpu,
  });
  const transcription = new VoiceTranscriptionService();
  const offTranscription = transcription.attach(settings, models, gpu, {
    load: async () => null,
    ffmpeg: async () => true,
    ...options.transcription,
  });
  return {
    installer,
    secrets,
    settings,
    health,
    gpu,
    models,
    transcription,
    engines: fakeEngines(installer),
    async close(): Promise<void> {
      await offTranscription();
      offModels();
      offGpu();
      rmSync(installer.root, { recursive: true, force: true });
    },
  };
}

/** Waits up to four seconds for a condition. */
export async function until(check: () => unknown): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("The condition never held");
}
