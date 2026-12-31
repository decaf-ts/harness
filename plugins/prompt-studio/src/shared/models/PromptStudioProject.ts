import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";

/** Variables of one core project, kept by Prompt Studio; the core Project is not changed. */
@table(PROMPT_STUDIO_TABLES.projects)
@model()
export class PromptStudioProject extends Model {
  static readonly description = "Project variables of Prompt Studio.";

  constructor(data?: ModelArg<PromptStudioProject>) {
    super(data);
  }

  /** The core project id. */
  @pk()
  id!: string;

  @prop()
  variables!: Record<string, string>;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
