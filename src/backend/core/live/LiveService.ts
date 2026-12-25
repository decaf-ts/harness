import "reflect-metadata";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import type { LiveStreamLike } from "../../../shared/live";
import { withHarnessContext } from "../context";

/**
 * @description The live streams the server offers, by name
 * @summary Registered as `harness-live`. A plugin adds its stream while it is on
 * (`ctx.registerLive`) and it leaves when the plugin is turned off; the open
 * connections hear it and end what they hold of it.
 * @class LiveService
 * @extends Service
 * @category Core
 */
@service("harness-live")
export class LiveService extends Service {
  /** Registrations of each name, oldest first; the last one is offered. */
  private readonly streams = new Map<string, LiveStreamLike[]>();
  private readonly removed = new Set<(stream: LiveStreamLike) => void>();

  constructor() {
    super();
  }

  /**
   * @description Offers a stream
   * @summary A name belongs to one class. The same class again takes the place of the older
   * instance, as when a second server starts in the process; when that one leaves, the older is
   * offered again.
   * @param {LiveStreamLike} stream - the stream.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} removes this registration, once.
   * @throws {HarnessError} 400 without a name, 409 when another class has the name.
   */
  register(stream: LiveStreamLike, ...args: MaybeContextualArg<any>): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.register);
    const { name } = stream;
    if (typeof name !== "string" || !name) {
      throw new HarnessError("A live stream needs a name", "LiveStreamError", 400);
    }
    const stack = this.streams.get(name) ?? [];
    const current = stack.at(-1);
    if (current && current.constructor !== stream.constructor) {
      throw new HarnessError(`The live stream "${name}" already exists`, "LiveStreamError", 409);
    }
    stack.push(stream);
    this.streams.set(name, stack);
    log.debug(`Live stream "${name}" registered`);
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      const list = this.streams.get(name);
      if (list) {
        const index = list.lastIndexOf(stream);
        if (index >= 0) list.splice(index, 1);
        if (!list.length) this.streams.delete(name);
      }
      for (const listener of [...this.removed]) listener(stream);
    };
  }

  /** The stream of a name, while it is offered. */
  find(name: string): LiveStreamLike | undefined {
    return this.streams.get(name)?.at(-1);
  }

  /** Calls the listener with each stream that leaves; returns its disposer. */
  onRemoved(listener: (stream: LiveStreamLike) => void): () => void {
    this.removed.add(listener);
    return () => void this.removed.delete(listener);
  }
}
