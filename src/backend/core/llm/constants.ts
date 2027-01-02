/**
 * @description EventBus channel carrying every streamed {@link LlmStreamChunk}
 * @summary {@link BaseLlmService.stream} dispatches each chunk on this channel
 * after invoking the caller's handler, so live consumers can observe the same
 * stream without being the handler.
 * @const LLM_STREAM_CHANNEL
 * @category Llm
 */
export const LLM_STREAM_CHANNEL = "llm/stream";

/**
 * @description Address of the offline mock provider
 * @summary A synthetic URL that is never dialed.
 * @const MOCK_LLM_BASE_URL
 * @category Llm
 */
export const MOCK_LLM_BASE_URL = "mock://llm";

/**
 * @description Model id of the offline mock provider when none is configured
 * @const MOCK_LLM_MODEL
 * @category Llm
 */
export const MOCK_LLM_MODEL = "mock-model";

/**
 * @description Default request timeout in milliseconds (60 000)
 * @summary Applied by {@link resolveLlmConfig} and by
 * {@link ChatCompletionsClient.stream} to abort a stalled HTTP request.
 * @const DEFAULT_LLM_TIMEOUT_MS
 * @category Llm
 */
export const DEFAULT_LLM_TIMEOUT_MS = 60_000;

/**
 * @description Default OpenAI-compatible chat completions path
 * @summary Appended to the provider base URL when `chatPath` is not configured.
 * @const DEFAULT_CHAT_PATH
 * @category Llm
 */
export const DEFAULT_CHAT_PATH = "/chat/completions";

/**
 * @description Default fill-in-the-middle path
 * @summary Appended to the provider base URL for requests carrying a
 * {@link LlmFimRequest} when `fimPath` is not configured.
 * @const DEFAULT_FIM_PATH
 * @category Llm
 */
export const DEFAULT_FIM_PATH = "/beta/completions";
