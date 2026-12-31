import { Condition, ModelService, Service } from "@decaf-ts/core";
import { NotFoundError } from "@decaf-ts/db-decorators";
import type { LlmRequest } from "@decaf-ts/harness/llm";
import { tmpdir } from "node:os";
import { ProviderConflictError } from "../../../shared/errors";
import { CliSession, cliSessionKey } from "../../shared/models/CliSession";
import type { CliUsage } from "../../shared/contracts";
import type { CliChunk, CliConversation, CliDriver, CliHostTool, CliRequest } from "../CliDriver";
import { createCliGate } from "../CliGate";
import type { CliService } from "../CliService";
import { answerMark, splitMessages } from "../messages";
import type { CliPermission } from "../permission";

/** One tool definition as the request of the chat carries it. */
interface RequestedTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

/** The part of the tool registry of the harness that the host tools ask. */
interface HostToolsRegistry {
  execute(
    sessionId: string,
    batch: Array<{ id: string; name: string; args: Record<string, unknown> }>,
    limits: { signal?: AbortSignal },
    ...args: any[]
  ): Promise<Array<{ content: string; isError: boolean }>>;
}

/** Time a process waits for the next message before it ends. */
const IDLE_MS = 10 * 60_000;
/** Most processes kept open between messages. */
const MAX_LIVE = 5;
/** Channel the workspace registry dispatches for each conversation that is archived. */
const ARCHIVED_CHANNEL = "workspace/session-archived";
/** Channel dispatched before a conversation deleted for good leaves its log. */
const DELETED_CHANNEL = "workspace/session-deleted";

/** The part of the event bus of the harness that tells an archive. */
interface Bus {
  register(
    channel: string,
    mode: "parallel",
    handler: (payload: { sessionId?: unknown }) => void
  ): () => void;
}

/** One process kept open for a conversation. */
interface Live {
  cli: string;
  sessionId: string;
  profile: string;
  /** What the process was started with: a message that needs something else takes a new one. */
  signature: string;
  /** What the process has of the conversation, as {@link answerMark}. */
  mark: string;
  /** Session the CLI gave to it. */
  nativeId?: string;
  opening: Promise<CliConversation>;
  /** The process, once it answered a message: it can be asked the quota. */
  answered?: CliConversation;
  /** Messages being answered or waiting for it. */
  messages: number;
  /** Settles when the last of them ended: the next one waits for it. */
  tail: Promise<void>;
  /** When its last message ended. */
  since: number;
  idle?: NodeJS.Timeout;
}

/** A process held for one message. */
interface Held {
  key: string;
  live: Live;
  /** Whether it answered an earlier message, so it needs no session and no history. */
  reused: boolean;
  release(): void;
}

/** What one message needs of a process. */
interface Wanted {
  cli: string;
  sessionId: string;
  profile: string;
  signature: string;
  mark: string;
}

/** One message being answered. */
interface Running {
  cli: string;
  abort: AbortController;
}

/** The fields of a session that a message changes. */
type Kept = Pick<CliSession, "profile" | "nativeId" | "answerHash">;

/**
 * @description The conversations with the CLIs
 * @summary A conversation runs in the folder of its workspace, on the profile it started with,
 * resumes the session the CLI keeps for it, runs in the permission mode of the chat and has its tools
 * decided by {@link createCliGate}. When
 * another provider answered in between, or the conversation was compacted, the CLI gets a new
 * session with the earlier conversation as fenced text. Unless the settings say `turn`, one process
 * stays open for each conversation: it ends after 10 idle minutes, when the conversation is
 * archived, when the CLI, the plugin or the server stops and when its profile is removed, and no
 * more than 5 are open. A new model, level, approval mode, profile or setting takes a new process,
 * which resumes the session. The `task_*` tools of a team turn and `skill`, when the conversation has
 * skills of its phases, travel to the driver as `hostTools`, run through `harness-tools` with the
 * conversation as the session. A request without a conversation has no workspace, no tool and no session, and a
 * process of its own.
 * @class CliConversations
 * @category Providers
 */
