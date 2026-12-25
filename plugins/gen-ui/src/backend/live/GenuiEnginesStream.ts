import { Service } from "@decaf-ts/core";
import { LiveStream, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { GenuiEngineJob } from "../../shared/engines";
import type { GenuiEngineService } from "../services/GenuiEngineService";

/**
 * @description The install job of the rendering engines (`genui.engines`)
 * @summary The same `engine` events as `GET /genui/engines/job`; the first item is the present
 * state, so a screen that opens late catches up from one frame.
 * @class GenuiEnginesStream
 * @category Plugins
 * @memberOf module:harness-genui
 */
export class GenuiEnginesStream extends LiveStream<void, GenuiEngineJob> {
  readonly name = "genui.engines";
  override readonly description = "Live progress of the rendering engines while they install.";

  params(): void {
    return undefined;
  }

  connect(_: void, link: LiveLink<GenuiEngineJob>): () => void {
    const engines = Service.get<GenuiEngineService>("harness-genui-engines");
    return engines.subscribe(
      (job) => link.send(job, { event: "engine" }),
      () => link.end()
    );
  }
}
