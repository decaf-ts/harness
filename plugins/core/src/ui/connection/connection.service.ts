/**
 * @module harness-core/ui/connection/connection.service
 * @description The one place of the page that chooses what carries the updates.
 */
import { Injectable, InjectionToken, inject } from "@angular/core";
import { connectionKey, connectionType, type ConnectionType } from "@decaf-ts/harness/shared";
import { Logging } from "@decaf-ts/logging";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN, HarnessPreferencesService } from "@harness/ui";
import type { HarnessPluginConnection } from "../plugin/plugin";
import type { ConnectionAdapter } from "./ConnectionAdapter";

/** How a screen asks to be told when something changes; it knows no address and no type. */
export interface HarnessUpdates {
  /**
   * @param {string} name - what is listened to.
   * @param {string} id - the item.
   * @param {function(): void} changed - called once when the item is watched, then on each change;
   * the screen reads the item by its own route.
   * @returns {function(): void} stops.
   */
  observe(name: string, id: string, changed: () => void): () => void;
}

/** Provided in the injector of each plugin, with the connection of that plugin. */
export const HARNESS_UPDATES = new InjectionToken<HarnessUpdates>("HARNESS_UPDATES");

/**
 * @description One connection for each type, shared by the plugins of the page, and one for each plugin with its own
 * @summary The type is the one the plugin gives, else the stored setting as it was when the page
 * loaded, else SSE. The connection code is loaded on the first item.
 * @class DcfHarnessConnectionService
 */
@Injectable({ providedIn: "root" })
export class DcfHarnessConnectionService {
  private readonly baseUrl = inject(HARNESS_UI_API_BASE);
  private readonly token = inject(HARNESS_UI_API_TOKEN, { optional: true });
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly stored = this.preferences.loaded.then(() => this.preferences.general().connection);
  /** By {@link connectionKey}. */
  private readonly adapters = new Map<string, ConnectionAdapter>();
  /** Asks and leaves run in the order they were made, so a new item starts before an old one ends. */
  private queue: Promise<unknown> = Promise.resolve();

  /**
   * @param {HarnessPluginConnection} connection - what the plugin asks for.
   * @param {string} plugin - its id, which names a connection of its own.
   * @returns {HarnessUpdates} the entry of one plugin.
   */
  for(connection: HarnessPluginConnection, plugin: string): HarnessUpdates {
    return {
      observe: (name, id, changed) => {
        let stop: (() => void) | undefined;
        let left = false;
        this.run(async () => {
          if (left) return;
          const type = connectionType(connection.type, await this.stored);
          const adapter = await this.adapter(type, connectionKey(type, plugin, connection.own));
          if (!left) stop = adapter.item(name, id, changed);
        });
        return () => {
          left = true;
          this.run(async () => stop?.());
        };
      },
    };
  }

  private async adapter(type: ConnectionType, key: string): Promise<ConnectionAdapter> {
    let adapter = this.adapters.get(key);
    if (!adapter) {
      const { ConnectionAdapter } = await import("./ConnectionAdapter");
      adapter = new ConnectionAdapter(type, {
        baseUrl: this.baseUrl,
        ...(this.token ? { token: this.token } : {}),
      });
      this.adapters.set(key, adapter);
    }
    return adapter;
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
