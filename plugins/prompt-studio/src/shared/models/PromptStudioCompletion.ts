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
  PromptStudioEvaluationState,
  PromptStudioFragment,
  PromptStudioParams,
  PromptStudioRating,
  PromptStudioSentMessage,
  PromptStudioUsage,
  PromptStudioVariableValue,
  PromptStudioCompletionStatus,
} from "../contracts.js";

/** One stored completion of a prompt, frozen at creation. */
@table(PROMPT_STUDIO_TABLES.completions)
@model()
export class PromptStudioCompletion extends Model {
  static readonly description = "One Prompt Studio completion.";

  constructor(data?: ModelArg<PromptStudioCompletion>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  projectId!: string;

  @required()
  @prop()
  promptId!: string;

  @prop()
  batchId?: string;

  @prop()
  status!: PromptStudioCompletionStatus;

  @prop()
  provider!: string;

  @prop()
  model!: string;

  @prop()
  answeredModel?: string;

  @prop()
  params!: PromptStudioParams;

  @prop()
  @list(() => Object)
  sent!: PromptStudioSentMessage[];

  @prop()
  override hash!: any;

  @prop()
  @list(() => Object)
  fragments!: PromptStudioFragment[];

  @prop()
  @list(() => Object)
  variables!: PromptStudioVariableValue[];

  @prop()
  refs!: string;

  @prop()
  output?: string;

  @prop()
  error?: string;

  @prop()
  usage?: PromptStudioUsage;

  @prop()
  cost?: number;

  @prop()
  currency?: string;

  @prop()
  priceKnown!: boolean;

  @prop()
  startedAt?: number;

  @prop()
  durationMs?: number;

  @prop()
  rating?: PromptStudioRating;

  @prop()
  archivedAt?: number;

  @prop()
  @list(() => Object)
  evaluations!: PromptStudioEvaluationState[];

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
