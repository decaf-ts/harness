/**
 * @module harness-voice/backend/services/VoiceModelsService
 * @description The models of the catalogue: list, install, remove and who is using one
 */
import "reflect-metadata";
import { rm } from "node:fs/promises";
import { availableParallelism, totalmem } from "node:os";
import { join } from "node:path";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import {
  VOICE_ENGINE_PACKAGES,
  VOICE_MODELS,
  PARAKEET_MODEL_ID,
  recommendModel,
  type VoiceGpuCard,
  type VoiceLocalEngine,
  type VoiceModel,
  type VoiceModelView,
} from "../../shared/catalog.js";
import { VoiceError } from "../../shared/errors.js";
import type { VoiceInstallState } from "../../shared/health.js";
import { captureEnvironment } from "../engines/for-os.js";
import { findOpenWhisprModel, openWhisprCacheFolder, importOpenWhisprModel } from "../import/openwhispr.js";
import type { VoiceInstaller } from "../install/installer.js";
import {
  engineFolder,
  enginePlan,
  enginePlanId,
  modelPlan,
  modelPlanId,
} from "../install/plans.js";
import type { VoiceHealthService } from "./VoiceHealthService.js";
import type { VoiceSettingsService } from "./VoiceSettingsService.js";

/** States of an install that is still working. */
const RUNNING: readonly VoiceInstallState["state"][] = ["downloading", "verifying", "extracting", "authorizing"];

/** What the install of a model with `replace` still has to do. */
interface Intent {
  readonly abort: AbortController;
  old: string[];
  waiting?: boolean;
}

/** Seams of the machine; tests replace them. */
export interface VoiceModelsOptions {
  readonly platform?: string;
  readonly arch?: string;
  readonly totalRamBytes?: number;
  readonly cpuCores?: number;
  /** Language of the machine, used when the settings detect it. */
  readonly locale?: string;
  /** Time between two looks at the install of an engine. */
  readonly pollMs?: number;
  /** The card of the machine. */
  readonly card?: () => Promise<VoiceGpuCard | null>;
  /** Folder of the OpenWhispr cache; the one of this computer by default. */
  readonly openWhisprCache?: string;
}

