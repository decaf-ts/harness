import { Service } from "@decaf-ts/core";
import { LiveStream, requiredText, type LiveLink } from "@decaf-ts/harness-plugin-sdk/backend";
import type { TerminalStreamEvent } from "../../shared/live";
import type { TerminalLiveService } from "../services/TerminalLiveService";

/**
 * @description The terminals of one page (`terminal`)
 * @summary The same events as `GET /terminal/live/:client`; keys and sizes stay on HTTP.
 * @class TerminalStream
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export class TerminalStream extends LiveStream<{ client: string }, TerminalStreamEvent> {
  readonly name = "terminal";
  override readonly description = "Live terminals of a page and their output lists.";

  params(raw: unknown): { client: string } {
    return { client: requiredText(raw, "client") };
  }

  connect({ client }: { client: string }, link: LiveLink<TerminalStreamEvent>): void {
    Service.get<TerminalLiveService>("harness-terminal-live").connect(client, link);
  }
}
