import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";

/** One dataset of a project, with the affix of every item. */
@table(PROMPT_STUDIO_TABLES.datasets)
@model()
export class PromptStudioDataset extends Model {
  static readonly description = "One Prompt Studio dataset.";

  constructor(data?: ModelArg<PromptStudioDataset>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  projectId!: string;

  @prop()
  name!: string;

  @prop()
  prefix!: string;

  @prop()
  suffix!: string;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
