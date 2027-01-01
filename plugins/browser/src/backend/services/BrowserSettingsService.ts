/**
 * @module harness-browser/backend/services/BrowserSettingsService
 * @description Persisted browser settings.
 */
import "reflect-metadata";
import { type MaybeContextualArg, ModelService, Service, service } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import { asBrowserError, BrowserValidationError } from "../../shared/errors.js";
import { BrowserSettings } from "../../shared/models/BrowserSettings.js";
import { withContext } from "../context.js";
import {
  DEFAULT_BROWSER_SETTINGS,
  type IBrowserSettings,
  mergeBrowserSettings,
  validateBrowserSettingsPatch,
} from "../../shared/settings.js";
import { resolveBrowserConfig } from "../config.js";
import { hostHasDisplay } from "../platform.js";

/** Storage of the settings row, replaceable in tests. */
export interface IBrowserSettingsStore {
  read(...args: MaybeContextualArg<any>): Promise<Partial<IBrowserSettings> | undefined>;
  write(settings: IBrowserSettings, ...args: MaybeContextualArg<any>): Promise<void>;
}

/** Listener of {@link BrowserSettingsService.onChange}. */
export type BrowserSettingsListener = (next: IBrowserSettings, previous: IBrowserSettings) => void;

/** Options of {@link BrowserSettingsService.configure}. */
export interface IBrowserSettingsServiceOptions {
  readonly dataDir?: string;
  readonly store?: IBrowserSettingsStore;
  readonly platform?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/** The settings are plain values: the id belongs to the row only. */
const { id: ROW_ID, ...DEFAULTS } = DEFAULT_BROWSER_SETTINGS;
const FIELDS = [...Object.keys(DEFAULTS), "chromePath", "outputDir"] as (keyof IBrowserSettings)[];

/** Settings row through the decaf model service. */
class ModelSettingsStore implements IBrowserSettingsStore {
  private rows: ModelService<BrowserSettings> | undefined;

  private repo(): ModelService<BrowserSettings> {
    this.rows ??= ModelService.forModel<BrowserSettings, ModelService<BrowserSettings>>(BrowserSettings);
    return this.rows;
  }

  async read(...args: MaybeContextualArg<any>): Promise<Partial<IBrowserSettings> | undefined> {
    try {
      return await this.repo().read(ROW_ID, ...args);
    } catch (error) {
      if (error instanceof NotFoundError) return undefined;
      throw error;
    }
  }

  async write(settings: IBrowserSettings, ...args: MaybeContextualArg<any>): Promise<void> {
    const row = new BrowserSettings({ ...settings, id: ROW_ID });
    if ((await this.read(...args)) === undefined) await this.repo().create(row, ...args);
    else await this.repo().update(row, ...args);
  }
}

/**
 * @description Reads and updates the browser settings.
 * @summary Registered as `harness-browser-settings`. The settings live in one row; what the row
 * does not hold comes from the defaults. The last value read stays in memory for the callers
 * that cannot wait, such as the approval rule of the tools.
 * @class BrowserSettingsService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-settings")
export class BrowserSettingsService extends Service {
  private store: IBrowserSettingsStore = new ModelSettingsStore();
  private dataDir = "";
  private platform: string = process.platform;
  private env: Readonly<Record<string, string | undefined>> = process.env;
  private current: IBrowserSettings = { ...DEFAULTS };
  private readonly listeners = new Set<BrowserSettingsListener>();
  private queue: Promise<unknown> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Set the collaborators and forget the state of a previous run.
   * @param {IBrowserSettingsServiceOptions} [options] - overrides; the defaults are the host's.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(options: IBrowserSettingsServiceOptions = {}, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.configure).log.debug("Configured the browser settings");
    this.store = options.store ?? new ModelSettingsStore();
    this.dataDir = options.dataDir ?? resolveBrowserConfig().dataDir;
    this.platform = options.platform ?? process.platform;
    this.env = options.env ?? process.env;
    this.current = { ...DEFAULTS };
    this.listeners.clear();
    this.queue = Promise.resolve();
  }

  /**
   * The last settings read or written, without waiting for the storage.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  snapshot(...args: MaybeContextualArg<any>): IBrowserSettings {
    this.logCtx(withContext(args), this.snapshot).log.silly("Read the settings snapshot");
    return this.current;
  }

  /**
   * Whether the host can show a browser window.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  display(...args: MaybeContextualArg<any>): boolean {
    this.logCtx(withContext(args), this.display).log.silly("Asked for a display");
    return hostHasDisplay(this.platform, this.env);
  }

  /**
   * @description Listen to saved changes.
   * @param {BrowserSettingsListener} listener - called with the new and the previous settings.
   * @returns {Function} disposer that removes the listener.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  onChange(listener: BrowserSettingsListener, ...args: MaybeContextualArg<any>): () => void {
    this.logCtx(withContext(args), this.onChange).log.silly("Listening to the settings");
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /**
   * @description Folder `outputDir` must stay inside.
   * @return {string} absolute folder of the browser plugin data.
   */
  outputDirRoot(): string {
    return this.dataDir || resolveBrowserConfig().dataDir;
  }

  /**
   * @description Read the settings.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IBrowserSettings>} the defaults merged with the persisted row.
   * @throws {BrowserError} when the row cannot be read.
   */
  async get(...args: MaybeContextualArg<any>): Promise<IBrowserSettings> {
    const { log } = (await this.logCtx(args, "get", true)).for(this.get);
    const settings = await this.serialize(() => this.load(...args));
    log.debug("Read browser settings");
    return settings;
  }

  /**
   * @description Validate a patch and persist the merged settings.
   * @param {unknown} patch - fields to change.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   * @returns {Promise<IBrowserSettings>} the settings after the update.
   * @throws {BrowserValidationError} when a field is invalid; nothing is persisted.
   * @throws {BrowserError} when the row cannot be written.
   */
  async update(patch: unknown, ...args: MaybeContextualArg<any>): Promise<IBrowserSettings> {
    const { log } = (await this.logCtx(args, "update", true)).for(this.update);
    const result = validateBrowserSettingsPatch(patch, { baseDir: this.dataDir || resolveBrowserConfig().dataDir });
    if (!result.ok) throw new BrowserValidationError(result.error, result.field);
    const { previous, next } = await this.serialize(async () => {
      const previous = await this.load(...args);
      const next = mergeBrowserSettings(previous, result.valid);
      try {
        await this.store.write(next, ...args);
      } catch (error) {
        throw asBrowserError(error, "Failed to save the browser settings");
      }
      this.current = next;
      return { previous, next };
    });
    log.info("Updated browser settings", { fields: Object.keys(result.valid) });
    for (const listener of [...this.listeners]) listener(next, previous);
    return next;
  }

  private async load(...args: MaybeContextualArg<any>): Promise<IBrowserSettings> {
    let row: Partial<IBrowserSettings> | undefined;
    try {
      row = await this.store.read(...args);
    } catch (error) {
      throw asBrowserError(error, "Failed to read the browser settings");
    }
    const stored = Object.fromEntries(
      FIELDS.flatMap((field) => {
        const value = row?.[field];
        return value === undefined || value === null ? [] : [[field, value]];
      })
    );
    this.current = mergeBrowserSettings(DEFAULTS, stored);
    return this.current;
  }

  /** Runs one storage operation at a time, so an update never loses a concurrent one. */
  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const run = this.queue.then(operation);
    this.queue = run.catch(() => undefined);
    return run;
  }
}
