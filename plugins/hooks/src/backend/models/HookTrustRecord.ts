/**
 * @module harness-hooks/backend/models/HookTrustRecord
 * @description Stored trust of one project hook file.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { HOOKS_TRUST_TABLE } from "../../shared/constants/tables.js";

/**
 * @description Trust of one project hook source file
 * @summary `id` is the sha256 of workspace and source id (an adapter may turn
 * an id into a file name). Written only by `HookTrustStore`; no CRUD route is
 * generated, as a row decides what may run.
 * @class HookTrustRecord
 * @extends Model
 * @category Plugins
 */
@table(HOOKS_TRUST_TABLE)
@model()
@expose("never")
export class HookTrustRecord extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Trust decisions for project hook files.";

  constructor(data?: ModelArg<HookTrustRecord>) {
    super(data);
  }

  /** sha256 of workspace and source id. */
  @pk()
  id!: string;

  /** Absolute workspace directory. */
  @required()
  @prop()
  workspace!: string;

  /** Configured source id. */
  @required()
  @prop()
  sourceId!: string;

  /** Trusted file sha256. */
  @required()
  @prop()
  sha256!: string;

  /** Millisecond timestamp of the trust. */
  @required()
  @prop()
  trustedAt!: number;
}
