/**
 * @module harness/core/gpu/GpuDriverService
 * @description The graphics card: what it is, which driver it takes and the install of packs
 * @summary The card decides the drivers; each pack of a consumer is installed by the core
 * installer and loaded once before it counts as ready, and the processor is the last way.
 */
import "reflect-metadata";
import { execFile } from "node:child_process";
import { rm } from "node:fs/promises";
import { promisify } from "node:util";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import type { InstallState } from "../../../shared/externals";
import type { ExternalInstaller } from "../externals/types";
import { gpuVariants, parseLspci, parseNvidiaSmi } from "./detect";
import type { GpuAcceleration, GpuCard, GpuConsumer, GpuDrivers, GpuVariant, GpuView } from "./types";

const RUNNING: readonly InstallState["state"][] = ["downloading", "verifying", "extracting", "authorizing"];

/** System libraries a pack may miss, by what the loader says. Debian names; DSH `voice.ts`. */
const LIBRARIES = [
  { pattern: /libvulkan/i, name: "vulkan", apt: "libvulkan1" },
  { pattern: /libnccl/i, name: "nccl", apt: "libnccl2" },
  { pattern: /libcuda|libcudart|libcublas/i, name: "cuda", apt: "nvidia-cuda-toolkit" },
];

/** Settings of {@link GpuDriverService}; tests give fakes. */
export interface GpuDriverOptions {
  /** Installs the packs; without it nothing is turned on. */
  readonly installer?: ExternalInstaller;
  /** Runs `nvidia-smi` or `lspci` and answers what it printed. */
  readonly run?: (program: string, args: string[]) => Promise<string>;
  readonly pollMs?: number;
}

/** What the programs of the card get from the server: no key of the harness or a provider. */
function detectionEnvironment(): NodeJS.ProcessEnv {
  const names = ["PATH", "HOME", "LANG", "SystemRoot", "SystemDrive"];
  return Object.fromEntries(names.flatMap((name) => (process.env[name] ? [[name, process.env[name]]] : [])));
}

/**
 * @description The one graphics driver service of the harness
 * @summary Registered as `harness-gpu-driver` and given to plugins as `ctx.gpu`.
 * @class GpuDriverService
 * @extends Service
 * @category Core
 */
@service("harness-gpu-driver")
export class GpuDriverService extends Service implements GpuDrivers {
  private options: GpuDriverOptions = {};
  private detected?: Promise<GpuCard | null>;

  constructor() {
    super();
  }

  /**
   * @description Sets the collaborators, forgetting the card
   * @param {GpuDriverOptions} [options] - the installer; the rest is empty for the real machine.
   * @return {GpuDriverService} this service.
   */
  configure(options: GpuDriverOptions = {}): GpuDriverService {
    this.options = options;
    this.detected = undefined;
    return this;
  }

  /** The card of the machine, asked once. */
  card(): Promise<GpuCard | null> {
    this.detected ??= this.detect();
    return this.detected;
  }

