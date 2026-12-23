import type { LlmRequest } from "@decaf-ts/harness/llm";
import { tmpdir } from "node:os";
import { ProviderConflictError } from "../../../shared/errors";
import type { CliChunk } from "../CliDriver";
import type { CliService } from "../CliService";
import { notMade } from "../not-made";

/**
 * @description The conversations with the CLIs
 * @class CliConversations
 * @category Providers
 */
export class CliConversations {
  constructor(private readonly host: CliService) {}

  /**
   * @description Answer one message
   * @summary Only a request without a conversation is answered for now: it has no tools, so it
   * needs neither a workspace nor somebody to decide them.
   * @param {string} cli - id of the CLI.
   * @param {LlmRequest} request - the request as the chat makes it.
   * @param {...any} args - optional decaf context arguments.
   * @return {AsyncGenerator<CliChunk>} the parts of the answer.
   * @throws {ProviderConflictError} (409) when the CLI is off or not installed.
   * @throws {ProvidersError} (501) for a message of a conversation.
   */
  async *turn(cli: string, request: LlmRequest, ...args: any[]): AsyncGenerator<CliChunk> {
    const { driver, label } = this.host.known(cli);
    if (!(await this.host.row(cli, ...args)).on) {
      throw new ProviderConflictError(`${label} is turned off`);
    }
    if (request.sessionId) throw notMade("The conversation with a CLI");
    const last = request.messages?.filter(({ role }) => role === "user").at(-1);
    yield* driver.turn({
      config: await this.host.config(cli, undefined, ...args),
      cwd: tmpdir(),
      prompt: typeof last?.content === "string" ? last.content : "",
      ...(request.model ? { model: request.model } : {}),
      ...(request.signal ? { signal: request.signal } : {}),
    });
  }

  /**
   * @description End the open conversations of a CLI, or of all of them
   * @summary Called when the CLI or the plugin is turned off and when the server stops, before
   * `CliProcesses` ends whatever is left. No conversation stays open yet.
   * @param {string | undefined} cli - id of the CLI; all of them when absent.
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves when they ended.
   */
  async end(cli: string | undefined, reason: string): Promise<void> {
    void [cli, reason];
  }
}
