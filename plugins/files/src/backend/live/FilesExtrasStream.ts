import { Service } from "@decaf-ts/core";
import { LiveStream, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { FilesExtraJob } from "../../shared/extras";
import { FilesExtrasService } from "../services/FilesExtrasService";

/**
 * @description The install job of the optional files extras (`files.extras`)
 * @summary The same `extra` events as `GET /files/extras/events`; the first item is the present
 * state, so a panel that opens late catches up from one frame.
 * @class FilesExtrasStream
 * @category Plugins
 * @memberOf module:harness-files
 */
export class FilesExtrasStream extends LiveStream<void, FilesExtraJob> {
  readonly name = "files.extras";
  override readonly description = "Live progress of the optional files panel extras while they install.";

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<FilesExtraJob>): () => void {
    const extras = Service.get<FilesExtrasService>("harness-files-extras");
    return extras.subscribe(
      (job) => {
        link.send(job, { event: "extra" });
      },
      () => link.end()
    );
  }
}
