/**
 * @module harness-voice/backend/services/VoiceGpuService
 * @description The graphics card: what it is, which pack it takes and its install
 */
import "reflect-metadata";
import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  VOICE_GPU_PACKS,
  gpuVariants,
  parseLspci,
  parseNvidiaSmi,
  type VoiceGpuCard,
  type VoiceGpuVariant,
  type VoiceGpuView,
} from "../../shared/catalog.js";
import { VoiceError } from "../../shared/errors.js";
import type { VoiceInstallState } from "../../shared/health.js";
import { captureEnvironment } from "../engines/for-os.js";
import type { VoiceInstaller } from "../install/installer.js";
import { checkLoad, gpuFolder, gpuPlan, gpuPlanId } from "../install/plans.js";
import type { VoiceHealthService } from "./VoiceHealthService.js";
import type { VoiceSettingsService } from "./VoiceSettingsService.js";

const LOAD_PACK = "process.dlopen({ exports: {} }, process.argv[1])";
const RUNNING: readonly VoiceInstallState["state"][] = ["downloading", "verifying", "extracting", "authorizing"];

/** System libraries a pack may miss, by what the loader says. Debian names; DSH `voice.ts`. */
const LIBRARIES = [
  { pattern: /libvulkan/i, plan: "voice.libs.vulkan", apt: "libvulkan1" },
  { pattern: /libnccl/i, plan: "voice.libs.nccl", apt: "libnccl2" },
  { pattern: /libcuda|libcudart|libcublas/i, plan: "voice.libs.cuda", apt: "nvidia-cuda-toolkit" },
];

/** Seams of the machine; tests replace them. */
export interface VoiceGpuOptions {
  readonly platform?: string;
  readonly arch?: string;
  /** Runs `nvidia-smi` or `lspci` and answers what it printed. */
  readonly run?: (program: string, args: string[]) => Promise<string>;
  /** Node program of the load check. */
  readonly node?: string;
  readonly pollMs?: number;
}

