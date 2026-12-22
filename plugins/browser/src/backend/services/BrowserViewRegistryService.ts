/**
 * @module harness-browser/backend/services/BrowserViewRegistryService
 * @description Browser views shown by the panels.
 */
import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { BrowserError } from "../../shared/errors.js";
import type { BrowserClientCommand, IBrowserOpenCommand } from "../../shared/protocol.js";
import type {
  IBrowserViewAttachOptions,
  IBrowserViewSink,
  IBrowserViewSnapshot,
  IBrowserViewSource,
} from "../../shared/view-source.js";
import { type IScreencastRegistryOptions, ScreencastRegistry } from "../screencast/registry.js";

/**
 * @description The {@link IBrowserViewSource} of the HTTP transport, backed by Chromium.
 * @summary Registered as `harness-browser-views`. It carries no rule of its own: another carrier
 * replaces it by registering another source.
 * @class BrowserViewRegistryService
 * @extends Service
 * @category Plugins
 */
@service("harness-browser-views")
export class BrowserViewRegistryService extends Service implements IBrowserViewSource {
  private registry: ScreencastRegistry | undefined;

  constructor() {
    super();
  }

  /**
   * @description Start a registry with no views.
   * @param {IScreencastRegistryOptions} options - collaborators.
   */
  configure(options: IScreencastRegistryOptions): void {
    this.registry = new ScreencastRegistry(options);
  }

  /** @inheritdoc */
  attach(viewId: string, sink: IBrowserViewSink, options?: IBrowserViewAttachOptions): void {
    this.active().attach(viewId, sink, options);
  }

  /** @inheritdoc */
  detach(viewId: string, sink?: IBrowserViewSink): void {
    this.registry?.detach(viewId, sink);
  }

  /** @inheritdoc */
  open(viewId: string, command: IBrowserOpenCommand): Promise<void> {
    return this.active().open(viewId, command);
  }

  /** @inheritdoc */
  command(viewId: string, command: BrowserClientCommand): Promise<void> {
    return this.active().command(viewId, command);
  }

  /** @inheritdoc */
  async close(viewId: string): Promise<void> {
    await this.registry?.close(viewId);
  }

  /** @inheritdoc */
  snapshot(): readonly IBrowserViewSnapshot[] {
    return this.registry?.snapshot() ?? [];
  }

  /** Ends every view. */
  async dispose(): Promise<void> {
    const { registry } = this;
    this.registry = undefined;
    await registry?.dispose();
  }

  private active(): ScreencastRegistry {
    if (this.registry === undefined) throw new BrowserError("The browser views are not available");
    return this.registry;
  }
}
