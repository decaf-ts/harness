import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";

/** One item of a dataset. */
@table(PROMPT_STUDIO_TABLES.items)
@model()
export class PromptStudioItem extends Model {
  static readonly description = "One Prompt Studio dataset item.";

  constructor(data?: ModelArg<PromptStudioItem>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  datasetId!: string;

  @prop()
  name?: string;

  @prop()
  order!: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
