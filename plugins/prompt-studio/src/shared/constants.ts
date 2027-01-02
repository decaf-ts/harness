/** Table names of the stored Prompt Studio records. */
export const PROMPT_STUDIO_TABLES = {
  projects: "harness_prompt_studio_projects",
  prompts: "harness_prompt_studio_prompts",
  datasets: "harness_prompt_studio_datasets",
  items: "harness_prompt_studio_items",
  versions: "harness_prompt_studio_versions",
  completions: "harness_prompt_studio_completions",
  evaluators: "harness_prompt_studio_evaluators",
} as const;

/** Update source name of Prompt Studio; the item is a prompt id. */
export const PROMPT_STUDIO_UPDATES = "PromptStudio";

/** Service keys of the plugin. */
export const PROMPT_STUDIO_SERVICE = "harness-prompt-studio";
export const PROMPT_STUDIO_RUNS_SERVICE = "harness-prompt-studio-runs";
export const PROMPT_STUDIO_CODE_RUNNER_SERVICE = "harness-code-evaluator-runner";

/** Limits of Prompt Studio. */
export const PROMPT_STUDIO_LIMITS = {
  nameMax: 200,
  completionsPage: 20,
  completionsPageMax: 100,
  maxStop: 4,
  maxRequests: null,
  datasetItemsMax: 500,
  itemTextMax: 200000,
} as const;
