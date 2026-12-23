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
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import { CUSTOM_PROVIDER_TABLE } from "../constants/tables";
import { CustomProviderModel } from "./CustomProviderModel";

/** One protocol of the select; the disabled ones are known but have no client yet. */
export interface ProviderProtocolOption {
  value: ProviderProtocol;
  /** Product name, shown as it is in every language. */
  text: string;
  disabled?: boolean;
}

/** Identifier stored in a provider row. */
export type ProviderProtocol =
  | "openai-completions"
  | "openai-responses"
  | "anthropic-messages"
  | "google-generative-ai";

/** Protocol of a new row, and of a row saved before the field existed. */
export const DEFAULT_PROVIDER_PROTOCOL: ProviderProtocol = "openai-completions";

/** Every protocol, in the order of the select. */
export const PROVIDER_PROTOCOLS: ProviderProtocolOption[] = [
  { value: "openai-completions", text: "OpenAI Chat Completions" },
  { value: "openai-responses", text: "OpenAI Responses", disabled: true },
  { value: "anthropic-messages", text: "Anthropic Messages", disabled: true },
  { value: "google-generative-ai", text: "Gemini API", disabled: true },
];

/** Id of a provider: a lowercase letter, then letters, digits, dots, dashes or underscores. */
export const PROVIDER_ID_PATTERN = /^[a-z][a-z0-9._-]{1,62}$/;

/**
 * @description Values of a provider nobody has filled
 * @summary Read by the constructor of {@link CustomProvider}, which the form and the server use, and
 * by whoever empties the form.
 * @const DEFAULT_CUSTOM_PROVIDER
 */
export const DEFAULT_CUSTOM_PROVIDER: Readonly<
  Pick<CustomProvider, "protocol" | "enabled">
> = {
  protocol: DEFAULT_PROVIDER_PROTOCOL,
  enabled: true,
};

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
@uimodel("ngx-decaf-crud-form", { class: "dcf-custom-provider-model" })
@model()
export class CustomProvider extends Model {
  static readonly description =
    "Persisted user-managed LLM provider configuration.";

  constructor(data?: ModelArg<CustomProvider>) {
    super(data);
    // `Model` ignores what `super` gets: after this constructor, `@model()` writes the given `data`
    // over the defaults and skips what is `undefined`.
    Object.assign(this, DEFAULT_CUSTOM_PROVIDER);
  }

  /** Stable provider id (also the selector key); it does not change once saved. */
  @pk()
  @readonly()
  @required()
  @pattern(PROVIDER_ID_PATTERN.source)
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.providers.idLabel",
    helperText: "harness.ai.providers.idHint",
    placeholder: "acme-gateway",
    type: "text",
  })
  id!: string;

  /** Human-readable provider label. */
  @required()
  @uielement("ngx-decaf-harness-settings-item", { label: "harness.ai.providers.labelLabel", type: "text" })
  label!: string;

  /**
   * API protocol the provider speaks. A row saved before the field existed has
   * none; the service reads it as the default one.
   */
  @required()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.providers.protocolLabel",
    type: "select",
    options: PROVIDER_PROTOCOLS,
    startEmpty: false,
    translatable: false,
  })
  protocol!: ProviderProtocol;

  /** HTTPS base URL used for completions and the connection test. */
  @required()
  @uielement("ngx-decaf-harness-settings-item", {
    label: "harness.ai.providers.baseUrlLabel",
    helperText: "harness.ai.providers.baseUrlHint",
    placeholder: "https://api.example.com/v1",
    type: "text",
  })
  baseUrl!: string;

  /**
   * Key typed in the form. It exists only there and in the request that carries
   * it: the service stores it encrypted and the row keeps {@link credentialRef}.
   */
  @transient()
  // Not a `crud-field` of type password: the library asks a strong password of that one.
  @uielement("ngx-decaf-password-field", {
    label: "harness.ai.providers.apiKeyLabel",
    helperText: "harness.ai.providers.apiKeyHint",
    placeholder: "harness.ai.providers.apiKeyPlaceholder",
    autocomplete: "new-password",
  })
  apiKey?: string;

  /** Models offered by the provider. An older row holds plain ids here. */
  @required()
  @list(() => CustomProviderModel)
  // An editable list does not fit the control column of a settings row.
  @uielement("ngx-decaf-harness-providers-models", { label: "harness.ai.providers.models", fullWidth: true })
  models!: CustomProviderModel[];

  /** Default model id; always the id of one of {@link models}. */
  @required()
  defaultModel!: string;

  /** Whether the provider is registered with the selector. */
  @required()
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
  @required()
  @prop()
  createdAt!: number;

  /** Last-update timestamp in epoch milliseconds. */
  @required()
  @prop()
  updatedAt!: number;
}
