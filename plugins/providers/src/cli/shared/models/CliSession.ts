import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { CLI_SESSION_TABLE } from "../constants/tables";

/**
 * @description The session a CLI keeps for one conversation
 * @summary One row for each conversation and CLI, which its key guarantees. It says what to resume,
 * with which login, and what the CLI answered last, to tell a conversation that went on without it.
 * @class CliSession
 * @extends Model
 * @category Providers
 */
@table(CLI_SESSION_TABLE)
@model()
export class CliSession extends Model {
  static readonly description = "The session a CLI keeps for one conversation.";

  constructor(data?: ModelArg<CliSession>) {
    super(data);
  }

  /** `<cli>.<conversation>`, made by {@link cliSessionKey}. */
  @pk()
  id!: string;

  /** Id of the CLI. */
  @required()
  cli!: string;

  /** Id of the conversation of the harness. */
  @required()
  sessionId!: string;

  /** Id of the profile the conversation started with. */
  @required()
  profile!: string;

  /** Id the CLI gave to its own session. */
  @required()
  nativeId!: string;

  /** Hash of the text of the last answer of the CLI. */
  @prop()
  answerHash?: string;

  /** Last-update timestamp in epoch milliseconds. */
  @required()
  @prop()
  updatedAt!: number;
}

/**
 * @description Primary key of the session of a conversation
 * @param {string} cli - id of the CLI.
 * @param {string} sessionId - id of the conversation.
 * @return {string} the key of its row.
 * @function cliSessionKey
 * @category Providers
 */
export function cliSessionKey(cli: string, sessionId: string): string {
  return `${cli}.${sessionId}`;
}
