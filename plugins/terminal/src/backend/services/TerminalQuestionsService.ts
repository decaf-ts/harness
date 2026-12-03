import "reflect-metadata";
import {
  Context,
  Service,
  service,
  type MaybeContextualArg,
} from "@decaf-ts/core";
import {
  QuestionSeatOccupiedError,
  TerminalRequestCancelledError,
} from "../../shared/errors.js";
import type { TerminalEventBus } from "../../shared/contracts.js";
import type {
  TerminalQuestionAskRequest,
  TerminalQuestionRequest,
  TerminalQuestionResult,
  TerminalWaitOptions,
} from "../../shared/interactions.js";
import { TerminalInteractionService } from "./TerminalInteractionService.js";

/**
 * @description Provider id of the harness terminal question provider
 * @const TERMINAL_QUESTION_PROVIDER_ID
 * @type {string}
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const TERMINAL_QUESTION_PROVIDER_ID = "harness-terminal";

/**
 * @description Host provider ids that may legitimately hold the question seat
 * @summary A whitelisted incumbent yields the seat silently; an unverified
 * whitelisted incumbent alerts but still keeps the seat; any other incumbent
 * raises a plain alert. The terminal provider never replaces an incumbent.
 * @const QUESTION_PROVIDER_HOST_WHITELIST
 * @type {ReadonlyArray<string>}
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export const QUESTION_PROVIDER_HOST_WHITELIST: readonly string[] = [
  "dsh-web-app",
  "harness-web",
  TERMINAL_QUESTION_PROVIDER_ID,
];

const VERIFIED_PROVIDER = Symbol("harness-terminal question provider");

/**
 * @description A provider that can answer model-facing user questions
 * @interface TerminalQuestionProvider
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionProvider {
  /** Provider identifier used for seat arbitration and trust checks. */
  readonly id: string;
  /**
   * @param {TerminalQuestionAskRequest} request - the questions and their session.
   * @param {TerminalWaitOptions} [options] - wait timeout and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalQuestionResult>} the answers.
   */
  ask(
    request: TerminalQuestionAskRequest,
    options?: TerminalWaitOptions,
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalQuestionResult>;
}

/**
 * @description Result of a question-seat registration attempt
 * @interface QuestionSeatDecision
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface QuestionSeatDecision {
  /** Whether the registering provider now holds the seat. */
  claimed: boolean;
  /**
   * What happened to the attempt: `claimed` when the seat was free, `silent`
   * when a verified whitelisted incumbent keeps it, `alert-unverified` when an
   * unverified whitelisted incumbent keeps it, and `alert` otherwise.
   */
  action: "claimed" | "silent" | "alert" | "alert-unverified";
  /** Id of the provider that holds the seat after the attempt. */
  incumbentId?: string;
  /** Whether the incumbent carries the private verified-provider mark. */
  verified?: boolean;
}

function withTerminalContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}

/**
 * @description Mark a provider object as a verified terminal question provider
 * @summary Defines a private, non-enumerable symbol on the provider so seat
 * arbitration can distinguish the host provider from an arbitrary challenger.
 * A frozen provider cannot be tagged and therefore never gets a silent yield.
 * @param {object} provider - the provider instance to tag.
 * @returns {void}
 * @function tagVerifiedQuestionProvider
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export function tagVerifiedQuestionProvider(provider: object): void {
  try {
    Object.defineProperty(provider, VERIFIED_PROVIDER, {
      value: TERMINAL_QUESTION_PROVIDER_ID,
      configurable: false,
      writable: false,
      enumerable: false,
    });
  } catch {
    // A frozen provider stays untagged and therefore never gets a silent yield.
  }
}

function incumbentDecision(
  provider: TerminalQuestionProvider
): QuestionSeatDecision {
  const verified =
    (provider as unknown as Record<symbol, unknown>)[VERIFIED_PROVIDER] ===
    TERMINAL_QUESTION_PROVIDER_ID;
  const whitelisted = QUESTION_PROVIDER_HOST_WHITELIST.includes(provider.id);
  if (verified && whitelisted) {
    return {
      claimed: false,
      action: "silent",
      incumbentId: provider.id,
      verified: true,
    };
  }
  return {
    claimed: false,
    action: whitelisted ? "alert-unverified" : "alert",
    incumbentId: provider.id,
    verified: false,
  };
}

/**
 * @description Exclusive seat for the terminal user-question provider
 * @summary Holds at most one {@link TerminalQuestionProvider}. Registration is
 * first-wins: an incumbent is never replaced, and a blocked attempt returns a
 * {@link QuestionSeatDecision} describing whether the incumbent is trusted.
 * {@link askAsProvider} implements the provider side of the round-trip by
 * creating a persisted question interaction, waiting for the web surface to
 * answer it, and mapping cancellation to
 * {@link TerminalRequestCancelledError}.
 * @class TerminalQuestionsService
 * @extends Service
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import type { TerminalQuestionsService } from "@decaf-ts/harness-terminal";
 *
 * const questions = Service.get<TerminalQuestionsService>("harness-terminal-questions");
 * const result = await questions.askAsProvider({
 *   sessionId: "session-1",
 *   questions: [{ question: "Ship it?" }],
 * });
 * console.log(result.answers.length);
 * ```
 */
