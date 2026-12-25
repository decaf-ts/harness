import { LiveStream, type LiveLink, type LiveSource } from "@decaf-ts/harness-plugin-sdk/backend";
import type { HarnessNotice } from "../../../shared/notices";
import type { SseBridgeService } from "../events/sse";

/**
 * @description The short notices of the application (`notices`)
 * @summary The same source as `GET /notices/stream`.
 * @class NoticesStream
 * @category Server
 */
export class NoticesStream extends LiveStream<void, HarnessNotice> {
  readonly name = "notices";

  constructor(private readonly bridge: SseBridgeService) {
    super();
  }

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<HarnessNotice>, ...args: unknown[]): () => void {
    return this.follow(this.bridge.noticeStream(...(args as any[])) as unknown as LiveSource<HarnessNotice>, link);
  }
}
