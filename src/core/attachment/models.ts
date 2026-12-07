import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

@table("harness_attachments")
@model()
export class Attachment extends Model {
  constructor(data?: ModelArg<Attachment>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  owner!: string;

  @required()
  @column()
  filename!: string;

  @required()
  @column()
  contentType!: string;

  @required()
  @column()
  size!: number;

  @required()
  @column()
  sha256!: string;

  @required()
  @column()
  storageKey!: string;

  @prop()
  createdAt!: number;
}
