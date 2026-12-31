import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";

/** One evaluator that checks completions of a prompt. */
@table(PROMPT_STUDIO_TABLES.evaluators)
@model()
export class PromptStudioEvaluator extends Model {
  static readonly description = "One Prompt Studio evaluator.";

  constructor(data?: ModelArg<PromptStudioEvaluator>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  promptId!: string;

  @prop()
  name!: string;

  @prop()
  description!: string;

  @prop()
  kind!: string;

  @prop()
  enabled!: boolean;

  @prop()
  order!: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
