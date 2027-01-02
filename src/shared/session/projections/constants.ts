import { LLM_MODEL_CATALOG } from "../../llm/models";

export const CHARS_PER_TOKEN = 4;

export const BLOCK_OVERHEAD = 4;

export const ROLE_OVERHEAD = 4;

export const DEFAULT_CONTEXT_WINDOW = 1_048_576;

export const MODEL_CONTEXT_WINDOWS: Record<string, number> = {
  "deepseek-chat": 1_048_576,
  "deepseek-reasoner": 1_048_576,
  ...Object.fromEntries(
    LLM_MODEL_CATALOG.map((model) => [model.id, model.contextWindow])
  ),
  "deepseek-v4.1-flash": 1_048_576,
  "mock-model": 131_072,
  "gpt-5-mini": 400_000,
};
