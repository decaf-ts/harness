/**
 * @module harness-browser/backend/updates/BrowserSources
 * @description The live view and the install job of the browser plugin as sources of updates.
 */
import { pacedSender } from "@decaf-ts/harness-plugin-sdk/backend";
import {
  BROWSER_INSTALL_UPDATES,
  BROWSER_VIEW_ID_MAX,
  BROWSER_VIEW_UPDATES,
} from "../../shared/constants.js";
import { BrowserError } from "../../shared/errors.js";
import type { BrowserViewEvent, IBrowserInstallEvent } from "../../shared/protocol.js";
import type { IBrowserViewSink, IBrowserViewSource } from "../../shared/view-source.js";
import { parseBrowserViewId } from "../../shared/view-source.js";
import type { BrowserInstallService } from "../services/BrowserInstallService.js";

/**
 * @description One browser view as a source of updates
 * @summary An item is the JSON `[viewId, sessionId]` of the view, written and read by
 * {@link browserViewId} and {@link parseBrowserViewId}; `check` refuses a view id over
 * {@link BROWSER_VIEW_ID_MAX} characters. `open` attaches a viewer whose sink is the paced sender
 * over `changed(data)` and detaches it at the end. A view has one viewer, the item of one page.
 * @class BrowserViewSource
 * @category Server
 */
export class BrowserViewSource {
  readonly name = BROWSER_VIEW_UPDATES;

  /**
   * @param {IBrowserViewSource} views - the live views of the server.
   */
  constructor(private readonly views: IBrowserViewSource) {}

  /**
   * @param {string} id - the item: `[viewId, sessionId]`.
   * @returns {Promise<void>} resolves for a view id within the limit.
   * @throws {BrowserError} 410 for text that is not a view item or a view id too long.
   */
  async check(id: string): Promise<void> {
    const parsed = parseBrowserViewId(id);
    if (!parsed || parsed.viewId.length > BROWSER_VIEW_ID_MAX) {
      throw new BrowserError("The browser view does not exist", "BrowserNotFoundError", 410);
    }
  }

  /**
   * @param {string} id - the item: `[viewId, sessionId]`.
   * @param {function(unknown=): Promise<void>} changed - publishes one event of the view as a piece.
   * @returns {Promise<function(): void>} detaches the viewer from the view.
   */
  async open(id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    const parsed = parseBrowserViewId(id);
    if (!parsed || parsed.viewId.length > BROWSER_VIEW_ID_MAX) {
      throw new BrowserError("The browser view does not exist", "BrowserNotFoundError", 410);
    }
    const sender = pacedSender<BrowserViewEvent>(changed);
    const sink: IBrowserViewSink = {
      send: (event) => sender.send(event),
      close: (event) => {
        sender.send(event);
      },
      onDrain: (listener) => sender.onDrain(listener),
    };
    this.views.attach(parsed.viewId, sink, {
      ...(parsed.sessionId ? { sessionId: parsed.sessionId } : {}),
    });
    return () => this.views.detach(parsed.viewId, sink);
  }
}

/**
 * @description The in-app browser install job as a source of updates
 * @summary An item is `all`: `check` accepts nothing else. `open` subscribes to the install
 * service and hands each job event to the pages as a piece; the first is the present state.
 * @class BrowserInstallSource
 * @category Server
 */
export class BrowserInstallSource {
  readonly name = BROWSER_INSTALL_UPDATES;

  /**
   * @param {BrowserInstallService} install - the install service of the server.
   */
  constructor(private readonly install: BrowserInstallService) {}

  /**
   * @param {string} id - the item; only `all`.
   * @returns {Promise<void>} resolves for `all`.
   * @throws {BrowserError} 404 for any other item.
   */
  async check(id: string): Promise<void> {
    if (id !== "all") {
      throw new BrowserError(`There is no browser install "${id}"`, "BrowserNotFoundError", 404);
    }
  }

  /**
   * @param {string} id - the item; `all`.
   * @param {function(unknown=): Promise<void>} changed - called with each install state as a piece.
   * @returns {Promise<function(): void>} ends the subscription.
   */
  async open(_id: string, changed: (data?: unknown) => Promise<void>): Promise<() => void> {
    return this.install.subscribe((event: IBrowserInstallEvent) => {
      void changed(event);
    });
  }
}
