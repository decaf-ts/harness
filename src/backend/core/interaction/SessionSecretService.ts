import "reflect-metadata";
import { createReadStream } from "node:fs";
import { Service, service, type MaybeContextualArg } from "@decaf-ts/core";
import { HarnessError, SessionNotFoundError } from "../../../shared/errors";
import { SessionLogService } from "../session/SessionLogService";
import { InteractionValidationError } from "./errors";
import {
  SECRET_MASK,
  SECRET_MIN_CHARS,
  SecretNeedles,
  SecretScrubber,
} from "./secretScrubber";
import type { InteractionAnswer, InteractionQuestion } from "./types";

const VARIABLE_PREFIX = "HARNESS_SECRET_";

/** Secrets kept per session; the oldest one leaves first. */
const MAX_SECRETS = 20;

/** With {@link MAX_SECRETS} it stays under what the system takes as an environment. */
const MAX_SECRET_BYTES = 32 * 1024;

interface SessionSecrets {
  /** Last number given in the session; one is never given twice. */
  last: number;
  values: Map<string, string>;
}

/**
 * @description The answers of secret questions, in memory only
 * @summary A value enters through {@link capture} and leaves only as an environment variable of the
 * commands the agent runs in the same session. It is never persisted nor logged, and it is gone when
 * the server stops or the session is archived. A child session does not get it. The value stays hidden
 * for the whole family of the session (parents, children, forks and rewinds) until the server stops,
 * also after its variable is gone.
 * @class SessionSecretService
 * @extends Service
 * @category Interaction
 */
@service("harness-session-secrets")
export class SessionSecretService extends Service {
  @service("harness-sessions")
  protected sessions!: SessionLogService;

  private readonly store = new Map<string, SessionSecrets>();
  /** Values to hide, by the first session of each family. */
  private readonly families = new Map<string, SecretNeedles>();

  constructor() {
    super();
  }

  /**
   * @description Keep the secret answers and return the ones that may be stored and shown
   * @summary Call it before anything persists the answers. The answers of the other questions come
   * back as they are.
   * @param {string} sessionId - session of the questions.
   * @param {Array<InteractionQuestion>} questions - the questions, in order.
   * @param {Array<InteractionAnswer>} answers - one answer per question.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<Array<InteractionAnswer>>} the answers, a mark in place of each secret one.
   * @throws {InteractionValidationError} when the answers do not match the questions or a value cannot
   * be an environment variable; the message never carries the value.
   */
  async capture(
    sessionId: string,
    questions: readonly InteractionQuestion[],
    answers: readonly InteractionAnswer[],
    ...args: MaybeContextualArg<any>
  ): Promise<InteractionAnswer[]> {
    const { log } = (await this.logCtx(args, "capture", true)).for(this.capture);
    if (!questions.some((question) => question?.secret)) return [...answers];
    if (answers.length !== questions.length) {
      throw new InteractionValidationError(
        `question answers must contain one entry per question (expected ${questions.length}, got ${answers.length})`
      );
    }
    const values = answers.map((answer, index) =>
      questions[index]?.secret
        ? [...answer.selected, answer.custom]
            .filter((part): part is string => typeof part === "string" && part.length > 0)
            .join("\n")
        : undefined
    );
    values.forEach((value, index) => {
      if (value === undefined) return;
      if (value.includes("\0") || Buffer.byteLength(value, "utf8") > MAX_SECRET_BYTES) {
        throw new InteractionValidationError(
          `answer ${index} cannot be kept as a secret: it has a NUL character or more than ${MAX_SECRET_BYTES} bytes`
        );
      }
    });
    const found = this.store.get(sessionId)?.last ?? (await this.lastInLog(sessionId, ...args));
    const own = this.store.get(sessionId) ?? { last: found, values: new Map<string, string>() };
    this.store.set(sessionId, own);
    const family = await this.family(sessionId, ...args);
    return answers.map((answer, index) => {
      const value = values[index];
      if (value === undefined) return answer;
      const id = questions[index].id;
      const mark: InteractionAnswer = {
        ...(id !== undefined ? { id } : {}),
        selected: [],
        secret: true,
      };
      if (value.length === 0) return mark;
      if (value.trim().length < SECRET_MIN_CHARS) return { ...mark, tooShort: true };
      own.last += 1;
      const variable = `${VARIABLE_PREFIX}${own.last}`;
      own.values.set(variable, value);
      family.add(value);
      if (own.values.size > MAX_SECRETS) {
        own.values.delete(own.values.keys().next().value as string);
      }
      log.info(`Kept a secret answer as ${variable}`, { sessionId });
      return { ...mark, variable };
    });
  }