/**
 * @description The graphics acceleration of Whisper
 * @summary Registered as `harness-voice-gpu`. The card decides the drivers; each pack is
 * loaded once in a process apart before it counts as ready, and the processor is the last way.
 * @class VoiceGpuService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-gpu")
export class VoiceGpuService extends Service {
  private installer?: VoiceInstaller;
  private settings?: VoiceSettingsService;
  private options: VoiceGpuOptions = {};
  private detected?: Promise<VoiceGpuCard | null>;
  private turningOn?: { abort: AbortController; done: Promise<void> };
  /** Why each driver failed, until the next try; nothing of it has to come back. */
  private readonly failures = new Map<VoiceGpuVariant, string>();

  constructor() {
    super();
  }

  /**
   * @description Registers the plans of the packs and of the system libraries, and the health row
   * @param {VoiceInstaller | undefined} installer - the installer of the host.
   * @param {VoiceSettingsService} settings - the settings service.
   * @param {VoiceHealthService} [health] - the health list that gets the row.
   * @param {VoiceGpuOptions} [options] - empty for the real machine.
   * @return {function(): void} disposer.
   */
  attach(
    installer: VoiceInstaller | undefined,
    settings: VoiceSettingsService,
    health?: VoiceHealthService,
    options: VoiceGpuOptions = {}
  ): () => void {
    this.installer = installer;
    this.settings = settings;
    this.options = options;
    this.detected = undefined;
    this.failures.clear();
    const { platform = process.platform, arch = process.arch } = options;
    const env = captureEnvironment();
    const disposers: (() => void)[] = [];
    if (installer) {
      for (const variant of ["cuda", "vulkan"] as const) {
        const plan = gpuPlan(variant, platform, arch, (entry) =>
          checkLoad(options.node ?? process.execPath, LOAD_PACK, entry, env).catch((error: unknown) => {
            // The installer keeps only a code: the reason is kept here.
            this.failures.set(variant, (error instanceof Error ? error.message : String(error)).slice(-500));
            throw error;
          })
        );
        if (plan) disposers.push(installer.register(plan));
      }
      for (const library of LIBRARIES) {
        disposers.push(installer.register({ id: library.plan, packages: { apt: [library.apt] } }));
      }
    }
    const row = health && this.healthRow(health);
    return () => {
      this.turningOn?.abort.abort();
      row?.();
      for (const dispose of disposers) dispose();
      this.installer = undefined;
    };
  }

  /** The card of the machine, asked once. */
  card(): Promise<VoiceGpuCard | null> {
    this.detected ??= this.detect();
    return this.detected;
  }

  /** The installed pack the settings turn on, or `undefined` for the processor. */
  async active(...args: MaybeContextualArg<any>): Promise<{ variant: VoiceGpuVariant; packRoot: string } | undefined> {
    const settings = await this.settings?.get(...args);
    const variant = settings?.gpuEnabled ? settings.gpuVariant : "";
    if (!variant || !this.installer || (await this.planState(variant)) !== "ready") return undefined;
    return { variant, packRoot: this.installer.path(gpuFolder(variant), "node_modules") };
  }

  /**
   * @description The card, its drivers and the state of the install
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} what the screen shows.
   */
  async view(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const card = await this.card();
    const variants = gpuVariants(card);
    const settings = await this.settings?.get(...args);
    const { platform = process.platform, arch = process.arch } = this.options;
    const size = variants[0] && VOICE_GPU_PACKS[`${platform}-${arch}`]?.[variants[0]]?.unpackedBytes;
    let state: VoiceInstallState["state"] = "absent";
    let progress: number | undefined;
    for (const variant of variants) {
      const install = await this.installState(variant);
      const now = install?.state ?? "absent";
      if (now === "ready" || RUNNING.includes(now)) state = now;
      if (RUNNING.includes(now)) progress = install?.progress;
    }
    // While it is turned on it runs, also after the pack is ready and until the driver is saved.
    if (this.turningOn) state = RUNNING.includes(state) ? state : "downloading";
    else if (state === "absent" && this.failures.size) state = "failed";
    return {
      card,
      variants,
      ...(size && { sizeBytes: size }),
      enabled: Boolean(settings?.gpuEnabled),
      variant: settings?.gpuVariant ?? "",
      state,
      ...(progress !== undefined && { progress }),
      failures: [...this.failures].map(([variant, reason]) => ({ variant, reason })),
    };
  }

  /**
   * @description Turns the acceleration on: installs the first driver that installs and loads
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} the view while the install runs.
   * @throws {VoiceError} (409) no card takes a driver, or the server installs nothing.
   */
  async enable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const { log, ctxArgs } = (await this.logCtx(args, "enable", true)).for(this.enable);
    const { platform = process.platform, arch = process.arch } = this.options;
    const packs = VOICE_GPU_PACKS[`${platform}-${arch}`] ?? {};
    const variants = gpuVariants(await this.card()).filter((variant) => packs[variant]);
    if (!variants.length || !this.installer || !this.settings) {
      throw new VoiceError("This machine has no card to accelerate with", "VoiceNoGpuError", 409);
    }
    if (!this.turningOn) {
      const abort = new AbortController();
      this.failures.clear();
      const job = { abort, done: Promise.resolve() };
      this.turningOn = job;
      job.done = this.tryVariants(variants, abort.signal)
        .catch((error: unknown) => {
          log.warn("The acceleration failed to turn on", {
            error: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          if (this.turningOn === job) this.turningOn = undefined;
        });
      log.info("Turning the acceleration on", { variants });
    }
    return this.view(...ctxArgs);
  }

  /**
   * @description Turns the acceleration off and removes its packs
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceGpuView>} the view after it.
   */
  async disable(...args: MaybeContextualArg<any>): Promise<VoiceGpuView> {
    const { log, ctxArgs } = (await this.logCtx(args, "disable", true)).for(this.disable);
    const job = this.turningOn;
    job?.abort.abort();
    for (const variant of ["cuda", "vulkan"] as const) {
      await this.installer?.cancel(gpuPlanId(variant)).catch(() => undefined);
    }
    await job?.done;
    await this.settings?.update({ gpuEnabled: false, gpuVariant: "" }, ...ctxArgs);
    if (this.installer) {
      for (const variant of ["cuda", "vulkan"] as const) {
        await rm(this.installer.path(gpuFolder(variant)), { recursive: true, force: true });
      }
    }
    this.failures.clear();
    log.info("Turned the acceleration off");
    return this.view(...ctxArgs);
  }

  private async tryVariants(variants: VoiceGpuVariant[], signal: AbortSignal): Promise<void> {
    const installer = this.installer!;
    await this.settings!.update({ gpuEnabled: true, gpuVariant: "" });
    for (const variant of variants) {
      if (signal.aborted) return;
      const id = gpuPlanId(variant);
      installer.start(id);
      let state = await installer.state(id);
      while (RUNNING.includes(state.state)) {
        await new Promise((resolve) => setTimeout(resolve, this.options.pollMs ?? 500));
        state = await installer.state(id);
      }
      if (signal.aborted) return;
      if (state.state === "ready") {
        await this.settings!.update({ gpuEnabled: true, gpuVariant: variant });
        return;
      }
      if (!this.failures.has(variant)) this.failures.set(variant, `The install failed: ${state.code ?? "failed"}`);
    }
    await this.settings!.update({ gpuEnabled: false, gpuVariant: "" });
  }

  private async installState(variant: VoiceGpuVariant): Promise<VoiceInstallState | undefined> {
    return this.installer?.state(gpuPlanId(variant)).catch(() => undefined);
  }

  private async planState(variant: VoiceGpuVariant): Promise<VoiceInstallState["state"]> {
    return (await this.installState(variant))?.state ?? "absent";
  }

  private async detect(): Promise<VoiceGpuCard | null> {
    const run =
      this.options.run ??
      (async (program: string, args: string[]) =>
        (await promisify(execFile)(program, args, { timeout: 1500, env: captureEnvironment() })).stdout);
    const nvidia = await run("nvidia-smi", ["--query-gpu=name,compute_cap", "--format=csv,noheader"])
      .then(parseNvidiaSmi)
      .catch(() => null);
    return nvidia ?? run("lspci", ["-mm"]).then(parseLspci).catch(() => null);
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
        const reasons = [...this.failures.values()].join(" ");
        const library = LIBRARIES.find((entry) => entry.pattern.test(reasons));
        plan = library?.plan;
        if (!library) return { ok: true, detail: "voice.health.gpu.fine" };
        return {
          ok: false,
          detail: "voice.health.gpu.missingLibrary",
          fix: { kind: "admin", command: `sudo apt-get install -y ${library.apt}` },
        };
      },
    });
  }
}