export class CliConversations {
  private readonly running = new Set<Running>();
  /** The processes kept open, by conversation and CLI. */
  private readonly live = new Map<string, Live>();
  /** The processes being ended, by the same key: the next one waits for them. */
  private readonly closing = new Map<string, Promise<void>>();
  private unwatch?: () => void;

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
      if (
        request.projectInstructions === false &&
        driver.honorsProjectInstructions !== true
      ) {
        throw new ProviderConflictError(
          `${label} cannot leave project instructions out of this turn`
        );
      }
      const { prompt, images, history, system, lastAnswer, summary } = splitMessages(
        request.messages,
        request.system
      );
      const effort = request.reasoning?.effort;
      const agentInstructions = request.agentInstructions?.trim()
        ? request.agentInstructions
        : undefined;
      const message: CliRequest = {
        config,
        cwd,
        prompt,
        signal,
        ...(images?.length ? { images } : {}),
        ...(history ? { history } : {}),
        ...(request.model ? { model: request.model } : {}),
        ...(effort && effort !== "off" ? { effort } : {}),
        ...(agentInstructions ? { agentInstructions } : {}),
        ...(request.projectInstructions !== undefined
          ? { projectInstructions: request.projectInstructions }
          : {}),
        ...(sessionId
          ? {
              onActivity: (tool?: { id: string; name: string; done?: true }) => {
                try {
                  const flow = this.lookup("harness-task-flow") as
                    | {
                        noteActivity?: (
                          sessionId: string,
                          tool?: { id: string; name: string; done?: true }
                        ) => void;
                      }
                    | undefined;
                  flow?.noteActivity?.(sessionId, tool);
                } catch {
                  // The task flow is off: nothing watches this conversation.
                }
              },
            }
          : {}),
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
      const { gate, forbids, permission, askUser } = createCliGate({
        sessionId,
        cwd,
        core: this.host.deps.llmCore,
        lookup: this.lookup,
      });
      let nativeId = resume;
      let answer = "";
      const keep = (answerHash: string) => {
        const live = this.live.get(cliSessionKey(cli, sessionId));
        if (live) live.mark = answerHash;
        return this.keep(
          cli,
          sessionId,
          { profile: use.profile, nativeId: nativeId!, answerHash },
          ...args
        );
      };
      // Nobody can tell the mode: the CLI asks, and the gate refuses what it cannot decide.
      const allowed = await permission().catch(() => "ask" as const);
      const hostTools = await this.hostToolsOf(
        sessionId,
        request.tools as RequestedTool[] | undefined,
        ...args
      );
      const asked: CliRequest = {
        ...message,
        conversation: sessionId,
        permission: allowed,
        currentPermission: permission,
        ...(hostTools.length ? { hostTools } : {}),
        protectedFolders: await this.protectedFolders(sessionId, cwd, allowed),
        ...(resume ? { resume } : {}),
        gate: (call) => {
          shown = true;
          return gate(call);
        },
        askUser: (questions, signal) => {
          shown = true;
          return askUser(questions, signal);
        },
        forbids: (call) => {
          shown = true;
          return forbids(call);
        },
      };
      const { way } = await this.host.row(cli, ...args);
      const answering =
        way === "turn" || !driver.open
          ? driver.turn(asked)
          : this.kept(driver, asked, {
              cli,
              sessionId,
              profile: use.profile,
              // Everything the process is started with. It holds secrets: never log it.
              signature: JSON.stringify([
                config.command,
                use.profile,
                use.account,
                use.organization,
                config.folder,
                config.token,
                config.variables,
                config.isolated,
                config.mcpServers,
                cwd,
                message.model,
                message.effort,
                message.agentInstructions,
                message.projectInstructions ?? true,
                // The permission mode of the program, and its right to skip every question, are of
                // its start.
                allowed,
                // Not only the names: the agents under a lead are in the description and the enum
                // of task_plan.
                hostTools
                  .map(
                    (entry) =>
                      [entry.name, entry.description, entry.parameters] as [
                        string,
                        string,
                        Record<string, unknown>,
                      ]
                  )
                  .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0)),
              ]),
              mark,
              auto: way === "auto",
              shown: () => shown,
            });
      for await (const chunk of answering) {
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
   * @description Stop the messages and end the processes of a CLI, or of all of them
   * @summary Called when the CLI or the plugin is turned off and when the server stops, before
   * `CliProcesses` ends whatever is left. A stopped message is not sent again.
   * @param {string | undefined} cli - id of the CLI; all of them when absent.
   * @param {string} reason - why, for the log.
   * @return {Promise<void>} resolves once the processes kept open are gone.
   */
  async end(cli: string | undefined, reason: string): Promise<void> {
    for (const entry of this.running) {
      if (cli === undefined || entry.cli === cli) entry.abort.abort(reason);
    }
    if (cli === undefined) {
      this.unwatch?.();
      this.unwatch = undefined;
    }
    await this.closeWhere((live) => cli === undefined || live.cli === cli, reason);
  }

  /**
   * @description End the processes kept open on a profile
   * @summary Called before a profile is removed, so that none stays in a folder that is gone.
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @return {Promise<void>} resolves when they are gone.
   */
  closeProfile(cli: string, profile: string): Promise<void> {
    return this.closeWhere(
      (live) => live.cli === cli && live.profile === profile,
      "the profile was removed"
    );
  }

  /**
   * @description The way to ask a running conversation for the quota of its profile
   * @summary A second process with the same login could race the renewal it makes.
   * @param {string} cli - id of the CLI.
   * @param {string} profile - id of the profile.
   * @return {Function | undefined} asks it; `undefined` when no process that already answered runs
   * on the profile, or the CLI cannot be asked this way.
   */
  quota(cli: string, profile: string): (() => Promise<CliUsage>) | undefined {
    for (const { answered, ...live } of this.live.values()) {
      if (live.cli !== cli || live.profile !== profile || answered?.gone) continue;
      if (answered?.usage) return () => answered.usage!();
    }
    return undefined;
  }

  /**
   * Answers a message with the process kept for its conversation. When it fails before anything was
   * shown, and nothing stopped it, the message is answered by a process of its own: always in
   * `auto`, and in any way when the process was resuming a session, which may be lost.
   */
  private async *kept(
    driver: CliDriver,
    request: CliRequest,
    wanted: Wanted & { auto: boolean; shown(): boolean }
  ): AsyncGenerator<CliChunk> {
    const { auto, shown, ...what } = wanted;
    const held = await this.hold(what, () => driver.open!(request));
    // All of them are busy.
    if (!held) {
      yield* driver.turn(request);
      return;
    }
    const { key, live, reused } = held;
    let done = false;
    try {
      const conversation = await live.opening;
      // A process that stays does not say again which session it has.
      if (reused && live.nativeId) yield { type: "session", id: live.nativeId };
      for await (const chunk of conversation.send(request)) {
        if (chunk.type === "session") live.nativeId = chunk.id;
        else if (chunk.type === "usage") live.answered = conversation;
        yield chunk;
      }
      done = true;
    } catch (error: unknown) {
      await this.close(key, live, "it failed");
      const lost = !reused && !!request.resume;
      const stopped =
        request.signal?.aborted || (error as { stopped?: boolean }).stopped === true;
      if (shown() || stopped || !(auto || lost)) throw error;
      this.host.journal.warn("CLI process replaced by one for the message", {
        cli: what.cli,
        conversation: what.sessionId,
        reason: "it failed before any output",
      });
      yield* driver.turn(request);
    } finally {
      // Left in the middle of an answer: what it would say next is of no message.
      if (!done) await this.close(key, live, "the answer was left");
      held.release();
    }
  }

  /**
   * Takes the process of a conversation for one message, after the ones before it, or opens a new
   * one. `undefined` when the limit is reached and every process is busy.
   */
  private async hold(
    wanted: Wanted,
    open: () => Promise<CliConversation>
  ): Promise<Held | undefined> {
    const key = cliSessionKey(wanted.cli, wanted.sessionId);
    let live = this.live.get(key);
    // It cannot have the answer of the message it waits for, which the process has.
    const queued = !!live?.messages;
    while (live) {
      const release = await this.turnOf(key, live);
      if (this.live.get(key) === live) {
        const conversation = await live.opening.catch(() => undefined);
        if (
          conversation &&
          !conversation.gone &&
          live.signature === wanted.signature &&
          (queued || live.mark === wanted.mark)
        ) {
          return { key, live, reused: true, release };
        }
        await this.close(key, live, "the conversation changed");
      }
      release();
      live = this.live.get(key);
    }
    // No `await` from here to the `set`: the place is taken before anything starts.
    let evicted: Promise<void> | undefined;
    if (this.live.size >= MAX_LIVE) {
      const oldest = [...this.live]
        .filter(([, entry]) => !entry.messages)
        .sort(([, one], [, other]) => one.since - other.since)[0];
      if (!oldest) return undefined;
      evicted = this.close(...oldest, "the limit of processes was reached");
    }
    const opening = open();
    // Its failure is of the message that waits for it.
    opening.catch(() => undefined);
    const made: Live = { ...wanted, opening, messages: 0, tail: Promise.resolve(), since: 0 };
    const ending = this.closing.get(key);
    this.live.set(key, made);
    this.watchArchive();
    const release = await this.turnOf(key, made);
    await Promise.all([ending, evicted]);
    return { key, live: made, reused: false, release };
  }

  /** Waits for the earlier messages of a process; what it returns ends this one, once. */
  private async turnOf(key: string, live: Live): Promise<() => void> {
    live.messages += 1;
    clearTimeout(live.idle);
    const before = live.tail;
    let done: () => void = () => undefined;
    live.tail = new Promise<void>((resolve) => (done = resolve));
    await before;
    return () => {
      live.messages -= 1;
      live.since = Date.now();
      done();
      if (live.messages || this.live.get(key) !== live) return;
      live.idle = setTimeout(() => void this.close(key, live, "it was idle"), IDLE_MS);
      live.idle.unref?.();
    };
  }

  /** Takes a process out at once, and ends it, also while it is starting. */
  private close(key: string, live: Live, reason: string): Promise<void> {
    if (this.live.get(key) !== live) return this.closing.get(key) ?? Promise.resolve();
    this.live.delete(key);
    clearTimeout(live.idle);
    const closed: Promise<void> = live.opening
      .then((conversation) => conversation.close(reason))
      .catch(() => undefined)
      .finally(() => {
        if (this.closing.get(key) === closed) this.closing.delete(key);
      });
    this.closing.set(key, closed);
    return closed;
  }

  private async closeWhere(which: (live: Live) => boolean, reason: string): Promise<void> {
    await Promise.all(
      [...this.live]
        .filter(([, live]) => which(live))
        .map(([key, live]) => this.close(key, live, reason))
    );
  }

  /** Ends the process of a conversation when it is archived or deleted. Asked for when the plugin attaches and with the first process. */
  watchArchive(): void {
    if (this.unwatch) return;
    let bus: Bus | undefined;
    try {
      bus = this.lookup("harness-event-bus") as Bus | undefined;
    } catch {
      bus = undefined;
    }
    if (!bus) return;
    const offArchive = bus.register(ARCHIVED_CHANNEL, "parallel", ({ sessionId }) => {
      void this.closeWhere(
        (live) => live.sessionId === sessionId,
        "the conversation was archived"
      );
    });
    const offDeleted = bus.register(DELETED_CHANNEL, "parallel", async (payload) => {
      const sessionId =
        typeof payload?.sessionId === "string" ? payload.sessionId : "";
      if (!sessionId) return;
      try {
        await this.closeWhere(
          (live) => live.sessionId === sessionId,
          "the conversation was deleted"
        );
        await this.forgetConversation(sessionId);
      } catch (error: unknown) {
        this.host.journal.warn("providers: could not forget a deleted conversation", {
          sessionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    });
    this.unwatch = () => {
      offArchive();
      offDeleted();
    };
  }

  /** Removes the link rows of a conversation; the CLI keeps its own session file. */
  private async forgetConversation(sessionId: string): Promise<void> {
    const repo = ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession);
    const rows = (await repo
      .select()
      .where(Condition.attr<CliSession>("sessionId").eq(sessionId))
      .execute()) as CliSession[];
    for (const row of rows) {
      try {
        await repo.delete(row.id);
      } catch (error: unknown) {
        if (!(error instanceof NotFoundError)) throw error;
      }
    }
  }

  /**
   * The tools of the harness the program may call in one message: the `task_*` tools the team
   * listener chose for the turn and `skill` while the conversation has skills of its phases.
   * @private
   */
  private async hostToolsOf(
    sessionId: string,
    tools: RequestedTool[] | undefined,
    ...args: any[]
  ): Promise<CliHostTool[]> {
    let skills: readonly string[] = [];
    if ((tools ?? []).some((tool) => tool.name === "skill")) {
      try {
        const flow = this.lookup("harness-task-flow") as
          | {
              skillsOf?: (
                sessionId: string,
                ...args: any[]
              ) => Promise<readonly string[]>;
            }
          | undefined;
        skills = (await flow?.skillsOf?.(sessionId, ...args)) ?? [];
      } catch {
        skills = [];
      }
    }
    const chosen = (tools ?? []).filter(
      (tool) =>
        tool.name.startsWith("task_") ||
        (tool.name === "skill" && skills.length > 0)
    );
    return chosen.map((tool) => ({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
      run: async (input, callId, signal) => {
        try {
          const registry = this.lookup("harness-tools") as HostToolsRegistry;
          const [result] = await registry.execute(
            sessionId,
            [{ id: callId, name: tool.name, args: input }],
            { signal },
            ...args
          );
          if (!result) {
            return { content: "The tool returned no result", isError: true };
          }
          return { content: result.content, isError: result.isError };
        } catch (error: unknown) {
          return {
            content: error instanceof Error ? error.message : String(error),
            isError: true,
          };
        }
      },
    }));
  }

  /**
   * The folders no write of the program may reach: the real path of the persistence root, and of
   * every protected folder of the policy unless the mode is `full`.
   */
  private async protectedFolders(
    sessionId: string,
    cwd: string,
    allowed: CliPermission
  ): Promise<string[]> {
    const core = this.host.deps.llmCore;
    if (!core) return [];
    let policy: { protectedRoots?: ReadonlyArray<string>; persistenceRoot?: string };
    try {
      policy = (
        this.lookup("harness-sandbox-policy") as {
          resolve(request: { sessionId: string; workspaceRoot: string }): {
            protectedRoots?: ReadonlyArray<string>;
            persistenceRoot?: string;
          };
        }
      ).resolve({ sessionId, workspaceRoot: cwd });
    } catch {
      return [];
    }
    const places =
      allowed === "full"
        ? policy.persistenceRoot
          ? [policy.persistenceRoot]
          : []
        : [policy.persistenceRoot, ...(policy.protectedRoots ?? [])].filter(
            (place): place is string => typeof place === "string" && place.length > 0
          );
    if (!places.length) return [];
    const real = await Promise.all(places.map((place) => core.realTarget(place)));
    return [...new Set(real)];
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
