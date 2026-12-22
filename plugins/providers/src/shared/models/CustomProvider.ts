import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { CUSTOM_PROVIDER_TABLE } from "../constants/tables";
import type { ProviderProtocol } from "../protocols";
import { CustomProviderModel } from "./CustomProviderModel";

/**
 * @description Persisted user-managed provider configuration
 * @summary One row per custom OpenAI-compatible provider. The row stores only a
 * credential reference (`credentialRef`), never key material; the referenced
 * secret lives in the scoped credentials surface and is resolved at call time.
 * Built-in providers are not persisted here.
 * @class CustomProvider
 * @extends Model
 * @category Providers
 */
@table(CUSTOM_PROVIDER_TABLE)
@model()
export class CustomProvider extends Model {
  static readonly description =
    "Persisted user-managed LLM provider configuration.";

  constructor(data?: ModelArg<CustomProvider>) {
    super(data);
  }

  /** Stable provider id (also the selector key). */
  @pk()
  id!: string;

  /** Human-readable provider label. */
  @required()
  label!: string;

  /** HTTPS base URL used for completions and the connection test. */
  @required()
  baseUrl!: string;

  /**
   * API protocol the provider speaks. A row saved before the field existed has
   * none; the service reads it as the default one.
   */
  @required()
  protocol!: ProviderProtocol;

  /** Models offered by the provider. An older row holds plain ids here. */
  @required()
  @list(() => CustomProviderModel)
  models!: CustomProviderModel[];

  /** Default model id; always the id of one of {@link models}. */
  @required()
  defaultModel!: string;

  /** Whether the provider is registered with the selector. */
  @prop()
  enabled!: boolean;

  /** Model ids whose catalogue entry advertises a fast service tier. */
  @prop()
  @list(() => String)
  fastModels?: string[];

  /** Display/order hint. */
  @prop()
  order?: number;

  /** Credential reference token; never a resolved secret. */
  @prop()
  credentialRef?: string;

  /** Id of the scoped credential binding this provider was bound to. */
  @prop()
  credentialBindingId?: string;

  /** Creation timestamp in epoch milliseconds. */
  @prop()
  createdAt!: number;

  /** Last-update timestamp in epoch milliseconds. */
  @prop()
  updatedAt!: number;
}
