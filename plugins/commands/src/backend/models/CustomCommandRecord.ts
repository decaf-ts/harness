import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import type {
  CustomCommandOrigin,
  CustomCommandScope,
} from "../../shared/index.js";
import { CUSTOM_COMMANDS_TABLE } from "../../shared/constants/tables.js";

/**
 * @description What the harness keeps about one command file
 * @summary The content is always the file; this row only maps an id to it and
 * holds its switch and origin. Written only when there is something to keep:
 * the file was created, imported or switched. `expose` names a flavour no
 * adapter has, so no generated CRUD route can mark a file as editable.
 * @class CustomCommandRecord
 * @extends Model
 * @category Commands
 */
@table(CUSTOM_COMMANDS_TABLE)
@model()
@expose("never")
export class CustomCommandRecord extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Switch and origin of each custom command file; the content stays in the file.";

  constructor(data?: ModelArg<CustomCommandRecord>) {
    super(data);
  }

  /** `global:<name>` or `project:<workspaceId>:<name>`. */
  @pk()
  id!: string;

  @prop()
  scope!: CustomCommandScope;

  /** Set for the project scope. */
  @prop()
  workspaceId?: string;

  @prop()
  name!: string;

  @prop()
  origin!: CustomCommandOrigin;

  /** The command file. */
  @prop()
  path!: string;

  /** SHA-256 of the file as last written or switched. */
  @prop()
  contentHash!: string;

  @prop()
  enabled!: boolean;

  /** Millisecond timestamp of the first write. */
  @prop()
  createdAt!: number;

  /** Millisecond timestamp of the last write. */
  @prop()
  updatedAt!: number;
}
