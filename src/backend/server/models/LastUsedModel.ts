import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { HARNESS_LAST_USED_MODELS_TABLE } from "../../../shared/constants/tables";

/**
 * @description The last model the user used of one provider in one workspace
 * @summary One row per workspace and provider, written when a message of the user is accepted. The
 * newest row of a workspace is its last model; the newest of a provider is the last one of that
 * provider. Session rows cannot answer either: a run on the same model does not touch them, and a
 * session that changed provider forgets the previous one.
 * @class LastUsedModel
 * @category Server
 */
@table(HARNESS_LAST_USED_MODELS_TABLE)
@model()
export class LastUsedModel extends Model {
  constructor(data?: ModelArg<LastUsedModel>) {
    super(data);
  }

  /** `<workspaceId>|<provider>`; the workspace is empty for a session without one. */
  @pk()
  id!: string;

  @prop()
  workspaceId?: string;

  @required()
  @prop()
  provider!: string;

  @required()
  @prop()
  model!: string;

  /** Epoch milliseconds: the fs adapter reads dates back as strings. */
  @required()
  @prop()
  usedAt!: number;
}
