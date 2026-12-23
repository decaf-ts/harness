import type { CliChunk, CliRequest } from "../CliDriver";
import { notMade } from "../not-made";

/**
 * @description Answer one message with a process of its own
 * @param {CliRequest} request - the message.
 * @return {AsyncGenerator<CliChunk>} the parts of the answer.
 * @throws {ProvidersError} (501) always, for now.
 * @function claudeTurn
 * @category Providers
 */
// eslint-disable-next-line require-yield -- goes away with the implementation
export async function* claudeTurn(request: CliRequest): AsyncGenerator<CliChunk> {
  void request;
  throw notMade("The conversation with Claude Code");
}
