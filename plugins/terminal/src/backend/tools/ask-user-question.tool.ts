import type { JsonSchema } from "./types";
import type { TerminalExecution } from "./types";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";
import type { TerminalSessionSecrets } from "../../shared/contracts";
import type {
  TerminalQuestionItem,
  TerminalQuestionResult,
} from "../../shared/interactions";
import {
  TerminalRequestCancelledError,
  TerminalError,
} from "../../shared/errors";
import { TerminalQuestionsService } from "../services/TerminalQuestionsService";

function isQuestionItem(value: unknown): value is TerminalQuestionItem {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  if (typeof candidate.question !== "string" || candidate.question.trim() === "") {
    return false;
  }
  if (candidate.options !== undefined) {
    if (!Array.isArray(candidate.options)) return false;
    if (
      !candidate.options.every(
        (option) =>
          !!option &&
          typeof option === "object" &&
          typeof (option as Record<string, unknown>).label === "string"
      )
    ) {
      return false;
    }
  }
  return true;
}

/**
 * @description Result returned by {@link AskUserQuestionTool.execute}
 * @summary Matches the harness tool-output contract: human-readable `content`,
 * an `isError` flag for failed calls, a structured `error` for the model, and
 * optional `meta` carrying the raw answers.
 * @interface TerminalQuestionToolOutput
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionToolOutput {
  /** Content shown to the model. */
  content: string;
  /** Whether the call failed. */
  isError?: boolean;
  /** Structured failure details. */
  error?: { name: string; code?: string; message: string };
  /** Structured result metadata, including the collected answers. */
  meta?: Record<string, any>;
}

/**
 * @description Tool definition registered with the harness tool registry
 * @interface TerminalQuestionToolDefinition
 * @category Plugins
 * @memberOf module:harness-terminal
 */
export interface TerminalQuestionToolDefinition {
  /** Tool name exposed to the model. */
  name: string;
  /** Model-facing description of when to call the tool. */
  description: string;
  /** JSON Schema for the `questions` argument. */
  parameters: JsonSchema;
  /** Whether the harness tool guard must ask before running the tool. */
  requiresApproval: boolean;
}

/**
 * @description Model-facing tool that asks the user structured questions
 * @summary Validates the `questions` argument, delegates to
 * {@link TerminalQuestionsService.ask}, and formats the answers as JSON content
 * with the raw answers in `meta`. Validation failures, cancellations, and
 * service failures are returned as tool outputs with `isError` set rather than
 * thrown, so the agent loop can continue.
 * @param {TerminalQuestionsService} questions - the seated question service.
 * @class AskUserQuestionTool
 * @category Plugins
 * @example
 * ```typescript
 * import { Service } from "@decaf-ts/core";
 * import { AskUserQuestionTool, type TerminalQuestionsService } from "@decaf-ts/harness-terminal";
 *
 * const tool = new AskUserQuestionTool(
 *   Service.get<TerminalQuestionsService>("harness-terminal-questions"),
 * );
 * const output = await tool.execute(
 *   { questions: [{ question: "Ship it?", options: [{ label: "yes" }, { label: "no" }] }] },
 *   { sessionId: "session-1", workspaceRoot: process.cwd(), workingDirectory: process.cwd() },
 * );
 * console.log(output.meta?.answers);
 * ```
 */
export class AskUserQuestionTool {
  /** Tool name exposed to the model, `"ask_user_question"`. */
  readonly name = "ask_user_question";
  /** Model-facing description of when to call the tool. */
  readonly description =
    "Ask the user one or more structured questions and wait for the answer. Use for preferences, clarifications, or decisions that need a human.";
  /** JSON Schema for the `questions` argument. */
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            question: { type: "string" },
            header: { type: "string" },
            multiSelect: { type: "boolean" },
            secret: {
              type: "boolean",
              description:
                "For a password, token or key. You never receive the value, only the name of an environment variable that holds it in the shell commands of this session. Not together with options: the user types it.",
            },
            options: {
              type: "array",
              items: {
                type: "object",
                properties: {
                  label: { type: "string" },
                  description: { type: "string" },
                },
                required: ["label"],
                additionalProperties: false,
              },
            },
          },
          required: ["question"],
          additionalProperties: false,
        },
      },
    },
    required: ["questions"],
    additionalProperties: false,
  };
  /** Asking the user never needs a separate interactive approval. */
  readonly requiresApproval = false;

  /**
   * @param {TerminalQuestionsService} questions - the seated question service used by {@link execute}.
   */
  constructor(private readonly questions: TerminalQuestionsService) {}

  /**
   * @description Tool definition registered with the harness tool registry
   * @returns {TerminalQuestionToolDefinition} the definition.
   */
  definition(): TerminalQuestionToolDefinition {
    return {
      name: this.name,
      description: this.description,
      parameters: this.parameters,
      requiresApproval: this.requiresApproval,
    };
  }

  /**
   * @description Validate the arguments and ask the user the questions
   * @summary Requires a non-empty `questions` array where every item has a
   * non-empty question string and, when present, labelled options. A cancelled
   * interaction returns `ASK_CANCELLED`; other failures return their error name
   * and code in the tool output.
   * @param {Record<string, any>} args - tool arguments; `questions` is required.
   * @param {TerminalExecution} context - the execution context.
   * @param {...MaybeContextualArg} ctxArgs - optional decaf context arguments.
   * @returns {Promise<TerminalQuestionToolOutput>} the answers or an error output.
   */
  async execute(
    args: Record<string, any>,
    context: TerminalExecution,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<TerminalQuestionToolOutput> {
    const questions = Array.isArray(args?.questions) ? args.questions : [];
    if (
      questions.length === 0 ||
      !questions.every((question) => isQuestionItem(question))
    ) {
      return {
        content:
          "ask_user_question requires a non-empty questions array where each item has a question string and optional labelled options",
        isError: true,
        error: {
          name: "QuestionValidationError",
          code: "INVALID_QUESTION",
          message: "Invalid ask_user_question arguments",
        },
      };
    }
    const both = questions.findIndex((question) => question.secret && question.options?.length);
    if (both >= 0) {
      const message = `question ${both} cannot be secret and have options: you already know the labels. Ask for the secret as free text, without options`;
      return {
        content: message,
        isError: true,
        error: { name: "QuestionValidationError", code: "INVALID_QUESTION", message },
      };
    }
    try {
      const result = await this.questions.ask(
        context.sessionId,
        { questions: questions as TerminalQuestionItem[] },
        { signal: context.signal },
        ...ctxArgs
      );
      return this.format(result);
    } catch (error) {
      if (error instanceof TerminalRequestCancelledError) {
        return {
          content: "The user cancelled the question.",
          isError: true,
          error: {
            name: "UserQuestionError",
            code: "ASK_CANCELLED",
            message: error.message,
          },
        };
      }
      if (error instanceof TerminalError) {
        return {
          content: error.message,
          isError: true,
          error: {
            name: error.name,
            code: String(error.code ?? "QUESTION_ERROR"),
            message: error.message,
          },
        };
      }
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: message,
        isError: true,
        error: {
          name: "UserQuestionError",
          code: "QUESTION_ERROR",
          message,
        },
      };
    }
  }

  private format(result: TerminalQuestionResult): TerminalQuestionToolOutput {
    const note = result.answers.some((answer) => answer?.secret)
      ? Service.get<TerminalSessionSecrets & Service>("harness-session-secrets").note(result.answers)
      : "";
    return {
      content: `${JSON.stringify(result, null, 2)}${note}`,
      meta: { answers: result.answers },
    };
  }
}
