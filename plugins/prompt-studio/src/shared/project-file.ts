/**
 * @module harness-prompt-studio/shared/project-file
 * @description Literal shape of the Prompt Studio project file (door 1 of spec 6) shared by the
 * export and the import of a project.
 * @summary A project file is JSON `{ format: "prompt-studio", version: 1, variables, datasets,
 * prompts }`, carrying each dataset with its items and versions and each prompt with its blocks,
 * variants, versions, texts and evaluators. Completions join the file only when asked. The file
 * never holds a cost row, an API key, a token or a provider address.
 */
import type {
  PromptStudioCompletionView,
  PromptStudioMessage,
  PromptStudioParams,
  PromptStudioVariables,
} from "./contracts.js";

/** Value of `format` of a Prompt Studio project file. */
export const PROMPT_STUDIO_FILE_FORMAT = "prompt-studio";

/** Version of the project file this build reads and writes. */
export const PROMPT_STUDIO_FILE_VERSION = 1;

/** Largest project file, in bytes (20 MB), for both export and import. */
export const PROMPT_STUDIO_FILE_MAX_BYTES = 20 * 1024 * 1024;

/** Largest number of completions one completions export may select. */
export const PROMPT_STUDIO_COMPLETIONS_EXPORT_MAX = 10000;

/** One stored version row of a variant, item or evaluator, with its file id for remapping. */
export interface PromptStudioFileVersion {
  /** Id the version had in the source installation; the import gives it a new one. */
  id?: string;
  number: number;
  body: string;
  usedAt?: number;
  createdAt?: number;
  updatedAt?: number;
}

/** One item of a dataset in a project file. */
export interface PromptStudioFileItem {
  id: string;
  name?: string;
  order: number;
  createdAt?: number;
  updatedAt?: number;
  /** Every version of the item's text, oldest first. */
  versions: PromptStudioFileVersion[];
}

/** One dataset of a project in a project file. */
export interface PromptStudioFileDataset {
  id: string;
  name: string;
  prefix: string;
  suffix: string;
  createdAt?: number;
  updatedAt?: number;
  items: PromptStudioFileItem[];
}

/** One evaluator of a prompt in a project file. */
export interface PromptStudioFileEvaluator {
  id: string;
  name: string;
  description: string;
  kind: string;
  enabled: boolean;
  order: number;
  createdAt?: number;
  updatedAt?: number;
  /** Parsed configuration of the head version. */
  config?: unknown;
  /** Configuration versions, oldest first; absent means one version of `config`. */
  versions?: PromptStudioFileVersion[];
}

/** One prompt of a project in a project file. */
export interface PromptStudioFilePrompt {
  id: string;
  name: string;
  notes?: string;
  provider?: string;
  model?: string;
  params: PromptStudioParams;
  variables: PromptStudioVariables;
  /** Messages with their blocks and variants, keeping the block and variant ids of the file. */
  messages: PromptStudioMessage[];
  /** Latest text by variant id. */
  texts: Record<string, string>;
  /** Head version number by variant id. */
  versions: Record<string, number>;
  /** Every version of each variant text, oldest first, by variant id. */
  variantVersions?: Record<string, PromptStudioFileVersion[]>;
  createdAt?: number;
  updatedAt?: number;
  evaluators: PromptStudioFileEvaluator[];
}

/** One frozen completion of a prompt in a project file. */
export type PromptStudioFileCompletion = Omit<PromptStudioCompletionView, "projectId">;

/** JSON shape of a Prompt Studio project file. */
export interface PromptStudioProjectFile {
  format: typeof PROMPT_STUDIO_FILE_FORMAT;
  version: number;
  variables: PromptStudioVariables;
  datasets: PromptStudioFileDataset[];
  prompts: PromptStudioFilePrompt[];
  /** Present only when the export included completions. */
  completions?: PromptStudioFileCompletion[];
}
