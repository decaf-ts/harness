import type { MaybeContextualArg } from "@decaf-ts/core";
import { Tool, type JsonSchema, type ToolExecutionContext, type ToolOutput } from "../tools/Tool";
import { InteractionService } from "./InteractionService";
import { sessionSecrets } from "./SessionSecretService";
import { PermissionPresetService } from "./PermissionPresetService";
import {
  InteractionCancelledError,
  InteractionDelegatedError,
  InteractionValidationError,
  QuestionUnavailableError,
} from "./errors";
import type { InteractionQuestion } from "./types";

export interface AskUserQuestionToolOptions {
  name?: string;
}

/** Canonical name of the model tool that opens the question card. */
export const ASK_USER_TOOL_NAME = "ask_user";

export class AskUserQuestionTool extends Tool {
  readonly name: string;
  /** The terminal plugin's former tool name; callers outside the model still resolve here. */
  override readonly aliases = ["ask_user_question"];
  readonly description =
    "Ask the user one or more structured questions and wait for the answer. Use for preferences, clarifications, or decisions that need a human.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      questions: {
        type: "array",
        minItems: 1,
        items: {
          type: "object",
          properties: {
            id: { type: "string" },
            question: { type: "string" },
            header: { type: "string" },
            multiSelect: { type: "boolean" },
            multi_select: { type: "boolean" },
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
  override readonly requiresApproval = false;

  constructor(
    private readonly interactions: InteractionService,
    options: AskUserQuestionToolOptions = {}
  ) {
    super();
    this.name = options.name ?? ASK_USER_TOOL_NAME;
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput | string> {
    try {
      const result = await this.interactions.askQuestions(
        context.sessionId,
        (args?.questions ?? []) as InteractionQuestion[],
        context.signal ? { signal: context.signal } : {},
        ...ctxArgs
      );
      return {
        content: `${JSON.stringify(result, null, 2)}${sessionSecrets().note(result.answers)}`,
        meta: { answers: result.answers },
      };
    } catch (error: unknown) {
      if (error instanceof InteractionDelegatedError) {
        return {
          content: error.message,
          isError: true,
          error: {
            name: "UserQuestionError",
            code: "DELEGATED_CALLER",
            message: error.message,
          },
        };
      }
      if (error instanceof QuestionUnavailableError) {
        return {
          content: error.message,
          isError: true,
          error: {
            name: "UserQuestionError",
            code: "NO_PROVIDER",
            message: error.message,
          },
        };
      }
      if (error instanceof InteractionCancelledError) {
        const ended =
          error.reason === "timed_out"
            ? {
                content: "The question timed out and was closed.",
                code: "ASK_TIMED_OUT",
              }
            : error.reason === "stopped"
              ? {
                  content: "The server stopped before the question was answered.",
                  code: "ASK_STOPPED",
                }
              : error.reason === "aborted"
                ? {
                    content: "The question was cancelled.",
                    code: "ASK_CANCELLED",
                  }
                : {
                    content: "The user cancelled the question.",
                    code: "ASK_CANCELLED",
                  };
        return {
          content: ended.content,
          isError: true,
          error: {
            name: "UserQuestionError",
            code: ended.code,
            message: error.message,
          },
        };
      }
      if (error instanceof InteractionValidationError) {
        return {
          content: error.message,
          isError: true,
          error: {
            name: "QuestionValidationError",
            code: "INVALID_QUESTION",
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
}

export class PermissionPresetTool extends Tool {
  readonly name = "permission_preset";
  readonly description =
    "Inspect or switch the session permission preset. Presets bundle a sandbox mode and approval policy, from narrowest to widest: read-only, ask (approval before every change), workspace-write (file edits without asking), auto, danger-full-access. Switching to a wider one asks the user.";
  readonly parameters: JsonSchema = {
    type: "object",
    properties: {
      action: {
        type: "string",
        enum: ["list", "get", "set"],
      },
      preset: { type: "string" },
    },
    required: ["action"],
    additionalProperties: false,
  };
  override readonly requiresApproval = false;

  constructor(private readonly presets: PermissionPresetService) {
    super();
  }

  async execute(
    args: Record<string, any>,
    context: ToolExecutionContext,
    ...ctxArgs: MaybeContextualArg<any>[]
  ): Promise<ToolOutput | string> {
    const action = args?.action;
    try {
      if (action === "list") {
        const catalog = this.presets.catalog();
        return {
          content: JSON.stringify(catalog, null, 2),
          meta: { catalog },
        };
      }
      if (action === "get") {
        const current = await this.presets.current(
          context.sessionId,
          ...ctxArgs
        );
        return {
          content: `Current permission preset: ${current}`,
          meta: { preset: current },
        };
      }
      if (action === "set") {
        if (typeof args.preset !== "string" || args.preset.length === 0) {
          return {
            content: "permission_preset set requires a preset name",
            isError: true,
            error: {
              name: "PermissionPresetError",
              code: "INVALID_PRESET",
              message: "permission_preset set requires a preset name",
            },
          };
        }
        const selection = await this.presets.select(
          context.sessionId,
          args.preset,
          ...ctxArgs
        );
        return {
          content: `Permission preset set to ${selection.preset}`,
          meta: selection,
        };
      }
      return {
        content:
          'permission_preset requires an action of "list", "get", or "set"',
        isError: true,
        error: {
          name: "PermissionPresetError",
          code: "INVALID_ACTION",
          message: "Unknown permission_preset action",
        },
      };
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        content: message,
        isError: true,
        error: {
          name: "PermissionPresetError",
          code: "PERMISSION_PRESET_ERROR",
          message,
        },
      };
    }
  }
}
