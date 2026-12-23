import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { FILES_SESSION_QUOTES_TABLE } from "../../shared/constants/tables";

/**
 * @description Stored composer chips of one session
 * @summary `id` is the session id; `quotes` is the bounded list as JSON, written
 * only by `FileQuotesService`. `expose` names a flavour no adapter has, so
 * for-nest generates no CRUD route that would reach a row around the bounds.
 * @class SessionQuotes
 * @extends Model
 * @category Plugins
 */
@table(FILES_SESSION_QUOTES_TABLE)
@model()
@expose("never")
export class SessionQuotes extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "File quotes held for each session.";

  constructor(data?: ModelArg<SessionQuotes>) {
    super(data);
  }

  /** Session id. */
  @pk()
  id!: string;

  /** `FileQuote[]` as JSON. */
  @required()
  @prop()
  quotes!: string;

  /** Millisecond timestamp of the last write. */
  @required()
  @prop()
  updatedAt!: number;
}
