/**
 * @module harness-providers/shared/protocols
 * @description The API protocols a provider can speak.
 */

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