  /**
   * @description Take back what {@link capture} kept for an answer that was not used
   * @summary The variables go away; the values stay hidden and the numbers are not reused.
   * @param {string} sessionId - session of the questions.
   * @param {Array<InteractionAnswer>} answers - answers returned by {@link capture}.
   * @returns {void}
   */
  release(sessionId: string, answers: readonly InteractionAnswer[]): void {
    for (const { variable } of answers) {
      if (variable) this.store.get(sessionId)?.values.delete(variable);
    }
  }

  /**
   * @description What to tell the model about the secret answers
   * @param {Array<InteractionAnswer>} answers - answers returned by {@link capture}.
   * @returns {string} the text to add after the answers; empty when none is secret.
   */
  note(answers: readonly InteractionAnswer[]): string {
    const lines = answers.flatMap((answer, index) => {
      if (!answer?.secret) return [];
      const subject = `Question ${index + 1} is secret:`;
      if (answer.variable) {
        return [`${subject} the user answered it. The value is in the environment variable ${answer.variable}.`];
      }
      return [
        answer.tooShort
          ? `${subject} the answer has fewer than ${SECRET_MIN_CHARS} characters, too short to hide in the output of a command, so it was not kept and there is no variable.`
          : `${subject} the user left it empty.`,
      ];
    });
    const variable = answers.find((answer) => answer?.variable)?.variable;
    if (variable) {
      lines.push(
        `You cannot read the value: it is hidden as *** in every output. Use it in shell commands only, by name. Never write *** to a file in its place: change such a file with a command that uses the variable. A shell expands it, as "$${variable}" in bash_persistent, pty or terminal_create. The tools shell and job_create start no shell and do not expand it: the program has to read ${variable} from its environment.`,
        "Terminals opened before this answer do not have it: open a new one. The bash_persistent shell starts again in the same folder, without the variables it had exported and without the processes it had left in the background. If the variable is empty, it is gone: ask the user again."
      );
    }
    return lines.length > 0 ? `\n\n${lines.join("\n")}` : "";
  }

  /**
   * @description The variables of a session, for a command its agent starts
   * @summary Only for the environment of the process: never for an argument, a log or a message.
   * @param {string} sessionId - session of the command.
   * @returns {Record<string, string>} name and value of each secret; empty when there is none.
   */
  environment(sessionId: string): Record<string, string> {
    return Object.fromEntries(this.store.get(sessionId)?.values ?? []);
  }

  /**
   * @description Hide the secrets of a family of sessions in the output of one process
   * @param {string} sessionId - session that starts the process.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<SecretScrubber>} one scrubber, for one stream.
   */
  async scrubber(sessionId: string, ...args: MaybeContextualArg<any>): Promise<SecretScrubber> {
    try {
      return new SecretScrubber(await this.family(sessionId, ...args));
    } catch (error: unknown) {
      // With nothing to hide, a family that cannot be read stops no command.
      if (this.hiding()) throw error;
      return new SecretScrubber(new SecretNeedles());
    }
  }

  /**
   * @description Hide the secrets of a family of sessions in a whole value
   * @summary The keys of an object stay: they are names of the harness.
   * @param {string} sessionId - session that receives the value.
   * @param {T} value - text, or plain objects and lists that hold text.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<T>} a copy without the secrets; the same value when there is none to hide.
   * @template T
   */
  async redact<T>(sessionId: string, value: T, ...args: MaybeContextualArg<any>): Promise<T> {
    if (!this.hiding()) return value;
    const scrubber = await this.scrubber(sessionId, ...args);
    const visit = (item: unknown): unknown => {
      if (typeof item === "string") return scrubber.push(item) + scrubber.flush();
      if (Array.isArray(item)) return item.map(visit);
      if (item && typeof item === "object" && isPlain(item)) {
        return Object.fromEntries(Object.entries(item).map(([key, entry]) => [key, visit(entry)]));
      }
      return item;
    };
    return visit(value) as T;
  }

