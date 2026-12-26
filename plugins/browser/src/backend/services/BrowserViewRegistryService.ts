/**
 * @module harness-browser/backend/services/BrowserViewRegistryService
 * @description Browser views shown by the panels.
 */
import "reflect-metadata";
import { type MaybeContextualArg, Service, service } from "@decaf-ts/core";
import { BrowserError } from "../../shared/errors.js";
import { withContext } from "../context.js";
import type { BrowserClientCommand, IBrowserOpenCommand } from "../../shared/protocol.js";
import type {
  IBrowserViewAttachOptions,
  IBrowserViewSink,
  IBrowserViewSnapshot,
  IBrowserViewSource,
} from "../../shared/view-source.js";
import { type IScreencastRegistryOptions, ScreencastRegistry } from "../screencast/registry.js";
import type { IBrowserLimitCandidate } from "./BrowserRuntimeService.js";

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
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  configure(options: IScreencastRegistryOptions, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.configure).log.debug("Configured the browser views");
    this.registry = new ScreencastRegistry(options);
  }

  /** @inheritdoc */
  attach(
    viewId: string,
    sink: IBrowserViewSink,
    options?: IBrowserViewAttachOptions,
    ...args: MaybeContextualArg<any>
  ): void {
    this.logCtx(withContext(args), this.attach).log.debug(`Attached a viewer to "${viewId}"`);
    this.active().attach(viewId, sink, options);
  }

  /**
   * Whether a viewer looks at the browser of a session.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  isViewing(sessionId: string, ...args: MaybeContextualArg<any>): boolean {
    this.logCtx(withContext(args), this.isViewing).log.silly(`Asked whether "${sessionId}" is viewed`);
    return this.registry?.isViewing(sessionId) ?? false;
  }

  /**
   * The owned pages, for the tab limit.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  limitCandidates(...args: MaybeContextualArg<any>): IBrowserLimitCandidate[] {
    this.logCtx(withContext(args), this.limitCandidates).log.silly("Listed the owned browser pages");
    return this.registry?.limitCandidates() ?? [];
  }

  /** @inheritdoc */
  detach(viewId: string, sink?: IBrowserViewSink, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.detach).log.debug(`Detached the viewer of "${viewId}"`);
    this.registry?.detach(viewId, sink);
  }

  /** @inheritdoc */
  setHarnessPort(viewId: string, harnessPort?: number, ...args: MaybeContextualArg<any>): void {
    this.logCtx(withContext(args), this.setHarnessPort).log.silly(`Kept the harness port of "${viewId}"`);
    this.registry?.setHarnessPort(viewId, harnessPort);
  }

  /** @inheritdoc */
  async open(viewId: string, command: IBrowserOpenCommand, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "open", true)).for(this.open);
    log.debug(`Opening view "${viewId}"`);
    await this.active().open(viewId, command);
  }

  /** @inheritdoc */
  async command(viewId: string, command: BrowserClientCommand, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "command", true)).for(this.command);
    // The command body is never logged: it carries what the user types, passwords included.
    log.silly(`Command "${command.t}" of view "${viewId}"`);
    await this.active().command(viewId, command);
  }

  /** @inheritdoc */
  async close(viewId: string, ...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "close", true)).for(this.close);
    log.debug(`Closing view "${viewId}"`);
    await this.registry?.close(viewId);
  }

  /** @inheritdoc */
  snapshot(...args: MaybeContextualArg<any>): readonly IBrowserViewSnapshot[] {
    this.logCtx(withContext(args), this.snapshot).log.silly("Listed the browser views");
    return this.registry?.snapshot() ?? [];
  }

  /**
   * @description Ends every view.
   * @param {...MaybeContextualArg<any>} args - trailing decaf contextual arguments.
   */
  async dispose(...args: MaybeContextualArg<any>): Promise<void> {
    const { log } = (await this.logCtx(args, "dispose", true)).for(this.dispose);
    const { registry } = this;
    this.registry = undefined;
    await registry?.dispose();
    log.debug("Ended the browser views");
  }

  private active(): ScreencastRegistry {
    if (this.registry === undefined) throw new BrowserError("The browser views are not available");
    return this.registry;
  }
}
