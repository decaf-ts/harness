import "reflect-metadata";
import { watch as watchFs, statSync, type FSWatcher } from "node:fs";
import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { Service, service } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import { redactSecrets } from "@decaf-ts/harness-plugin-sdk";
import {
  isIgnoredPluginWatchPath,
  type PluginLoaderService,
} from "./PluginLoaderService";
import type {
  PluginWatcherError,
  PluginWatcherStatus,
} from "./types";

/**
 * @description Default per-plugin watcher debounce window in milliseconds
 * @const DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS
 * @category Plugins
 */
export const DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS = 150;

const MAX_WATCHER_ERRORS = 20;
const MAX_WATCHER_MESSAGE_CHARS = 500;

/**
 * @description Options accepted by {@link PluginWatcherService.start}
 * @summary Watches one or more plugin roots recursively and coalesces events
 * per owning plugin before calling `loader.reload(name)`. Supplying
 * `onFileChange` instead makes the watcher a reusable generic debounced root
 * watcher (for config/patch watching) that does not require a loader.
 * @interface PluginWatcherOptions
 * @category Plugins
 */
export interface PluginWatcherOptions {
  /** Absolute or relative roots to watch recursively. */
  roots: string[];
  /** Plugin loader used to resolve owners and reload changed plugins. */
  loader?: PluginLoaderService;
  /** Per-plugin debounce window in milliseconds; defaults to 150. */
  debounceMs?: number;
  /** Optional additional ignored-path predicate. */
  ignore?: (path: string, root: string) => boolean;
  /**
   * Optional custom change handler. When set, events are debounced per root
   * and forwarded to this callback instead of triggering plugin reloads.
   */
  onFileChange?: (change: {
    root: string;
    path: string;
    event: string;
  }) => void | Promise<void>;
}

function uniqueRoots(values: ReadonlyArray<string>): string[] {
  const seen = new Set<string>();
  const roots: string[] = [];
  for (const value of values) {
    if (typeof value !== "string" || !value.trim()) continue;
    const root = resolve(value);
    if (seen.has(root)) continue;
    seen.add(root);
    roots.push(root);
  }
  return roots;
}

function isPathWithin(root: string, target: string): boolean {
  const resolvedRoot = resolve(root).replace(/[\\/]+$/, "");
  const resolvedTarget = resolve(target);
  return (
    resolvedTarget === resolvedRoot ||
    resolvedTarget.startsWith(`${resolvedRoot}/`) ||
    resolvedTarget.startsWith(`${resolvedRoot}\\`)
  );
}