  /**
   * @description Refuse text that would replace a secret of a file with its mask
   * @summary The model reads `***` where the file holds the value, so writing back what it read
   * would destroy it. Every tool that changes a file from text of the model calls this first.
   * @param {string} sessionId - session of the call.
   * @param {string} path - absolute path of the file, as it is now.
   * @param {string} text - what the model wants to put in it.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<void>} resolves when the text may be written.
   * @throws {HarnessError} `SECRET_MASKED` (409) when the file holds a secret and the text its mask.
   */
  async assertUnmasked(
    sessionId: string,
    path: string,
    text: string,
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    if (!this.hiding() || !text.includes(SECRET_MASK)) return;
    const scrubber = await this.scrubber(sessionId, ...args);
    try {
      for await (const chunk of createReadStream(path, "utf8")) {
        scrubber.push(String(chunk));
        if (scrubber.found) break;
      }
      scrubber.flush();
    } catch {
      // No file to damage, or one the tool cannot read either.
    }
    if (scrubber.found) {
      throw new HarnessError(
        `${JSON.stringify(path)} holds a secret that you see as ${SECRET_MASK}, and the new text has ${SECRET_MASK}: writing it could replace the secret. Nothing was changed. Change this file with a command that uses the environment variable of the secret, or edit only other lines, without ${SECRET_MASK} in the text.`,
        "SECRET_MASKED",
        409
      );
    }
  }

  /**
   * @description Drop the secrets of one session, or of all
   * @summary The values of one session stay hidden; without a session nothing is left.
   * @param {string} [sessionId] - the session; all of them when absent.
   * @returns {void}
   */
  forget(sessionId?: string): void {
    if (sessionId === undefined) {
      this.store.clear();
      this.families.clear();
    } else this.store.get(sessionId)?.values.clear();
  }

  /** Whether any family has a value to hide; a family is also registered without one. */
  private hiding(): boolean {
    for (const needles of this.families.values()) if (needles.longest > 0) return true;
    return false;
  }

  /** The values hidden for the sessions that share the first session of this one. */
  private async family(sessionId: string, ...args: MaybeContextualArg<any>): Promise<SecretNeedles> {
    let root = sessionId;
    for (const seen = new Set<string>(); !seen.has(root); ) {
      seen.add(root);
      try {
        root = (await this.sessions.getSession(root, ...args)).parentSessionId || root;
      } catch (error: unknown) {
        if (!(error instanceof SessionNotFoundError)) throw error;
      }
    }
    let needles = this.families.get(root);
    if (!needles) this.families.set(root, (needles = new SecretNeedles()));
    return needles;
  }

  /**
   * Highest number the log of the session names: after a restart an old message must not point to a
   * new secret.
   */
  private async lastInLog(sessionId: string, ...args: MaybeContextualArg<any>): Promise<number> {
    let last = 0;
    for (const event of await this.sessions.history(sessionId, ...args)) {
      if (!event.type.endsWith("/answer")) continue;
      const answers = event.payload?.interaction?.answer?.answers;
      for (const answer of Array.isArray(answers) ? answers : []) {
        const name = String(answer?.variable ?? "");
        if (name.startsWith(VARIABLE_PREFIX)) {
          last = Math.max(last, Number(name.slice(VARIABLE_PREFIX.length)) || 0);
        }
      }
    }
    return last;
  }
}

/**
 * @description The store of the running harness
 * @returns {SessionSecretService} the service.
 * @function sessionSecrets
 * @category Interaction
 */
export function sessionSecrets(): SessionSecretService {
  return Service.get<SessionSecretService>("harness-session-secrets");
}

function isPlain(value: object): boolean {
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