/**
 * @description The models of the voice plugin
 * @summary Registered as `harness-voice-models`. A model goes to `externals/models/<engine>/<id>/`,
 * and the engine it needs is installed before it.
 * @class VoiceModelsService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-models")
export class VoiceModelsService extends Service {
  private installer?: VoiceInstaller;
  private settings?: VoiceSettingsService;
  private options: VoiceModelsOptions = {};
  /** Models whose engine is being installed first. */
  private readonly chains = new Map<string, AbortController>();
  private readonly used = new Map<string, number>();
  /**
   * Old models still to remove once the model of the key is ready; `waiting` once one of them was
   * in use. `old` is read again at each step: a model asked for again leaves it.
   */
  private readonly intents = new Map<string, Intent>();
  /** Models whose engine failed to install, until the next try. */
  private readonly failed = new Map<string, VoiceInstallState>();

  constructor() {
    super();
  }

  /**
   * @description Registers the plans of the models and the engines and their health rows
   * @param {VoiceInstaller | undefined} installer - the installer of the host.
   * @param {VoiceSettingsService} settings - the settings service.
   * @param {VoiceHealthService} [health] - the health list that gets the rows.
   * @param {VoiceModelsOptions} [options] - empty for the real machine.
   * @return {function(): void} disposer.
   */
  attach(
    installer: VoiceInstaller | undefined,
    settings: VoiceSettingsService,
    health?: VoiceHealthService,
    options: VoiceModelsOptions = {}
  ): () => void {
    this.installer = installer;
    this.settings = settings;
    this.options = options;
    this.failed.clear();
    const { platform = process.platform, arch = process.arch } = options;
    const env = captureEnvironment();
    const disposers: (() => void)[] = [];
    if (installer) {
      for (const engine of Object.keys(VOICE_ENGINE_PACKAGES) as VoiceLocalEngine[]) {
        const plan = enginePlan(engine, platform, arch, env);
        if (plan) disposers.push(installer.register(plan));
      }
      for (const model of VOICE_MODELS) disposers.push(installer.register(modelPlan(model)));
    }
    if (health) disposers.push(...this.healthRows(health));
    return () => {
      for (const chain of this.chains.values()) chain.abort();
      this.chains.clear();
      for (const id of [...this.intents.keys()]) this.drop(id);
      for (const dispose of disposers) dispose();
      this.installer = undefined;
    };
  }

  /** Whether the engine is on disk. */
  async engineReady(engine: VoiceLocalEngine): Promise<boolean> {
    return (await this.planState(enginePlanId(engine))).state === "ready";
  }

  /** Whether the model is on disk. */
  async modelReady(id: string): Promise<boolean> {
    return (await this.planState(modelPlanId(id))).state === "ready";
  }

  /** Folder of the wrapper package of an installed engine. */
  wrapperPath(engine: VoiceLocalEngine): string {
    return this.required().path(engineFolder(engine), "node_modules", VOICE_ENGINE_PACKAGES[engine].wrapper.name);
  }

  /** Paths of the files of a model. */
  filePaths(id: string): string[] {
    const model = this.model(id);
    return model.files.map((file) => join(this.required().path(model.folder), file.name));
  }

  /** Marks a model as in use; the answer gives it back. */
  use(id: string): () => void {
    this.used.set(id, (this.used.get(id) ?? 0) + 1);
    return () => {
      const left = (this.used.get(id) ?? 1) - 1;
      if (left) this.used.set(id, left);
      else this.used.delete(id);
    };
  }

  /**
   * @description The models, their state and the one recommended for this machine
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceModelView[]>} the seven models; `removing` marks an old one whose removal
   * waits for a model in use.
   */
  async list(...args: MaybeContextualArg<any>): Promise<VoiceModelView[]> {
    const { log, ctxArgs } = (await this.logCtx(args, "list", true)).for(this.list);
    const settings = await this.settings?.get(...ctxArgs);
    const language = settings?.language;
    const recommended = recommendModel({
      totalRamBytes: this.options.totalRamBytes ?? totalmem(),
      cpuCores: this.options.cpuCores ?? availableParallelism(),
      card: await this.options.card?.(),
      locale:
        language && language !== "auto"
          ? language
          : (this.options.locale ?? Intl.DateTimeFormat().resolvedOptions().locale),
    });
    const waitedFor = () => [...this.intents.values()].flatMap((intent) => (intent.waiting ? intent.old : []));
    // Read before and after the states, so a removal that begins or ends meanwhile is read again.
    const before = waitedFor();
    const items = await Promise.all(
      VOICE_MODELS.map(async (model): Promise<VoiceModelView> => {
        const state = await this.state(model.id);
        const importable =
          state.state === "absent" && Boolean(await findOpenWhisprModel(model, this.openWhispr()));
        return {
          id: model.id,
          engine: model.engine,
          bytes: model.bytes,
          params: model.params,
          ...(model.languages && { languages: model.languages }),
          license: model.license,
          state,
          recommended: model.id === recommended,
          active: model.engine === "whisper" && settings?.whisperModel === model.id,
          ...(importable && { importable }),
        };
      })
    );
    log.debug("Listed the voice models", { recommended });
    const removing = new Set([...before, ...waitedFor()]);
    return items.map((item) => (removing.has(item.id) ? { ...item, removing: true } : item));
  }

  /**
   * @description The state of one model
   * @summary While its engine is installed, the state of the engine. A model that is ready and still
   * has old ones to remove is `verifying`, so the screen reads again only once they are gone, unless
   * one of them is in use.
   */
  async state(id: string): Promise<VoiceInstallState> {
    const model = this.model(id);
    if (this.chains.has(id)) {
      const engine = await this.planState(enginePlanId(model.engine));
      return { ...engine, id, ...(engine.state === "ready" && { state: "downloading" as const, progress: 0 }) };
    }
    const own = await this.planState(modelPlanId(id));
    const failure = this.failed.get(id);
    if (failure && own.state === "absent" && !(await this.engineReady(model.engine))) return { ...failure, id };
    const intent = this.intents.get(id);
    if (own.state === "ready" && intent && !intent.waiting) return { id, state: "verifying", progress: 1 };
    return { ...own, id };
  }

  /**
   * @description Installs a model, its engine first, and selects it as the active model at the click
   * @param {string} id - model id.
   * @param {unknown} [replace] - ids of Whisper models to remove once this one is ready. Each call
   * takes the place of what an earlier call of the same model asked. The model asked for also leaves
   * the lists of the other models: the last request wins.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} the state of what is running now.
   * @throws {VoiceError} (404) unknown model; (400) `replace` is not a list of other Whisper models.
   * @example await models.install("turbo", ["small"]);
   */
  async install(id: string, replace?: unknown, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log, ctxArgs } = (await this.logCtx(args, "install", true)).for(this.install);
    const model = this.model(id);
    const old = this.replaced(model, replace);
    this.required();
    // Clicking download makes the model the active one at once; it is used as soon as it is ready.
    if (this.settings) {
      if (model.engine === "whisper") await this.settings.update({ whisperModel: id as never, backend: "whisper" }, ...ctxArgs);
      else await this.settings.update({ backend: model.engine }, ...ctxArgs);
    }
    this.drop(id);
    for (const [other, pending] of this.intents) {
      pending.old = pending.old.filter((previous) => previous !== id);
      if (!pending.old.length) this.drop(other);
    }
    const intent: Intent = { abort: new AbortController(), old };
    if (old.length) this.intents.set(id, intent);
    const state = await this.begin(model, log);
    if (old.length && this.intents.get(id) === intent) {
      if (state.state === "failed") this.drop(id);
      else
        void this.replaceWhenReady(id, intent, log, args)
          .catch((error: unknown) => {
            log.warn("The old voice models were not removed", {
              error: error instanceof Error ? error.message : String(error),
            });
          })
          .finally(() => {
            if (this.intents.get(id) === intent) this.intents.delete(id);
          });
    }
    return state;
  }

  /** Starts the model, or its engine when that is not on disk yet. */
  private async begin(model: VoiceModel, log: { info(message: string, meta?: object): void; warn(message: string, meta?: object): void }): Promise<VoiceInstallState> {
    const { id } = model;
    const installer = this.required();
    if (this.chains.has(id)) return this.state(id);
    this.failed.delete(id);
    if (await this.engineReady(model.engine)) {
      log.info("Installing a voice model", { model: id });
      return { ...installer.start(modelPlanId(id)), id };
    }
    if (!VOICE_ENGINE_PACKAGES[model.engine].platforms[this.machine()]) {
      return { id, state: "failed", code: "unsupported" };
    }
    const chain = new AbortController();
    this.chains.set(id, chain);
    const started = installer.start(enginePlanId(model.engine));
    log.info("Installing a voice engine before its model", { model: id, engine: model.engine });
    void this.follow(model, chain)
      .catch((error: unknown) => {
        log.warn("The model install failed to follow its engine", {
          error: error instanceof Error ? error.message : String(error),
        });
      })
      .finally(() => {
        if (this.chains.get(id) === chain) this.chains.delete(id);
      });
    return { ...started, id };
  }

  /**
   * @description Links the copy OpenWhispr already downloaded, checking size and SHA-256, and selects it
   * as the active model
   * @param {string} id - model id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} `ready` once linked.
   * @throws {VoiceError} (404) unknown model; (409) installed or installing; (422) no matching file or wrong hash.
   */
  async import(id: string, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log, ctxArgs } = (await this.logCtx(args, "import", true)).for(this.import);
    const model = this.model(id);
    const installer = this.required();
    const current = await this.state(id);
    if (RUNNING.includes(current.state) || current.state === "ready") {
      throw new VoiceError("The model is already installed or installing", "VoiceModelBusyError", 409);
    }
    const destination = installer.path(model.folder);
    await importOpenWhisprModel(model, destination, this.openWhispr());
    if (this.settings) {
      if (model.engine === "whisper") await this.settings.update({ whisperModel: id as never, backend: "whisper" }, ...ctxArgs);
      else await this.settings.update({ backend: model.engine }, ...ctxArgs);
    }
    log.info("Imported a voice model from OpenWhispr", { model: id });
    return this.state(id);
  }

  /**
   * @description Stops the install of a model
   * @param {string} id - model id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} what is left.
   * @throws {VoiceError} (404) unknown model.
   */
  async cancel(id: string, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    const model = this.model(id);
    const installer = this.required();
    this.failed.delete(id);
    this.drop(id);
    const chain = this.chains.get(id);
    if (chain) {
      chain.abort();
      this.chains.delete(id);
      // The engine install goes on while another model waits for it.
      const awaited = [...this.chains.keys()].some((other) => this.model(other).engine === model.engine);
      if (!awaited) await installer.cancel(enginePlanId(model.engine));
    }
    await installer.cancel(modelPlanId(id));
    log.info("Cancelled a voice model install", { model: id });
    return this.state(id);
  }

  /**
   * @description Removes a model from the disk
   * @param {string} id - model id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} `absent`.
   * @throws {VoiceError} (404) unknown model; (409) it is being used or installed.
   */
  async remove(id: string, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log, ctxArgs } = (await this.logCtx(args, "remove", true)).for(this.remove);
    const model = this.model(id);
    const installing = RUNNING.includes((await this.state(id)).state);
    // Asked after the last await, so no use begins between the question and the removal.
    if (installing || this.used.has(id)) {
      throw new VoiceError("The model is being used or installed", "VoiceModelBusyError", 409);
    }
    this.failed.delete(id);
    await rm(this.required().path(model.folder), { recursive: true, force: true });
    const settings = await this.settings?.get(...ctxArgs);
    if (settings?.whisperModel === id) await this.settings?.update({ whisperModel: "" }, ...ctxArgs);
    log.info("Removed a voice model", { model: id });
    return this.state(id);
  }

  private drop(id: string): void {
    this.intents.get(id)?.abort.abort();
    this.intents.delete(id);
  }

  /** The list of `replace`, checked: nothing starts with a wrong one. */
  private replaced(model: VoiceModel, replace: unknown): string[] {
    if (replace === undefined) return [];
    const whisper = (id: unknown) => VOICE_MODELS.some((entry) => entry.id === id && entry.engine === "whisper");
    if (
      !Array.isArray(replace) ||
      !replace.every((id) => whisper(id) && id !== model.id) ||
      (replace.length && model.engine !== "whisper")
    ) {
      throw new VoiceError("`replace` must list other Whisper models", "VoiceReplaceError", 400);
    }
    return [...(replace as string[])];
  }

  private pause(): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, this.options.pollMs ?? 500));
  }

  /**
   * Waits for the install of the new model to end; only when it is ready does the new one take the
   * place of the active one and the old ones leave.
   */
  private async replaceWhenReady(
    id: string,
    intent: Intent,
    log: { info(message: string, meta?: object): void; warn(message: string, meta?: object): void },
    args: MaybeContextualArg<any>
  ): Promise<void> {
    const { signal } = intent.abort;
    const installer = this.required();
    while (!signal.aborted && (this.chains.has(id) || RUNNING.includes((await installer.state(modelPlanId(id))).state))) {
      await this.pause();
    }
    // Asked again for each one and after each wait: the user may choose, or ask again, meanwhile.
    while (!signal.aborted && intent.old.length && (await this.modelReady(id))) {
      const previous = intent.old[0];
      const wanted = () => !signal.aborted && intent.old.includes(previous);
      const settings = await this.settings?.get(...(args as []));
      if (!wanted()) continue;
      if (settings?.whisperModel === previous) await this.settings?.update({ whisperModel: id }, ...(args as []));
      if (!wanted()) continue;
      try {
        await this.remove(previous, ...(args as []));
      } catch (error: unknown) {
        const busy =
          error instanceof VoiceError && error.code === 409 && !RUNNING.includes((await this.state(previous)).state);
        if (busy) {
          intent.waiting = true;
          await this.pause();
          continue;
        }
        log.warn("An old voice model was not removed", {
          model: previous,
          error: error instanceof Error ? error.message : String(error),
        });
      }
      intent.old = intent.old.filter((other) => other !== previous);
    }
  }

  private openWhispr(): string {
    return this.options.openWhisprCache ?? openWhisprCacheFolder();
  }

  private machine(): string {
    return `${this.options.platform ?? process.platform}-${this.options.arch ?? process.arch}`;
  }

  /** Starts the model once its engine is installed. */
  private async follow(model: VoiceModel, chain: AbortController): Promise<void> {
    const installer = this.required();
    let state = await installer.state(enginePlanId(model.engine));
    while (!chain.signal.aborted && RUNNING.includes(state.state)) {
      await this.pause();
      state = await installer.state(enginePlanId(model.engine));
    }
    if (chain.signal.aborted) return;
    if (state.state === "ready") installer.start(modelPlanId(model.id));
    else if (state.state === "failed") this.failed.set(model.id, state);
  }

  private async planState(plan: string): Promise<VoiceInstallState> {
    // Without an installer, or on a machine with no build, nothing is installed.
    return this.installer?.state(plan).catch(() => ({ id: plan, state: "absent" as const })) ?? { id: plan, state: "absent" };
  }

  private healthRows(health: VoiceHealthService): (() => void)[] {
    const engines = (["whisper", "parakeet"] as const).map((engine) =>
      health.addRow({
        id: `${engine}-engine`,
        level: "warn",
        plan: enginePlanId(engine),
        check: async () =>
          (await this.engineReady(engine))
            ? { ok: true, detail: "voice.health.engine.present" }
            : { ok: false, detail: "voice.health.engine.missing", fix: { kind: "install" } },
      })
    );
    const active = async (): Promise<string> => {
      const settings = await this.settings?.get();
      return settings?.backend === "parakeet" ? PARAKEET_MODEL_ID : (settings?.whisperModel ?? "");
    };
    let plan: string | undefined;
    const model = health.addRow({
      id: "model",
      level: "warn",
      // for-os, the browser and the endpoint need no model.
      shown: async () => ["whisper", "parakeet"].includes((await this.settings?.get())?.backend ?? ""),
      get plan() {
        return plan;
      },
      check: async () => {
        const id = await active();
        plan = id ? modelPlanId(id) : undefined;
        if (id && (await this.modelReady(id))) return { ok: true, detail: "voice.health.model.present" };
        return { ok: false, detail: "voice.health.model.missing", ...(id && { fix: { kind: "install" as const } }) };
      },
    });
    return [...engines, model];
  }

  private model(id: string): VoiceModel {
    const model = VOICE_MODELS.find((entry) => entry.id === id);
    if (!model) throw new VoiceError("Unknown voice model", "VoiceModelNotFoundError", 404);
    return model;
  }

  private required(): VoiceInstaller {
    if (!this.installer) {
      throw new VoiceError("This server installs nothing", "VoiceNoInstallerError", 409);
    }
    return this.installer;
  }
}
