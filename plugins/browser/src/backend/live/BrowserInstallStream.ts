import { Service } from "@decaf-ts/core";
import { LiveStream, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { IBrowserInstallEvent } from "../../shared/protocol.js";

interface BrowserInstallLike {
  subscribe(
    listener: (event: IBrowserInstallEvent) => void,
    onEnd?: () => void,
    ...args: unknown[]
  ): () => void;
}

/**
 * @description The progress of the browser installation (`browser.install`)
 * @summary The same `install` events as `GET /browser/chrome/install`; the first item is the present
 * state, so a dialog that opens late catches up from one frame.
 * @class BrowserInstallStream
 * @category Plugins
 * @memberOf module:harness-browser
 */
export class BrowserInstallStream extends LiveStream<void, IBrowserInstallEvent> {
  readonly name = "browser.install";
  override readonly description = "Live progress while the harness downloads and installs a browser.";

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<IBrowserInstallEvent>, ...args: unknown[]): () => void {
    const install = Service.get("harness-browser-install") as unknown as BrowserInstallLike;
    return install.subscribe(
      (event) => {
        link.send(event, { event: event.t });
      },
      () => link.end(),
      ...args
    );
  }
}
