/**
 * @module harness-hooks/backend/models/UserHookRecord
 * @description Stored user hook.
 */
import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { HOOKS_USER_TABLE } from "../../shared/constants/tables.js";

/**
 * @description One managed hook of the user scope
 * @summary `id` is the `hookId` of the hook and `hook` the rest of its
 * `HookEntry` as JSON, written only by `HookStore`. `expose` names a flavour no
 * adapter has, so for-nest generates no CRUD route that would switch a hook on
 * without confirmation.
 * @class UserHookRecord
 * @extends Model
 * @category Plugins
 */
@table(HOOKS_USER_TABLE)
@model()
@expose("never")
export class UserHookRecord extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Hooks written by the user.";

  constructor(data?: ModelArg<UserHookRecord>) {
    super(data);
  }

  /** Hook id. */
  @pk()
  id!: string;

  /** `HookEntry` without its id, as JSON. */
  @required()
  @prop()
  hook!: string;

  /** Run order, ascending. */
  @required()
  @prop()
  order!: number;
}
