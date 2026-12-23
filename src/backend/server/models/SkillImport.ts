import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { Model, type ModelArg, model } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { expose } from "@decaf-ts/for-nest";
import { HARNESS_SKILL_IMPORTS_TABLE } from "../../../shared/constants/tables";

/**
 * @description Source of one skill copied into the global skills folder
 * @summary What "Scan again" copies from. It decides which folder is
 * overwritten, so `expose` names a flavour no adapter has and no generated CRUD
 * route reaches a row. Linked skills have no record: the link is the source.
 * @class SkillImport
 * @extends Model
 * @category Server
 */
@table(HARNESS_SKILL_IMPORTS_TABLE)
@model()
@expose("never")
export class SkillImport extends Model {
  constructor(data?: ModelArg<SkillImport>) {
    super(data);
  }

  /** Folder name inside the global skills folder. */
  @pk()
  name!: string;

  /** Absolute folder the copy was made from. */
  @prop()
  source!: string;

  /** Millisecond timestamp of the import. */
  @prop()
  updatedAt!: number;
}
