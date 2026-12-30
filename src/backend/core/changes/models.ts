import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  model,
  required,
  type ModelArg,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description Subject of a recorded change
 * @typedef {('project'|'budget')} ChangeSubject
 * @category Changes
 */
export type ChangeSubject = "project" | "budget";

/**
 * @description Persisted record of who changed what and when
 * @summary One row in `harness_changes`: the actor (`person` or
 * `device:<label>`), the subject and its id, the action, and the fields that
 * changed before and after. The server closes the generated routes.
 * @class ChangeRecord
 * @extends Model
 * @category Changes
 */
@table("harness_changes")
@model()
export class ChangeRecord extends Model {
  constructor(data?: ModelArg<ChangeRecord>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  at!: number;

  @required()
  @prop()
  by!: string;

  @required()
  @column()
  subject!: string;

  @required()
  @column()
  subjectId!: string;

  @required()
  @prop()
  action!: string;

  @prop()
  before?: Record<string, unknown>;

  @prop()
  after?: Record<string, unknown>;
}

/**
 * @description Plain projection of one change record
 * @interface ChangeRecordView
 * @category Changes
 */
export interface ChangeRecordView {
  id: string;
  at: number;
  by: string;
  subject: string;
  subjectId: string;
  action: string;
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
}
