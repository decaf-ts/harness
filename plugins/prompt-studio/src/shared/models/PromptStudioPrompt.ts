import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import {
  list,
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";
import type {
  PromptStudioMessage,
  PromptStudioParams,
  PromptStudioVariables,
} from "../contracts.js";

/** One prompt of a project, with its frozen parameter values and message blocks. */
@table(PROMPT_STUDIO_TABLES.prompts)
@model()
export class PromptStudioPrompt extends Model {
  static readonly description = "One Prompt Studio prompt.";

  constructor(data?: ModelArg<PromptStudioPrompt>) {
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
  notes?: string;

  @prop()
  revision!: number;

  @prop()
  provider?: string;

  @prop()
  model?: string;

  @prop()
  params!: PromptStudioParams;

  @prop()
  variables!: PromptStudioVariables;

  @prop()
  @list(() => Object)
  messages!: PromptStudioMessage[];

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
