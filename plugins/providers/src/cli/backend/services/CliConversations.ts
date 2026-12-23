import { ModelService, Service } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { tmpdir } from "node:os";
import { ProviderConflictError } from "../../../shared/errors";
import { CliSession, cliSessionKey } from "../../shared/models/CliSession";
import type { CliChunk, CliRequest } from "../CliDriver";
import { createCliGate } from "../CliGate";
import type { CliService } from "../CliService";
import { answerMark, splitMessages } from "../messages";

/** One message being answered. */
interface Running {
  cli: string;
  abort: AbortController;
}

/** The fields of a session that a message changes. */
type Kept = Pick<CliSession, "profile" | "nativeId" | "answerHash">;

/**
 * @description The conversations with the CLIs
 * @summary One message, one process of the CLI. A conversation runs in the folder of its workspace,
 * on the profile it started with, resumes the session the CLI keeps for it and has its tools decided
 * by {@link createCliGate}. When another provider answered in between, or the conversation was
 * compacted, the CLI gets a new session with the earlier conversation as fenced text. A request
 * without a conversation has no workspace, no tool and no session.
 * @class CliConversations
 * @category Providers
 */
export class CliConversations {
  private readonly running = new Set<Running>();

  /** Reads a service of the harness by name; a test gives its own. */
  lookup: (name: string) => unknown = (name) => Service.get(name);

  constructor(private readonly host: CliService) {}

  /**
   * @description Answer one message
   * @param {string} cli - id of the CLI.
   * @param {LlmRequest} request - the request as the chat makes it.
   * @param {...any} args - optional decaf context arguments.
   * @return {AsyncGenerator<CliChunk>} the parts of the answer.
   * @throws {ProviderConflictError} (409) when the CLI is off or not installed, the conversation has
   * no workspace or its profile cannot be used. An error thrown after something of the answer was
   * shown, or after a tool was asked about, has `noFallback`: the message is not sent again.
   */
  async *turn(cli: string, request: LlmRequest, ...args: any[]): AsyncGenerator<CliChunk> {
    const { driver, label } = this.host.known(cli);
    const entry: Running = { cli, abort: new AbortController() };
    const { signal } = entry.abort;
    const stop = (): void => entry.abort.abort("it was stopped");
    this.running.add(entry);
    if (request.signal?.aborted) stop();
    else request.signal?.addEventListener("abort", stop, { once: true });
    let release: (() => void) | undefined;
    let shown = false;
    try {
      if (!(await this.host.row(cli, ...args)).on) {
        throw new ProviderConflictError(`${label} is turned off`);
      }
      const { sessionId } = request;
      const cwd = sessionId ? await this.workspace(label, sessionId, ...args) : tmpdir();
      const use = await this.host.profiles.use(cli, sessionId, ...args);
      release = use.release;
      const config = await this.host.config(cli, use.profile, ...args);
      if (signal.aborted) {
        throw new ProviderConflictError(`The answer of ${label} ended: ${String(signal.reason)}`);
      }
      const { prompt, history, system, lastAnswer, summary } = splitMessages(
        request.messages,
        request.system
      );
      const effort = request.reasoning?.effort;
      const message: CliRequest = {
        config,
        cwd,
        prompt,
        signal,
        ...(history ? { history } : {}),
        ...(request.model ? { model: request.model } : {}),
        ...(effort && effort !== "off" ? { effort } : {}),
      };
      if (!sessionId) {
        for await (const chunk of driver.turn({
          ...message,
          ...(system ? { instructions: system } : {}),
        })) {
          shown ||= chunk.type === "text" || chunk.type === "reasoning";
          yield chunk;
        }
        return;
      }

      const mark = answerMark(summary, lastAnswer);
      // Resumed only when the CLI gave the last answer the conversation has.
      const resume =
        use.session && (use.session.answerHash ?? "") === mark ? use.session.nativeId : undefined;
      const { gate, forbids } = createCliGate({
        sessionId,
        cwd,
        core: this.host.deps.llmCore,
        lookup: this.lookup,
      });
      let nativeId = resume;
      let answer = "";
      const keep = (answerHash: string) =>
        this.keep(cli, sessionId, { profile: use.profile, nativeId: nativeId!, answerHash }, ...args);
      for await (const chunk of driver.turn({
        ...message,
        conversation: sessionId,
        ...(resume ? { resume } : {}),
        gate: (call) => {
          shown = true;
          return gate(call);
        },
        forbids,
      })) {
        if (chunk.type === "session") {
          // Kept at once: after a stop, the next message resumes it.
          nativeId = chunk.id;
          await keep(mark);
        } else if (chunk.type === "text") {
          shown = true;
          answer += chunk.text;
        } else if (chunk.type === "reasoning") {
          shown = true;
        } else if (nativeId) {
          await keep(answerMark(summary, answer));
        }
        yield chunk;
      }
    } catch (error: unknown) {
      // What ran in the program would run again in the next provider of the routing chain.
      if (shown) Object.assign(error as object, { noFallback: true });
      throw error;
    } finally {
      request.signal?.removeEventListener("abort", stop);
      this.running.delete(entry);
      release?.();
    }
  }

  /**
   * @description Stop the messages being answered by a CLI, or by all of them
   * @summary Called when the CLI or the plugin is turned off and when the server stops, before
   * `CliProcesses` ends whatever is left. A stopped message is not sent again. No process stays open
   * between messages.
   * @param {string | undefined} cli - id of the CLI; all of them when absent.
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves once they were told to stop.
   */
  async end(cli: string | undefined, reason: string): Promise<void> {
    for (const entry of this.running) {
      if (cli === undefined || entry.cli === cli) entry.abort.abort(reason);
    }
  }

  /** The folder of the workspace of a conversation; a CLI runs nowhere else. */
  private async workspace(label: string, sessionId: string, ...args: any[]): Promise<string> {
    const sessions = this.lookup("harness-sessions") as {
      getSession(id: string, ...args: any[]): Promise<{ workspaceId?: string } | undefined>;
    };
    const workspaceId = (await sessions.getSession(sessionId, ...args))?.workspaceId?.trim();
    if (!workspaceId) {
      throw new ProviderConflictError(`${label} needs a workspace, and this conversation has none`);
    }
    const registry = this.lookup("harness-workspace-registry") as {
      requireRoot(id: string): Promise<string>;
    };
    return registry.requireRoot(workspaceId);
  }

  /** Writes the session the CLI keeps for a conversation. */
  private keep(cli: string, sessionId: string, fields: Kept, ...args: any[]): Promise<void> {
    const id = cliSessionKey(cli, sessionId);
    return this.host.alone(`session.${id}`, async () => {
      const repo = ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession);
      const row = new CliSession({ id, cli, sessionId, ...fields, updatedAt: Date.now() });
      try {
        await repo.read(id, ...args);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
        await repo.create(row, ...args);
        return;
      }
      await repo.update(row, ...args);
    });
  }
}
