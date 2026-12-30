import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { withHarnessContext } from "../context";
import { EventBus, type NextHandler } from "../events/EventBus";
import { SessionLogService } from "../session/SessionLogService";
import {
  parseSkillInvocation,
  renderSkillContent,
} from "../tools/builtin/skill.tool";
import { SkillRegistryService } from "./SkillRegistryService";
import { chosenSkills } from "./chosenSkills";

/**
 * @description Collaborators required by {@link SkillInvocationService}
 * @interface SkillInvocationDependencies
 * @category Skills
 */
export interface SkillInvocationDependencies {
  /** Event bus whose `user/message` channel drives the gesture. */
  bus: EventBus;
  /** Session log receiving the durable injected instructions. */
  sessions: SessionLogService;
  /** Skill registry used to resolve a user-invocable skill. */
  skills: SkillRegistryService;
  /** Optional predicate returning true for a host command name (commands win). */
  isHostCommand?: (name: string) => boolean;
}

interface UserMessageFrame {
  sessionId?: string;
  content?: unknown;
  [key: string]: any;
}

function firstTextBlock(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  for (const block of content) {
    if (typeof block === "string") return block;
    if (!block || typeof block !== "object") continue;
    const record = block as Record<string, unknown>;
    const type = record["type"];
    if (
      typeof record["text"] === "string" &&
      (type === undefined || String(type).includes("text"))
    ) {
      return record["text"];
    }
  }
  return undefined;
}

/**
 * @description Resolves a leading `/name` user gesture into durable skill instructions
 * @summary Subscribes to the `user/message` channel, which the agent loop awaits
 * before deriving its request. A leading `/name` that names a user-invocable,
 * non-excluded skill (and no host command) appends one durable
 * `developer/message` event carrying a `user`-role message whose content is the
 * skill's `<skill_content>` block and `source: { kind: "skill", name }`.
 * Unknown names, excluded names, model-only skills, host commands and a skill
 * the agent of the conversation was not given leave the text as ordinary prose. The handler never throws into the turn: failures are
 * logged. When another handler already bound `user/message` to a mode, the
 * service registers in that mode.
 * @class SkillInvocationService
 * @extends Service
 * @category Skills
 */
@service("harness-skill-invocation")
export class SkillInvocationService extends Service {
  private disposers: Array<() => void> = [];

  constructor() {
    super();
  }

  /**
   * @description Subscribe to the `user/message` channel
   * @summary Registers one handler in the channel's existing mode (or `emit`
   * when unbound), waits for the durable injection to append, and continues a
   * waterfall chain when needed. Replaces any earlier subscription and returns
   * an idempotent disposer.
   * @param {SkillInvocationDependencies} deps - bus, session log, registry and host-command check.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @return {function(): void} a disposer that unsubscribes.
   * @category Skills
   */
  initialize(
    deps: SkillInvocationDependencies,
    ...args: MaybeContextualArg<any>
  ): () => void {
    const { log } = this.logCtx(withHarnessContext(args), this.initialize);
    this.dispose();
    const mode = deps.bus.modeOf("user/message", ...args) ?? "emit";
    const handler = async (
      payload: UserMessageFrame,
      next: NextHandler<UserMessageFrame>
    ): Promise<UserMessageFrame | void> => {
      try {
        await this.invoke(payload, deps, ...args);
      } catch (error: unknown) {
        log.error("Failed to resolve a /name skill invocation", error);
      }
      if (mode === "waterfall") return next();
      return undefined;
    };
    this.disposers.push(
      deps.bus.register("user/message", mode, handler, ...args)
    );
    log.info(`Skill invocation handler registered on user/message (${mode})`);
    return () => this.dispose();
  }

  /**
   * @description Dispose the user/message subscription
   * @return {void}
   * @category Skills
   */
  dispose(): void {
    for (const dispose of this.disposers.splice(0)) dispose();
  }

  private async invoke(
    payload: UserMessageFrame,
    deps: SkillInvocationDependencies,
    ...args: MaybeContextualArg<any>[]
  ): Promise<void> {
    const { log } = (await this.logCtx(args, "invoke", true)).for(this.invoke);
    const sessionId = payload?.sessionId;
    if (!sessionId) return;
    const text = firstTextBlock(payload?.content);
    if (text === undefined) return;
    const invocation = parseSkillInvocation(text);
    if (!invocation) return;
    const { name } = invocation;
    if (deps.isHostCommand?.(name)) return;
    const chosen = await chosenSkills(sessionId, ...args);
    if (chosen && !chosen.includes(name)) {
      log.info(`Skill "${name}" is not available to the agent of the session`, {
        sessionId,
      });
      return;
    }
    let skill;
    try {
      skill = await deps.skills.load(name, ...args);
    } catch {
      return;
    }
    if (!skill.invocation.userInvocable) return;
    const content = renderSkillContent(skill);
    await deps.sessions.append(
      sessionId,
      "developer/message",
      {
        message: {
          id: `skill-invoke-${randomUUID()}`,
          role: "user",
          content,
        },
        source: { kind: "skill", name },
      },
      ...args
    );
    log.info(`Injected skill "${name}" from a /name invocation`, {
      sessionId,
    });
  }
}