@service("harness-terminal-questions")
export class TerminalQuestionsService extends Service {
  /** Harness event bus used to report refused seat attempts. */
  @service("harness-event-bus")
  protected bus!: TerminalEventBus;

  /** Interaction service that persists the question round-trip. */
  @service("harness-terminal-interactions")
  protected interactions!: TerminalInteractionService;

  private provider?: TerminalQuestionProvider;

  constructor() {
    super();
  }

  /**
   * @description Attempt to claim the exclusive question-provider seat
   * @summary Re-registering the current provider succeeds; any other provider
   * is refused and the incumbent keeps the seat. A refused attempt dispatches a
   * `terminal/seat` event describing the arbitration outcome.
   * @param {TerminalQuestionProvider} provider - the provider requesting the seat.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {QuestionSeatDecision} whether the seat was claimed and who holds it.
   */
  registerProvider(
    provider: TerminalQuestionProvider,
    ...args: MaybeContextualArg<any>
  ): QuestionSeatDecision {
    const { log } = this.logCtx(withTerminalContext(args), this.registerProvider);
    if (this.provider === provider) {
      return {
        claimed: true,
        action: "claimed",
        incumbentId: provider.id,
        verified: true,
      };
    }
    if (this.provider) {
      const decision = incumbentDecision(this.provider);
      log.error(
        `Terminal user-question provider seat is held by "${decision.incumbentId}" (${decision.action}); refusing to replace it`
      );
      void this.bus
        .dispatch("terminal/seat", {
          action: decision.action,
          incumbentId: decision.incumbentId,
          providerId: provider.id,
        })
        .catch(() => undefined);
      return decision;
    }
    this.provider = provider;
    log.info(`Terminal user-question provider "${provider.id}" claimed the seat`);
    return {
      claimed: true,
      action: "claimed",
      incumbentId: provider.id,
      verified: true,
    };
  }

  /**
   * @description Id of the provider currently holding the seat
   * @returns {string | undefined} the incumbent id, or `undefined` when the seat is free.
   */
  incumbent(): string | undefined {
    return this.provider?.id;
  }

  /**
   * @description Ask the seated provider to collect answers
   * @param {string} sessionId - durable session the questions belong to.
   * @param {TerminalQuestionRequest} request - the questions to ask.
   * @param {TerminalWaitOptions} [options] - wait timeout and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalQuestionResult>} the collected answers.
   * @throws {QuestionSeatOccupiedError} when no provider holds the seat.
   */
  async ask(
    sessionId: string,
    request: TerminalQuestionRequest,
    options: TerminalWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalQuestionResult> {
    const { log } = (await this.logCtx(args, "ask", true)).for(this.ask);
    const provider = this.provider;
    if (!provider) {
      throw new QuestionSeatOccupiedError(
        "No terminal user-question provider holds the seat"
      );
    }
    log.info(`Asking ${request.questions.length} question(s) in session "${sessionId}"`);
    return provider.ask({ ...request, sessionId }, options, ...args);
  }

  /**
   * @description Run the provider side of a user-question round-trip
   * @summary Validates the request, creates a pending question interaction,
   * waits for the web surface to answer it, and returns the recorded answers.
   * Cancellation surfaces as {@link TerminalRequestCancelledError}; other
   * failures are logged and rethrown unchanged.
   * @param {TerminalQuestionAskRequest} request - the questions and their session.
   * @param {TerminalWaitOptions} [options] - wait timeout and abort signal.
   * @param {...MaybeContextualArg} args - optional decaf context arguments.
   * @returns {Promise<TerminalQuestionResult>} the collected answers.
   * @throws {QuestionSeatOccupiedError} when the request has no questions.
   * @throws {TerminalRequestCancelledError} when the interaction is cancelled or aborted.
   */
  async askAsProvider(
    request: TerminalQuestionAskRequest,
    options: TerminalWaitOptions = {},
    ...args: MaybeContextualArg<any>
  ): Promise<TerminalQuestionResult> {
    const { log } = (await this.logCtx(args, "askAsProvider", true)).for(
      this.askAsProvider
    );
    if (!Array.isArray(request.questions) || request.questions.length === 0) {
      throw new QuestionSeatOccupiedError(
        "A user-question request requires at least one question"
      );
    }
    const interaction = await this.interactions.create(
      {
        sessionId: request.sessionId,
        kind: "question",
        payload: { questions: request.questions },
        timeoutMs: options.timeoutMs,
      },
      ...args
    );
    try {
      const settled = await this.interactions.wait(
        interaction.id,
        options,
        ...args
      );
      if (settled.status === "cancelled") {
        throw new TerminalRequestCancelledError(
          `User-question interaction "${interaction.id}" was cancelled`
        );
      }
      const answers = Array.isArray(settled.answer?.answers)
        ? (settled.answer!.answers as TerminalQuestionResult["answers"])
        : [];
      log.info(
        `User-question interaction "${interaction.id}" was answered with ${answers.length} answer(s)`
      );
      return { answers };
    } catch (error) {
      if (error instanceof TerminalRequestCancelledError) throw error;
      log.error("User-question interaction failed", error);
      throw error;
    }
  }
}
