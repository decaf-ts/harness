/**
 * @module harness-voice/backend/services/VoiceHealthService
 * @description One list that says whether everything the voice plugin needs is in place
 */
import "reflect-metadata";
import { readFile } from "node:fs/promises";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { VoiceError } from "../../shared/errors.js";
import type { VoiceHealthRow, VoiceHealthView, VoiceInstallState } from "../../shared/health.js";
import { captureEnvironment, loadVoiceModule } from "../engines/for-os.js";
import {
  ffmpegManualCommand,
  ffmpegPlan,
  findExecutable,
  installedFfmpegDirectory,
  setFfmpegDirectory,
  VOICE_FFMPEG_PLAN,
} from "../install/ffmpeg.js";
import type { VoiceInstaller } from "../install/installer.js";

/** One row of the list: how it is checked and which install plan repairs it. */
export interface VoiceHealthProbe {
  readonly id: string;
  readonly level: VoiceHealthRow["level"];
  /** Id of a registered install plan. */
  readonly plan?: string;
  /** Whether the row applies to this machine; absent is always. */
  shown?(): Promise<boolean>;
  /** Reads only: downloads nothing, writes nothing, opens no microphone. */
  check(): Promise<Pick<VoiceHealthRow, "ok" | "detail" | "fix">>;
}

/** Seams of the machine; tests replace them. */
export interface VoiceHealthOptions {
  readonly platform?: string;
  readonly arch?: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly osRelease?: () => Promise<string>;
  /** Loads the recording package. */
  readonly load?: () => Promise<unknown>;
}

/**
 * @description The health list of the voice plugin
 * @summary Registered as `harness-voice-health`. A repair only starts the plan of a row:
 * nothing of a request takes part.
 * @class VoiceHealthService
 * @extends Service
 * @category Plugins
 */
@service("harness-voice-health")
export class VoiceHealthService extends Service {
  private installer?: VoiceInstaller;
  private platform: string = process.platform;
  private env: NodeJS.ProcessEnv = process.env;
  private readonly rows = new Map<string, VoiceHealthProbe>();

  constructor() {
    super();
  }

  /**
   * @description Registers the FFmpeg plan and the rows of this step
   * @param {VoiceInstaller} [installer] - the installer of the host; without it no row
   * repairs itself.
   * @param {VoiceHealthOptions} [options] - empty for the real machine.
   * @return {function(): void} disposer: removes the rows and the plan.
   */
  attach(installer?: VoiceInstaller, options: VoiceHealthOptions = {}): () => void {
    const { platform = process.platform, arch = process.arch, env = process.env } = options;
    const load = options.load ?? loadVoiceModule;
    const osRelease = options.osRelease ?? (() => readFile("/etc/os-release", "utf8").catch(() => ""));
    this.installer = installer;
    this.platform = platform;
    this.env = env;
    this.rows.clear();
    const plan = installer && ffmpegPlan(platform, arch, captureEnvironment(env));
    const unregister = plan && installer.register(plan);
    setFfmpegDirectory(installer?.path("ffmpeg", "bin"));
    this.addRow({
      id: "ffmpeg",
      level: "error",
      ...(plan && { plan: VOICE_FFMPEG_PLAN }),
      check: async () => {
        const found = await this.ffmpeg();
        if (found) return { ok: true, detail: found };
        return {
          ok: false,
          detail: "voice.health.ffmpeg.missing",
          fix: plan
            ? { kind: "install" }
            : { kind: "manual", command: ffmpegManualCommand(platform, await osRelease()) },
        };
      },
    });
    this.addRow({
      id: "for-os",
      level: "error",
      check: async () =>
        (await load())
          ? { ok: true, detail: "voice.health.forOs.present" }
          : {
              ok: false,
              detail: "voice.health.forOs.missing",
              fix: { kind: "manual", command: "npm install @decaf-ts/for-os" },
            },
    });
    return () => {
      unregister?.();
      setFfmpegDirectory(undefined);
      this.rows.clear();
      this.installer = undefined;
    };
  }

  /**
   * @description The FFmpeg of the machine, else the one installed in `externals`
   * @return {Promise<string | undefined>} its path, or `undefined`.
   */
  async ffmpeg(): Promise<string | undefined> {
    const machine = await findExecutable("ffmpeg", this.env["PATH"] ?? "", this.platform);
    const ours = installedFfmpegDirectory();
    return machine ?? (ours ? findExecutable("ffmpeg", ours, this.platform) : undefined);
  }

  /**
   * @description Adds one row; a later engine brings its own
   * @param {VoiceHealthProbe} row - the row.
   * @return {function(): void} disposer.
   */
  addRow(row: VoiceHealthProbe): () => void {
    this.rows.set(row.id, row);
    return () => {
      if (this.rows.get(row.id) === row) this.rows.delete(row.id);
    };
  }

  /**
   * @description Checks every row
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceHealthView>} the platform and the rows.
   */
  async list(...args: MaybeContextualArg<any>): Promise<VoiceHealthView> {
    const { log } = (await this.logCtx(args, "list", true)).for(this.list);
    const rows = [...this.rows.values()];
    const shown = await Promise.all(rows.map(async (row) => (await row.shown?.()) ?? true));
    const items = await Promise.all(
      rows.filter((_row, index) => shown[index]).map(async (row): Promise<VoiceHealthRow> => {
        const result = await row.check();
        const install = !result.ok && row.plan ? await this.installer?.state(row.plan) : undefined;
        return { id: row.id, level: row.level, ...result, ...(install && { install }) };
      })
    );
    log.debug("Checked the voice health", { missing: items.filter((row) => !row.ok).map((row) => row.id) });
    return { os: this.platform, items };
  }

  /**
   * @description Starts the automatic repair of a row
   * @param {string} id - row id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} the state of the install.
   * @throws {VoiceError} (404) unknown row; (409) the row is ok or has no automatic repair.
   */
  async fix(id: string, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log } = (await this.logCtx(args, "fix", true)).for(this.fix);
    const row = this.row(id);
    const { ok, fix } = await row.check();
    if (ok || !row.plan || !this.installer || fix?.kind === "manual") {
      throw new VoiceError(`The row "${row.id}" has nothing to repair by itself`, "VoiceNothingToFixError", 409);
    }
    const state = this.installer.start(row.plan);
    log.info("Repair started", { row: row.id, plan: row.plan, state: state.state });
    return state;
  }

  /**
   * @description Stops the repair of a row
   * @param {string} id - row id.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @return {Promise<VoiceInstallState>} what is left.
   * @throws {VoiceError} (404) unknown row.
   */
  async cancel(id: string, ...args: MaybeContextualArg<any>): Promise<VoiceInstallState> {
    const { log } = (await this.logCtx(args, "cancel", true)).for(this.cancel);
    const row = this.row(id);
    if (!row.plan || !this.installer) return { id: row.id, state: "absent" };
    const state = await this.installer.cancel(row.plan);
    log.info("Repair cancelled", { row: row.id, plan: row.plan, state: state.state });
    return state;
  }

  private row(id: string): VoiceHealthProbe {
    const row = this.rows.get(id);
    if (!row) throw new VoiceError("Unknown health row", "VoiceHealthRowNotFoundError", 404);
    return row;
  }
}
