import type {
  PromptStudioParams,
  PromptStudioSentMessage,
} from "../../shared/contracts.js";

/**
 * @description Request parameters the chosen model takes, as a frozen parameter object
 * @param {PromptStudioParams} params - the frozen prompt parameters.
 * @param {readonly string[] | undefined} supported - adapter parameters, or undefined when unknown.
 * @param {readonly string[]} [efforts] - reasoning levels the model offers; when given, a stored
 * effort outside it is not sent; undefined keeps the stored effort.
 * @param {number} [maxTemperature=2] - highest temperature the protocol sends unchanged; a stored
 * value above it is left out (the adapter would clamp it) instead of being sent as another value.
 * @return {PromptStudioParams} the parameters that may be sent.
 */
export function sendableParams(
  params: PromptStudioParams,
  supported: readonly string[] | undefined,
  efforts?: readonly string[],
  maxTemperature = 2
): PromptStudioParams {
  const takes = (name: string): boolean =>
    supported === undefined || supported.includes(name);
  const out: PromptStudioParams = {};
  if (params.maxTokens !== undefined) out.maxTokens = params.maxTokens;
  if (params.temperature !== undefined && params.temperature <= maxTemperature) {
    out.temperature = params.temperature;
  }
  if (params.topP !== undefined) out.topP = params.topP;
  if (
    params.reasoningEffort !== undefined &&
    (efforts === undefined || efforts.includes(params.reasoningEffort))
  ) {
    out.reasoningEffort = params.reasoningEffort;
  }
  if (params.stop !== undefined) out.stop = [...params.stop];
  if (params.seed !== undefined && takes("seed")) out.seed = params.seed;
  if (params.frequencyPenalty !== undefined && takes("frequencyPenalty")) {
    out.frequencyPenalty = params.frequencyPenalty;
  }
  if (params.presencePenalty !== undefined && takes("presencePenalty")) {
    out.presencePenalty = params.presencePenalty;
  }
  if (params.webSearch !== undefined && takes("webSearch")) {
    out.webSearch = { ...params.webSearch };
  }
  if (params.jsonMode !== undefined && takes("responseFormat")) {
    out.jsonMode = params.jsonMode;
  }
  return out;
}

/**
 * @description Compose the provider request of a frozen completion
 * @param {string} model - the chosen model.
 * @param {PromptStudioSentMessage[]} sent - the frozen system and user messages.
 * @param {PromptStudioParams} params - the frozen parameters.
 * @param {readonly string[] | undefined} supported - adapter parameters, or undefined when unknown.
 * @param {AbortSignal} signal - abort signal of the call.
 * @param {number} [maxTemperature=2] - highest temperature the protocol sends unchanged.
 * @return {Record<string, unknown>} the request handed to the chosen provider client.
 */
export function buildRunRequest(
  model: string,
  sent: PromptStudioSentMessage[],
  params: PromptStudioParams,
  supported: readonly string[] | undefined,
  signal: AbortSignal,
  maxTemperature = 2
): Record<string, unknown> {
  const param = sendableParams(params, supported, undefined, maxTemperature);
  const system = sent.find((entry) => entry.role === "system")?.text ?? "";
  const user = sent.find((entry) => entry.role === "user")?.text ?? "";
  return {
    model,
    ...(system.length > 0 ? { system } : {}),
    messages: [{ role: "user", content: user }],
    ...(param.maxTokens !== undefined ? { maxTokens: param.maxTokens } : {}),
    ...(param.temperature !== undefined ? { temperature: param.temperature } : {}),
    ...(param.topP !== undefined ? { topP: param.topP } : {}),
    ...(param.stop !== undefined ? { stop: param.stop } : {}),
    ...(param.reasoningEffort !== undefined
      ? { reasoning: { effort: param.reasoningEffort } }
      : {}),
    ...(param.seed !== undefined ? { seed: param.seed } : {}),
    ...(param.frequencyPenalty !== undefined
      ? { frequencyPenalty: param.frequencyPenalty }
      : {}),
    ...(param.presencePenalty !== undefined
      ? { presencePenalty: param.presencePenalty }
      : {}),
    ...(param.webSearch !== undefined ? { webSearch: param.webSearch } : {}),
    ...(param.jsonMode === true ? { responseFormat: "json" } : {}),
    signal,
  };
}

