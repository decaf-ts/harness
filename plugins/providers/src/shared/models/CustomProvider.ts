import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import {
  Model,
  type ModelArg,
  list,
  model,
  pattern,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { readonly, transient } from "@decaf-ts/db-decorators";
import { uielement, uilayout, uilayoutprop } from "@decaf-ts/ui-decorators";
import { CUSTOM_PROVIDER_TABLE } from "../constants/tables";
import {
  DEFAULT_PROVIDER_PROTOCOL,
  PROVIDER_PROTOCOLS,
  type ProviderProtocol,
} from "../protocols";
import { CustomProviderModel } from "./CustomProviderModel";

/** Id of a provider: a lowercase letter, then letters, digits, dots, dashes or underscores. */
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9._-]{1,62}$/;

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
@uilayout("ngx-decaf-crud-form", 2, 4, { borders: false })
@model()
export class CustomProvider extends Model {
  static readonly description =
    "Persisted user-managed LLM provider configuration.";

  constructor(data?: ModelArg<CustomProvider>) {
    super(data);
  }

  /** Stable provider id (also the selector key); it does not change once saved. */
  @pk()
  @readonly()
  @pattern(PROVIDER_ID_PATTERN.source)
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.idLabel",
    helperText: "harness.ai.providers.idHint",
    placeholder: "acme-gateway",
    type: "text",
    required: true,
  })
  @uilayoutprop(1, 1)
  id!: string;

  /** Human-readable provider label. */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.labelLabel",
    type: "text",
  })
  @uilayoutprop(1, 1)
  label!: string;

  /**
   * API protocol the provider speaks. A row saved before the field existed has
   * none; the service reads it as the default one.
   */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.protocolLabel",
    type: "select",
    options: PROVIDER_PROTOCOLS,
    value: DEFAULT_PROVIDER_PROTOCOL,
    startEmpty: false,
    translatable: false,
  })
  @uilayoutprop(1, 2)
  protocol!: ProviderProtocol;

  /** HTTPS base URL used for completions and the connection test. */
  @required()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.baseUrlLabel",
    helperText: "harness.ai.providers.baseUrlHint",
    placeholder: "https://api.example.com/v1",
    type: "text",
  })
  @uilayoutprop(1, 2)
  baseUrl!: string;

  /**
   * Key typed in the form. It exists only there and in the request that carries
   * it: the service stores it encrypted and the row keeps {@link credentialRef}.
   */
  @transient()
  @uielement("ngx-decaf-crud-field", {
    label: "harness.ai.providers.apiKeyLabel",
    helperText: "harness.ai.providers.apiKeyHint",
    placeholder: "harness.ai.providers.apiKeyPlaceholder",
    autocomplete: "new-password",
    type: "password",
  })
  @uilayoutprop("full", 3)
  apiKey?: string;

  /** Models offered by the provider. An older row holds plain ids here. */
  @required()
  @list(() => CustomProviderModel)
  @uielement("ngx-decaf-harness-providers-models", {
    label: "harness.ai.providers.models",
  })
  @uilayoutprop("full", 4)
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
