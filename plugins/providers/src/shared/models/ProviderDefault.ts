import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { PROVIDER_DEFAULT_TABLE } from "../constants/tables";

/**
 * @description Identifier of the singleton default-selection row
 * @const PROVIDER_DEFAULT_ID
 * @category Providers
 */
export const PROVIDER_DEFAULT_ID = "default";

/**
 * @description Persisted default provider/model selection
 * @summary A settings-scoped default validated against the registered provider
 * catalog. In-session overrides never write this row.
 * @class ProviderDefault
 * @extends Model
 * @category Providers
 */
@table(PROVIDER_DEFAULT_TABLE)
@model()
export class ProviderDefault extends Model {
  static readonly description =
    "Persisted default LLM provider and model selection.";

  constructor(data?: ModelArg<ProviderDefault>) {
    super(data);
  }

  /** Fixed singleton id; always {@link PROVIDER_DEFAULT_ID}. */
  @pk()
  id!: string;

  /** Default provider id. */
  @required()
  provider!: string;

  /** Default model id. */
  @required()
  model!: string;

  /** Last-update timestamp in epoch milliseconds. */
  @required()
  @prop()
  updatedAt!: number;
}
