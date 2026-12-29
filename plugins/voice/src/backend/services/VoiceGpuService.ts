/**
 * @module harness-voice/backend/services/VoiceGpuService
 * @description The graphics acceleration of Whisper, run by the drivers of the host
 */
import "reflect-metadata";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { VOICE_GPU_PACKS, type VoiceGpuCard, type VoiceGpuVariant, type VoiceGpuView } from "../../shared/catalog.js";
import { VoiceError } from "../../shared/errors.js";
import { captureEnvironment } from "../engines/for-os.js";
import type { VoiceAcceleration, VoiceGpuDrivers } from "../install/gpu.js";
import { checkLoad, gpuPlan } from "../install/plans.js";
import type { VoiceHealthService } from "./VoiceHealthService.js";
import type { VoiceSettingsService } from "./VoiceSettingsService.js";

const LOAD_PACK = "process.dlopen({ exports: {} }, process.argv[1])";

/** Seams of the machine; tests replace them. */
export interface VoiceGpuOptions {
  readonly platform?: string;
  readonly arch?: string;
  /** Node program of the load check. */
  readonly node?: string;
}

/**
 * @description What voice brings to the graphics drivers of the host
 * @summary Registered as `harness-voice-gpu`: the packs of Whisper, their load check, the
 * switch kept in the settings and the health row. Card, install and fallback are the host's.
 * @class VoiceGpuService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-gpu")
export class VoiceGpuService extends Service {
  private drivers?: VoiceGpuDrivers;
  private acceleration?: VoiceAcceleration;
  private options: VoiceGpuOptions = {};

  constructor() {
    super();
  }

  /**
   * @description Declares the packs to the host and adds the health row
   * @param {VoiceGpuDrivers | undefined} drivers - `ctx.gpu` of the host.
   * @param {VoiceSettingsService} settings - the settings service.
   * @param {VoiceHealthService} [health] - the health list that gets the row.
   * @param {VoiceGpuOptions} [options] - empty for the real machine.
   * @return {function(): void} disposer.
   */
  attach(
    drivers: VoiceGpuDrivers | undefined,
    settings: VoiceSettingsService,
    health?: VoiceHealthService,
    options: VoiceGpuOptions = {}
  ): () => void {
    this.drivers = drivers;
    this.options = options;
    const { platform = process.platform, arch = process.arch } = options;
    const env = captureEnvironment();
    const load = (entry: string) => checkLoad(options.node ?? process.execPath, LOAD_PACK, entry, env);
    const plans: Parameters<VoiceGpuDrivers["attach"]>[0]["plans"] = {};
    for (const variant of ["cuda", "vulkan"] as const) {
      const plan = gpuPlan(variant, platform, arch, load);
      if (plan) plans[variant] = plan;
    }
    const acceleration = drivers?.attach({
      id: "voice",
      plans,
      read: async (...args) => {
        const row = await settings.get(...args);
        return { enabled: row.gpuEnabled, variant: row.gpuVariant };
      },
      write: async ({ enabled, variant }, ...args) => {
        await settings.update({ gpuEnabled: enabled, gpuVariant: variant }, ...args);
      },
    });
    this.acceleration = acceleration;
    const row = health && this.healthRow(health);
    return () => {
      row?.();
      acceleration?.dispose();
      this.acceleration = undefined;
    };
  }

  /** The card of the machine. */
  async card(): Promise<VoiceGpuCard | null> {
    return (await this.drivers?.card()) ?? null;
  }

  /** The installed pack the settings turn on, or `undefined` for the processor. */
  async active(...args: MaybeContextualArg<any>): Promise<{ variant: VoiceGpuVariant; packRoot: string } | undefined> {
    const pack = await this.acceleration?.active(...args);
    return pack && { variant: pack.variant, packRoot: join(pack.root, "node_modules") };
  }

  /**
   * @description The card, its drivers and the state of the install
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} what the screen shows.
   */
  async view(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const view = await this.acceleration?.view(...args);
    if (!view) return { card: null, variants: [], enabled: false, variant: "", state: "absent", failures: [] };
    return this.sized(view);
  }

  /**
   * @description Turns the acceleration on: installs the first driver that installs and loads
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} the view while the install runs.
   * @throws {VoiceError} (409) no card takes a driver, or the server installs nothing.
   */
  async enable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const view = await this.acceleration?.enable(...args);
    if (!view) throw new VoiceError("This machine has no card to accelerate with", "VoiceNoGpuError", 409);
    return this.sized(view);
  }

  /**
   * @description Turns the acceleration off and keeps its packs on the disk
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} the view after it.
   */
  async disable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const view = await this.acceleration?.disable(...args);
    return view ? this.sized(view) : this.view(...args);
  }

  /**
   * @description Turns the acceleration off and removes the downloaded driver packs from the disk
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} the view after it.
   * @throws {VoiceError} (409) the plugin has no graphics driver service.
   */
  async remove(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const view = await this.acceleration?.remove(...args);
    if (!view) throw new VoiceError("This machine has no card to accelerate with", "VoiceNoGpuError", 409);
    return this.sized(view);
  }

  /** The unpacked size of the pack of the first driver, which only the catalogue knows. */
  private sized(view: VoiceGpuView): VoiceGpuView {
    const { platform = process.platform, arch = process.arch } = this.options;
    const size = view.variants[0] && VOICE_GPU_PACKS[`${platform}-${arch}`]?.[view.variants[0]]?.unpackedBytes;
    return size ? { ...view, sizeBytes: size } : view;
  }

  private healthRow(health: VoiceHealthService): () => void {
    let plan: string | undefined;
    return health.addRow({
      id: "gpu",
      level: "warn",
      shown: async () => Boolean(await this.card()),
      get plan() {
        return plan;
      },
      check: async () => {
        const library = this.acceleration?.missingLibrary();
        plan = library?.plan;
        if (!library) return { ok: true, detail: "voice.health.gpu.fine" };
        return {
          ok: false,
          detail: "voice.health.gpu.missingLibrary",
          fix: { kind: "admin", command: library.command },
        };
      },
    });
  }
}
