import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { prop } from "@decaf-ts/decoration";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { PROMPT_STUDIO_TABLES } from "../constants.js";

/** One version of a variant text, a dataset item text or an evaluator config. */
@table(PROMPT_STUDIO_TABLES.versions)
@model()
export class PromptStudioVersion extends Model {
  static readonly description = "One Prompt Studio text or config version.";

  constructor(data?: ModelArg<PromptStudioVersion>) {
    super(data);
  }

  @pk()
  id!: string;

  /** Variant, item or evaluator id that owns the versions. */
  @required()
  @prop()
  ownerId!: string;

  @prop()
  number!: number;

  @prop()
  body!: string;

  @prop()
  usedAt?: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}