  /**
   * @description Registers the packs of a consumer and the plans of the system libraries
   * @param {GpuConsumer} consumer - its packs, load check and switch.
   * @return {GpuAcceleration} the acceleration of that consumer.
   */
  attach(consumer: GpuConsumer): GpuAcceleration {
    const { installer, pollMs = 500 } = this.options;
    this.detected = undefined;
    let turningOn: { abort: AbortController; done: Promise<void> } | undefined;
    let disposed = false;
    // Why each driver failed, until the next try; nothing of it has to come back.
    const failures = new Map<GpuVariant, string>();
    const packs = Object.entries(consumer.plans) as [GpuVariant, NonNullable<GpuConsumer["plans"]["cuda"]>][];
    const disposers: (() => void)[] = [];
    if (installer) {
      for (const [variant, plan] of packs) {
        const load = plan.verify;
        disposers.push(
          installer.register({
            ...plan,
            ...(load && {
              verify: (folder: string) =>
                load(folder).catch((error: unknown) => {
                  // The installer keeps only a code: the reason is kept here.
                  failures.set(variant, (error instanceof Error ? error.message : String(error)).slice(-500));
                  throw error;
                }),
            }),
          })
        );
      }
      for (const library of LIBRARIES) {
        disposers.push(
          installer.register({ id: `${consumer.id}.libs.${library.name}`, packages: { apt: [library.apt] } })
        );
      }
    }

    const installState = async (variant: GpuVariant): Promise<InstallState | undefined> => {
      const plan = consumer.plans[variant];
      return plan && installer?.state(plan.id).catch(() => undefined);
    };

    const tryVariants = async (variants: GpuVariant[], signal: AbortSignal): Promise<void> => {
      await consumer.write({ enabled: true, variant: "" });
      for (const variant of variants) {
        if (signal.aborted) return;
        const { id } = consumer.plans[variant]!;
        // An installed pack is reused as it is: turning the acceleration on again downloads nothing.
        let state = await installer!.state(id);
        if (state.state !== "ready") {
          installer!.start(id);
          state = await installer!.state(id);
          while (RUNNING.includes(state.state)) {
            await new Promise((resolve) => setTimeout(resolve, pollMs));
            state = await installer!.state(id);
          }
        }
        if (signal.aborted) return;
        if (state.state === "ready") {
          await consumer.write({ enabled: true, variant });
          return;
        }
        if (!failures.has(variant)) failures.set(variant, `The install failed: ${state.code ?? "failed"}`);
      }
      await consumer.write({ enabled: false, variant: "" });
    };

    const view = async (...args: MaybeContextualArg<any>): Promise<GpuView> => {
      const card = await this.card();
      const variants = gpuVariants(card);
      const choice = await consumer.read(...args);
      let state: InstallState["state"] = "absent";
      let progress: number | undefined;
      for (const variant of variants) {
        const install = await installState(variant);
        const now = install?.state ?? "absent";
        if (now === "ready" || RUNNING.includes(now)) state = now;
        if (RUNNING.includes(now)) progress = install?.progress;
      }
      // While it is turned on it runs, also after the pack is ready and until the driver is saved.
      if (turningOn) state = RUNNING.includes(state) ? state : "downloading";
      else if (state === "absent" && failures.size) state = "failed";
      return {
        card,
        variants,
        enabled: Boolean(choice?.enabled),
        variant: choice?.variant ?? "",
        state,
        ...(progress !== undefined && { progress }),
        failures: [...failures].map(([variant, reason]) => ({ variant, reason })),
      };
    };

    return {
      view,
      active: async (...args) => {
        const choice = await consumer.read(...args);
        const variant = choice?.enabled ? choice.variant : "";
        const plan = variant && consumer.plans[variant];
        if (!variant || !plan || !installer || (await installState(variant))?.state !== "ready") return undefined;
        return { variant, root: installer.path(plan.destination) };
      },
      enable: async (...args) => {
        const { log, ctxArgs } = (await this.logCtx(args, "enable", true)).for(this.attach);
        const variants = gpuVariants(await this.card()).filter((variant) => consumer.plans[variant]);
        // Asked again: the consumer may have been disposed while the card was detected.
        if (disposed || !variants.length || !installer) return undefined;
        if (!turningOn) {
          const abort = new AbortController();
          failures.clear();
          const job = { abort, done: Promise.resolve() };
          turningOn = job;
          job.done = tryVariants(variants, abort.signal)
            .catch((error: unknown) => {
              log.warn("The acceleration failed to turn on", {
                consumer: consumer.id,
                error: error instanceof Error ? error.message : String(error),
              });
            })
            .finally(() => {
              if (turningOn === job) turningOn = undefined;
            });
          log.info("Turning the acceleration on", { consumer: consumer.id, variants });
        }
        return view(...ctxArgs);
      },
      disable: async (...args) => {
        const { log, ctxArgs } = (await this.logCtx(args, "disable", true)).for(this.attach);
        const job = turningOn;
        job?.abort.abort();
        for (const [, plan] of packs) await installer?.cancel(plan.id).catch(() => undefined);
        await job?.done;
        await consumer.write({ enabled: false, variant: "" }, ...ctxArgs);
        failures.clear();
        log.info("Turned the acceleration off", { consumer: consumer.id });
        return view(...ctxArgs);
      },
      remove: async (...args) => {
        const { log, ctxArgs } = (await this.logCtx(args, "remove", true)).for(this.attach);
        const job = turningOn;
        job?.abort.abort();
        for (const [, plan] of packs) await installer?.cancel(plan.id).catch(() => undefined);
        await job?.done;
        await consumer.write({ enabled: false, variant: "" }, ...ctxArgs);
        if (installer) {
          for (const [, plan] of packs) {
            await rm(installer.path(plan.destination), { recursive: true, force: true });
          }
        }
        failures.clear();
        log.info("Removed the graphics driver packs", { consumer: consumer.id });
        return view(...ctxArgs);
      },
      missingLibrary: () => {
        const reasons = [...failures.values()].join(" ");
        const library = LIBRARIES.find((entry) => entry.pattern.test(reasons));
        return (
          library && {
            plan: `${consumer.id}.libs.${library.name}`,
            command: `sudo apt-get install -y ${library.apt}`,
          }
        );
      },
      dispose: () => {
        disposed = true;
        turningOn?.abort.abort();
        for (const dispose of disposers.splice(0)) dispose();
      },
    };
  }

  private async detect(): Promise<GpuCard | null> {
    const run =
      this.options.run ??
      (async (program: string, args: string[]) =>
        (await promisify(execFile)(program, args, { timeout: 1500, env: detectionEnvironment() })).stdout);
    const nvidia = await run("nvidia-smi", ["--query-gpu=name,compute_cap", "--format=csv,noheader"])
      .then(parseNvidiaSmi)
      .catch(() => null);
    return nvidia ?? run("lspci", ["-mm"]).then(parseLspci).catch(() => null);
  }
}