function nearestExistingDirectory(start: string): string | undefined {
  let current = resolve(start);
  for (let depth = 0; depth < 64; depth += 1) {
    try {
      if (statSync(current).isDirectory()) return current;
    } catch {
      // keep walking up
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
  return undefined;
}

/**
 * @description Opt-in filesystem watcher that hot-reloads harness plugins
 * @summary Watches configured plugin source/install roots, ignores dependency
 * and loader-internal paths (`node_modules`, `upstream`, `module-cache`,
 * `.backups`, staging directories), resolves the owning plugin from package
 * metadata, coalesces events per plugin with a 150ms default debounce, and
 * serializes `PluginLoaderService.reload(name)` calls per plugin. Errors are
 * recorded with bounded, redacted diagnostics and surfaced through
 * {@link PluginWatcherService.status} and logs. Inactive until `start()` is
 * called; bootstrap only starts it when `plugins.watch` is enabled.
 * @class PluginWatcherService
 * @extends Service
 * @category Plugins
 */
@service("harness-plugin-watcher")
export class PluginWatcherService extends Service {
  private active = false;
  private roots: string[] = [];
  private debounceMs = DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS;
  private loader?: PluginLoaderService;
  private options?: PluginWatcherOptions;
  private watchers: FSWatcher[] = [];
  private ancestorWatchers = new Map<string, FSWatcher>();
  private timers = new Map<string, ReturnType<typeof setTimeout>>();
  private customTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private queues = new Map<string, Promise<void>>();
  private queuedCounts = new Map<string, number>();
  private reloads = 0;
  private errors: PluginWatcherError[] = [];
  private lastReload?: {
    plugin: string;
    at: string;
    ok: boolean;
    message?: string;
  };
  private drainPromise: Promise<void> = Promise.resolve();

  constructor() {
    super();
  }

  /**
   * @description Starts watching the configured roots
   * @summary Replaces any prior watcher instance, resets diagnostics, resolves
   * each root (falling back to its nearest existing ancestor when the root does
   * not exist yet), and returns an idempotent disposer that calls {@link stop}.
   * @param {PluginWatcherOptions} options - roots, loader/handler, debounce, and ignore predicate.
   * @return {function(): void} disposer that stops every watcher and clears pending timers.
   * @method
   */
  start(options: PluginWatcherOptions): () => void {
    this.stop();
    if (!options.loader && !options.onFileChange) {
      throw new Error(
        "PluginWatcherService.start requires a plugin loader or an onFileChange handler"
      );
    }
    const configured = options.debounceMs;
    this.debounceMs =
      typeof configured === "number" &&
      Number.isFinite(configured) &&
      configured >= 0
        ? Math.floor(configured)
        : DEFAULT_PLUGIN_WATCH_DEBOUNCE_MS;
    this.roots = uniqueRoots(options.roots ?? []);
    this.loader = options.loader;
    this.options = options;
    this.errors = [];
    this.reloads = 0;
    this.lastReload = undefined;
    this.queuedCounts.clear();
    this.queues.clear();
    this.active = true;
    for (const root of this.roots) {
      this.attachRoot(root);
    }
    Logging.for("HarnessPluginWatcher").info(
      `Started plugin watcher on ${this.roots.length} root(s)`,
      { roots: [...this.roots], debounceMs: this.debounceMs }
    );
    const stop = (): void => this.stop();
    return stop;
  }

  /**
   * @description Stops all watchers and clears pending debounce timers
   * @summary Closes recursive watchers and ancestor fallback watchers, clears
   * pending timers, marks the service inactive, and captures any in-flight
   * reload chains so {@link whenIdle} can await their completion. Safe to call
   * repeatedly.
   * @return {void}
   * @method
   */
  stop(): void {
    this.active = false;
    for (const timer of this.timers.values()) clearTimeout(timer);
    this.timers.clear();
    for (const timer of this.customTimers.values()) clearTimeout(timer);
    this.customTimers.clear();
    for (const watcher of this.watchers) {
      try {
        watcher.close();
      } catch {
        // best effort close
      }
    }
    this.watchers = [];
    for (const watcher of this.ancestorWatchers.values()) {
      try {
        watcher.close();
      } catch {
        // best effort close
      }
    }
    this.ancestorWatchers.clear();
    const inFlight = [...this.queues.values()];
    this.queues.clear();
    this.queuedCounts.clear();
    const previousDrain = this.drainPromise;
    this.drainPromise = Promise.allSettled([previousDrain, ...inFlight]).then(
      () => undefined
    );
    this.roots = [];
    this.loader = undefined;
    this.options = undefined;
  }

  /**
   * @description Awaits any in-flight reload work captured when stopping
   * @return {Promise<void>} resolves once captured reload chains settle.
   * @method
   */
  async whenIdle(): Promise<void> {
    await this.drainPromise;
    await Promise.allSettled([...this.queues.values()]);
  }

  /**
   * @description Builds the current watcher status for inspection surfaces
   * @return {PluginWatcherStatus} active flag, watched roots, debounce, pending plugins, reload count, errors, and last outcome.
   * @method
   */
  status(): PluginWatcherStatus {
    const pending = new Set<string>();
    for (const key of this.timers.keys()) pending.add(key);
    for (const [key, count] of this.queuedCounts) {
      if (count > 0) pending.add(key);
    }
    return {
      enabled: this.active,
      active: this.active,
      roots: [...this.roots],
      debounceMs: this.debounceMs,
      pending: [...pending].sort(),
      reloads: this.reloads,
      errors: this.errors.map((entry) => ({ ...entry })),
      ...(this.lastReload ? { lastReload: { ...this.lastReload } } : {}),
    };
  }

  private attachRoot(root: string): void {
    if (!this.active) return;
    const onChange = (event: string, filename: string | Buffer | null): void => {
      this.handleEvent(root, event, filename);
    };
    try {
      const watcher = watchFs(root, { recursive: true }, onChange);
      this.registerWatcher(watcher, root);
    } catch (error: unknown) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT") {
        this.attachAncestor(root);
        return;
      }
      try {
        const watcher = watchFs(root, onChange);
        this.registerWatcher(watcher, root);
      } catch {
        if (code === "ENOENT") {
          this.attachAncestor(root);
          return;
        }
        this.recordError({
          root,
          message: `Failed to watch plugin root "${root}": ${this.describe(error)}`,
        });
      }
    }
  }

  private registerWatcher(watcher: FSWatcher, root: string): void {
    watcher.on("error", (error: unknown) => {
      this.recordError({
        root,
        message: `Plugin watcher error on "${root}": ${this.describe(error)}`,
      });
      try {
        watcher.close();
      } catch {
        // best effort close
      }
      this.watchers = this.watchers.filter((entry) => entry !== watcher);
      if (this.active) {
        const exists = (() => {
          try {
            return statSync(root).isDirectory();
          } catch {
            return false;
          }
        })();
        if (exists) this.attachRoot(root);
        else this.attachAncestor(root);
      }
    });
    this.watchers.push(watcher);
  }

  private attachAncestor(root: string): void {
    if (!this.active || this.ancestorWatchers.has(root)) return;
    const ancestor = nearestExistingDirectory(dirname(resolve(root)));
    if (!ancestor) return;
    try {
      const watcher = watchFs(ancestor, () => {
        try {
          if (!statSync(resolve(root)).isDirectory()) return;
        } catch {
          return;
        }
        const existing = this.ancestorWatchers.get(root);
        if (existing) {
          try {
            existing.close();
          } catch {
            // best effort close
          }
          this.ancestorWatchers.delete(root);
        }
        this.attachRoot(root);
      });
      watcher.on("error", () => {
        try {
          watcher.close();
        } catch {
          // best effort close
        }
        this.ancestorWatchers.delete(root);
      });
      this.ancestorWatchers.set(root, watcher);
    } catch (error: unknown) {
      this.recordError({
        root,
        message: `Failed to watch ancestor for plugin root "${root}": ${this.describe(error)}`,
      });
    }
  }

  private handleEvent(
    root: string,
    event: string,
    filename: string | Buffer | null
  ): void {
    if (!this.active) return;
    const name = filename == null ? undefined : filename.toString();
    const target = name ? join(root, name) : root;
    if (isIgnoredPluginWatchPath(target)) return;
    try {
      if (this.options?.ignore?.(target, root)) return;
    } catch {
      return;
    }
    if (this.options?.onFileChange) {
      this.scheduleCustomChange(root, target, event);
      return;
    }
    void this.schedulePluginChange(root, target);
  }

  private scheduleCustomChange(
    root: string,
    target: string,
    event: string
  ): void {
    const existing = this.customTimers.get(root);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.customTimers.delete(root);
      if (!this.active) return;
      try {
        const result = this.options?.onFileChange?.({
          root,
          path: target,
          event,
        });
        if (result && typeof (result as Promise<void>).catch === "function") {
          (result as Promise<void>).catch((error: unknown) => {
            this.recordError({
              root,
              path: target,
              message: this.describe(error),
            });
          });
        }
      } catch (error: unknown) {
        this.recordError({ root, path: target, message: this.describe(error) });
      }
    }, this.debounceMs);
    (timer as { unref?: () => void }).unref?.();
    this.customTimers.set(root, timer);
  }

  private async schedulePluginChange(
    root: string,
    target: string
  ): Promise<void> {
    const plugin = await this.resolveOwner(root, target);
    if (!plugin || !this.active) return;
    this.schedulePluginReload(plugin, root, target);
  }

  private async resolveOwner(
    root: string,
    target: string
  ): Promise<string | undefined> {
    const direct = this.loader?.pluginForPath(target);
    if (direct) return direct;
    const boundary = resolve(root);
    let current = dirname(resolve(target));
    for (let depth = 0; depth < 64; depth += 1) {
      try {
        const raw = JSON.parse(
          await readFile(join(current, "package.json"), "utf8")
        ) as Record<string, any>;
        const manifest = raw?.decaf?.plugin;
        if (manifest && typeof manifest === "object") {
          const name =
            typeof raw.name === "string" && raw.name.trim().length
              ? raw.name.trim()
              : undefined;
          if (name) return name;
        }
      } catch {
        // no readable package manifest at this level
      }
      if (current === boundary) break;
      const parent = dirname(current);
      if (parent === current || !isPathWithin(boundary, parent)) break;
      current = parent;
    }
    return undefined;
  }

  private schedulePluginReload(
    plugin: string,
    root: string,
    target: string
  ): void {
    if (!this.active) return;
    const existing = this.timers.get(plugin);
    if (existing) clearTimeout(existing);
    const timer = setTimeout(() => {
      this.timers.delete(plugin);
      this.enqueuePluginReload(plugin, root, target);
    }, this.debounceMs);
    (timer as { unref?: () => void }).unref?.();
    this.timers.set(plugin, timer);
  }

  private enqueuePluginReload(
    plugin: string,
    root: string,
    target: string
  ): void {
    const loader = this.loader;
    if (!loader) return;
    this.queuedCounts.set(plugin, (this.queuedCounts.get(plugin) ?? 0) + 1);
    const previous = this.queues.get(plugin) ?? Promise.resolve();
    const next = previous.then(async () => {
      try {
        if (!this.active) return;
        const status = await loader.reload(plugin);
        this.reloads += 1;
        const at = new Date().toISOString();
        if (status.error) {
          this.lastReload = {
            plugin,
            at,
            ok: false,
            message: status.error,
          };
          this.recordError({
            plugin,
            root,
            path: target,
            message: status.error,
          });
          Logging.for("HarnessPluginWatcher").error(
            `Watcher reload of plugin "${plugin}" failed; previous runtime kept active: ${status.error}`
          );
        } else {
          this.lastReload = { plugin, at, ok: true };
          Logging.for("HarnessPluginWatcher").info(
            `Watcher reloaded plugin "${plugin}"`,
            { plugin, version: status.version }
          );
        }
      } catch (error: unknown) {
        const message = this.describe(error);
        this.recordError({ plugin, root, path: target, message });
        try {
          await loader.recordWatcherError(plugin, error);
        } catch {
          // error already recorded on the watcher status
        }
      } finally {
        const remaining = (this.queuedCounts.get(plugin) ?? 1) - 1;
        if (remaining > 0) this.queuedCounts.set(plugin, remaining);
        else this.queuedCounts.delete(plugin);
      }
    });
    this.queues.set(
      plugin,
      next.catch(() => undefined)
    );
  }

  private recordError(input: {
    plugin?: string;
    root?: string;
    path?: string;
    message: string;
  }): void {
    const entry: PluginWatcherError = {
      ...(input.plugin ? { plugin: input.plugin } : {}),
      ...(input.root ? { root: input.root } : {}),
      ...(input.path ? { path: input.path } : {}),
      message: this.sanitizeMessage(input.message),
      at: new Date().toISOString(),
    };
    this.errors.push(entry);
    if (this.errors.length > MAX_WATCHER_ERRORS) {
      this.errors.splice(0, this.errors.length - MAX_WATCHER_ERRORS);
    }
    Logging.for("HarnessPluginWatcher").error(
      `Plugin watcher error${entry.plugin ? ` for "${entry.plugin}"` : ""}: ${entry.message}`
    );
  }

  private describe(error: unknown): string {
    try {
      if (error instanceof Error) {
        return error.message || error.name || "Unknown error";
      }
      return String(error ?? "Unknown error");
    } catch {
      return "Unknown error";
    }
  }

  private sanitizeMessage(value: string): string {
    let text = this.stripControl(String(value ?? ""));
    for (let pass = 0; pass < 8; pass += 1) {
      let redacted: string;
      try {
        redacted = redactSecrets(text);
      } catch {
        redacted = "";
      }
      if (redacted === text) break;
      text = this.stripControl(redacted);
    }
    text = text.replace(/\s+/g, " ").trim();
    if (text.length > MAX_WATCHER_MESSAGE_CHARS) {
      text = `${text.slice(0, MAX_WATCHER_MESSAGE_CHARS - 1)}\u2026`;
    }
    return text || "Unknown watcher error";
  }

  private stripControl(text: string): string {
    let cleaned = "";
    for (let index = 0; index < text.length; index += 1) {
      const code = text.charCodeAt(index);
      if (code === 0x1b) {
        const next = text[index + 1];
        if (next === "[") {
          let end = index + 2;
          while (end < text.length) {
            const terminator = text.charCodeAt(end);
            if (terminator >= 0x40 && terminator <= 0x7e) break;
            end += 1;
          }
          index = end;
          continue;
        }
        if (next === "]") {
          let end = index + 2;
          while (end < text.length) {
            if (text.charCodeAt(end) === 0x07) break;
            if (text.charCodeAt(end) === 0x1b && text[end + 1] === "\\") {
              end += 1;
              break;
            }
            end += 1;
          }
          index = end;
          continue;
        }
        index += 1;
        continue;
      }
      if (code === 0x09 || code === 0x0a || code === 0x0d) {
        cleaned += " ";
        continue;
      }
      if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) continue;
      cleaned += text[index];
    }
    return cleaned;
  }
}
