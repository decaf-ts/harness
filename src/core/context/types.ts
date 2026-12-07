import type { LlmToolDefinition } from "../llm/LlmService";

/**
 * Precedence tier of an instruction file.
 */
export type InstructionPrecedence =
  | "user-global"
  | "project-root"
  | "project-ancestor"
  | "project-cwd";

/**
 * One instruction file loaded for a turn.
 */
export interface InstructionFile {
  absolutePath: string;
  displayPath: string;
  scope: string;
  precedence: InstructionPrecedence;
  depth: number;
  candidate: number;
  content: string;
  bytes: number;
  truncated: boolean;
}

/**
 * One parsed instruction section.
 */
export interface InstructionSection {
  name: string;
  order: number;
  text: string;
  interpolate: false;
}

/**
 * Options controlling instruction-file discovery.
 */
export interface InstructionLoadOptions {
  workspaceRoot: string;
  cwd?: string;
  maxBytes?: number;
  maxSourceBytes?: number;
  projectRootMarkers?: string[];
  instructionFileCandidates?: string[];
  localInstructionFileCandidates?: string[];
  userGlobalDirectories?: string[];
  homeDir?: string;
  includeUserGlobal?: boolean;
}

/**
 * Result of loading instruction files.
 */
export interface InstructionLoadResult {
  cwd: string;
  projectRoot: string;
  files: InstructionFile[];
  sections: InstructionSection[];
  omitted: string[];
  truncated: string[];
  bytes: number;
}

/**
 * Current time context exposed to prompts.
 */
export interface TimeContext {
  sessionId: string;
  timestamp: number;
  isoTimestamp: string;
  timeZone: string;
  offsetMinutes: number;
}

/**
 * A file reference that was successfully loaded.
 */
export interface LoadedFileReference {
  reference: string;
  path: string;
  absolutePath: string;
  content: string;
  bytes: number;
  truncated: boolean;
}

/**
 * A file reference that was rejected, with the reason.
 */
export interface RejectedFileReference {
  reference: string;
  reason: string;
}

/**
 * Result of loading file references.
 */
export interface FileReferenceLoadResult {
  references: LoadedFileReference[];
  rejected: RejectedFileReference[];
  bytes: number;
}

/**
 * Options controlling file-reference loading.
 */
export interface FileReferenceLoadOptions {
  workspaceRoot: string;
  maxFileBytes?: number;
  maxFiles?: number;
  maxTotalBytes?: number;
}

/**
 * One section in a prompt snapshot.
 */
export interface PromptSnapshotSection {
  name: string;
  text: string;
  interpolate?: boolean;
}

/**
 * One context entry in a prompt snapshot.
 */
export interface PromptSnapshotContext {
  name: string;
  text: string;
  interpolate?: boolean;
}

/**
 * Immutable snapshot of a rendered prompt.
 */
export interface PromptSnapshot {
  version: 1;
  system: string;
  bytes: number;
  sections: PromptSnapshotSection[];
  contexts: PromptSnapshotContext[];
  variables: Record<string, string | undefined>;
  tools: LlmToolDefinition[];
}
