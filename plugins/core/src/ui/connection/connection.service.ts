/**
 * @module harness-core/ui/connection/connection.service
 * @description The one place of the page that chooses what carries the updates.
 */
import { DOCUMENT } from "@angular/common";
import { Injectable, InjectionToken, inject } from "@angular/core";
import {
  CONNECTION_TYPES,
  HARNESS_CONNECTION_TYPE,
  UPDATES_LIMITS,
  connectionKey,
  connectionType,
  type ConnectionType,
  type HarnessReads,
  type UpdateOptions,
} from "@decaf-ts/harness/shared";
import { Logging } from "@decaf-ts/logging";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../api/harness-api.service";
import { HarnessPreferencesService } from "../preferences/harness-preferences.service";
import { HARNESS_AUTH_RECHECK } from "../services/auth.service";
import type { HarnessPluginConnection } from "../plugin/plugin";
import type { ConnectionAdapter } from "./ConnectionAdapter";
import { ReadCache } from "./ReadCache";

/** How a screen asks to be told when something changes, and reads held values; it knows no address and no type. */
export interface HarnessUpdates extends HarnessReads {
  /**
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(unknown=): void} changed - called once when the item is watched, then on each
   * change. With no argument or `undefined`, the screen reads the present state by its own route;
   * with a piece, the update carries that value.
   * @param {UpdateOptions} [options] - `hidden: true` keeps the item alone on the SSE connection
   * while the page is hidden, since it holds one of the six; `lost` is called when the connection
   * of the item falls or when no first `changed()` came in `UPDATES_LIMITS.helloMs`.
   * @returns {function(): void} stops.
   */
  observe(name: string, id: string, changed: (data?: unknown) => void, options?: UpdateOptions): () => void;
}

/**
 * Provided in the injector of each plugin, with the connection of that plugin; in the root it
 * shares the connection of the stored type, as a part of the application that is not a plugin.
 */
export const HARNESS_UPDATES = new InjectionToken<HarnessUpdates>("HARNESS_UPDATES", {
  providedIn: "root",
  factory: () => inject(DcfHarnessConnectionService).for({}, "app"),
});

/**
 * @description The one in-memory read cache of the page
 * @summary Shared by every {@link HarnessUpdates} entry and by the clients of the application.
 * It needs only the bearer token, so a reader that the connection depends on can inject it
 * without waiting for the connection.
 * @const HARNESS_READS
 */
export const HARNESS_READS = new InjectionToken<HarnessReads>("HARNESS_READS", {
  providedIn: "root",
  factory: () => new ReadCache({ token: inject(HARNESS_UI_API_TOKEN, { optional: true }) ?? undefined }),
});

/**
 * @description One connection for each type, shared by the plugins of the page, and one for each plugin with its own
 * @summary The type is the one the plugin gives, else the stored setting as it was when the page
 * loaded, else SSE. The connection code is loaded on the first item. A hidden SSE page lets go
 * of its stream after {@link UPDATES_LIMITS.hiddenMs} and takes it back as soon as it is seen.
 * @class DcfHarnessConnectionService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessConnectionService {
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly authRecheck = inject(HARNESS_AUTH_RECHECK, { optional: true });
  private readonly document = inject(DOCUMENT);
  private readonly reads = inject(HARNESS_READS);
  private readonly stored = this.preferences.loaded.then(() => this.preferences.general().connection);
  /** A connection type the serving page forced once at load (the temporary address). */
  private readonly forced = (() => {
    const value = (globalThis as Record<string, unknown>)[HARNESS_CONNECTION_TYPE];
    return CONNECTION_TYPES.find((type) => type === value);
  })();
  /** By {@link connectionKey}. */
  private readonly adapters = new Map<string, ConnectionAdapter>();
  /** Asks and leaves run in the order they were made, so a new item starts before an old one ends. */
  private queue: Promise<unknown> = Promise.resolve();
  /** The wait before a hidden page lets go of its streams. */
  private hiddenTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this.document.addEventListener("visibilitychange", () => this.visibility(this.document.hidden));
  }

  /**
   * @param {HarnessPluginConnection} connection - what the plugin asks for.
   * @param {string} plugin - its id, which names a connection of its own.
   * @returns {HarnessUpdates} the entry of one plugin.
   */
  for(connection: HarnessPluginConnection, plugin: string): HarnessUpdates {
    return {
      observe: (name, id, changed, options) => {
        let stop: (() => void) | undefined;
        let left = false;
        this.run(async () => {
          if (left) return;
          const type = connectionType(connection.type, await this.stored, this.forced);
          const adapter = await this.adapter(type, connectionKey(type, plugin, connection.own));
          if (!left) stop = adapter.item(name, id, changed, options);
        });
        return () => {
          left = true;
          this.run(async () => stop?.());
        };
      },
      read: (name, key, load) => this.reads.read(name, key, load),
      drop: (name) => this.reads.drop(name),
    };
  }

  private async adapter(type: ConnectionType, key: string): Promise<ConnectionAdapter> {
    let adapter = this.adapters.get(key);
    if (!adapter) {
      const { ConnectionAdapter } = await import("./ConnectionAdapter");
      adapter = new ConnectionAdapter(type, {
        baseUrl: this.baseUrl,
        ...(this.token ? { token: this.token } : {}),
        ...(this.authRecheck ? { onDropped: this.authRecheck } : {}),
      });
      this.adapters.set(key, adapter);
      // During the wait the adapter stays observed: a page seen before the wait ends never rests it.
      if (this.document.hidden && this.hiddenTimer === undefined) adapter.rest(true);
    }
    return adapter;
  }

  /** A hidden page lets its streams rest after the wait; a visible one takes them back at once. */
  private visibility(hidden: boolean): void {
    if (hidden) {
      this.hiddenTimer = setTimeout(() => {
        this.hiddenTimer = undefined;
        this.restAll(true);
      }, UPDATES_LIMITS.hiddenMs);
      return;
    }
    if (this.hiddenTimer !== undefined) {
      clearTimeout(this.hiddenTimer);
      this.hiddenTimer = undefined;
      return;
    }
    this.restAll(false);
  }

  private restAll(hidden: boolean): void {
    this.run(async () => {
      for (const adapter of this.adapters.values()) adapter.rest(hidden);
    });
  }

  private run(task: () => Promise<void>): void {
    // A connection that could not be made leaves the screen as it was read.
    this.queue = this.queue.then(task).catch((error: unknown) => {
      Logging.for("DcfHarnessConnectionService").error(
        `Updates not observed: ${error instanceof Error ? error.message : String(error)}`
      );
    });
  }
}
