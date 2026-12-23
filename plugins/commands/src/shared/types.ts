/**
 * @description Wire types of the custom command files
 * @summary Shared by the store, the REST controller, the settings screen and
 * the chat. No `node:*` import is allowed here.
 */

/** Stable failure codes; the screen owns the prose. */
export type CustomCommandErrorCode =
  | "badRequest"
  | "unknownProject"
  | "scopeRequired"
  | "notFound"
  | "pathOutsideAllowed"
  | "readOnly"
  | "nameTaken"
  | "invalidName"
  | "emptyPrompt"
  | "operationFailed"
  | "registrationFailed"
  | "projectScopeMismatch"
  | "commandFileUnreadable"
  | "tooLarge"
  | "changedOnDisk";

/** A failure as the server reports it. */
export interface CustomCommandError {
  readonly code: CustomCommandErrorCode | string;
  readonly params: Readonly<Record<string, string | number>>;
}

/** Envelope of every custom command route. */
export type CustomCommandResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: CustomCommandError };

/** Where a command file lives; both scopes of one name are usable. */
export type CustomCommandScope = "global" | "project";

/**
 * How the file got into its folder: written by the harness (`created`, the only
 * one it edits or deletes), imported (`copy`, `symlink`) or put there by hand
 * (`file`).
 */
export type CustomCommandOrigin = "created" | "copy" | "symlink" | "file";

/**
 * One listable command row. `id` is `global:<name>` or
 * `project:<workspaceId>:<name>`.
 */
export interface CustomCommandRow {
  readonly id: string;
  readonly name: string;
  readonly scope: CustomCommandScope;
  readonly origin: CustomCommandOrigin;
  /** Harness an imported file came from, when known. */
  readonly harness?: CustomCommandHarness;
  readonly description: string;
  readonly argumentHint: string;
  readonly enabled: boolean;
  /** Subfolder label the file was found under, never part of the name. */
  readonly group?: string;
  /** A built-in command owns the name, so this one never runs. */
  readonly reserved?: boolean;
  /** Set when another contributed command owns the name. */
  readonly registrationError?: CustomCommandError;
}

/** A scanned file left out of the list. */
export interface CustomCommandDiagnostic {
  readonly path: string;
  readonly code:
    | "empty"
    | "tooLarge"
    | "invalidName"
    | "unreadable"
    | "duplicate"
    | "outsideWorkspace";
}

/** Rows and diagnostics of one scope. */
export interface CustomCommandList {
  readonly commands: readonly CustomCommandRow[];
  readonly diagnostics: readonly CustomCommandDiagnostic[];
}

/** One created command opened in the form. */
export interface CustomCommandDetail {
  readonly id: string;
  readonly name: string;
  readonly scope: CustomCommandScope;
  readonly description: string;
  readonly argumentHint: string;
  readonly prompt: string;
}

/** The file of one listed command, for the preview. */
export interface CustomCommandSource {
  readonly id: string;
  readonly path: string;
  readonly content: string;
}

/** Fields of a new command. */
export interface CustomCommandCreate {
  readonly scope: CustomCommandScope;
  readonly project?: string;
  readonly name: string;
  readonly description?: string;
  readonly argumentHint?: string;
  readonly prompt: string;
}

/** Fields of an edit of a created command. */
export interface CustomCommandUpdate {
  readonly id: string;
  readonly description?: string;
  readonly argumentHint?: string;
  readonly prompt?: string;
}

/** A workspace offered as a project scope. */
export interface CustomCommandProject {
  readonly id: string;
  readonly name: string;
  readonly root: string;
}

/** Harnesses the importer reads. */
export type CustomCommandHarness = "claude-code" | "codex" | "opencode";

/** How an import writes the target file. */
export type CustomCommandImportMode = "copy" | "symlink";

/** One file found by the import scan. */
export interface CustomCommandImportCandidate {
  readonly path: string;
  readonly name: string;
  readonly description: string;
  readonly argumentHint: string;
  readonly importable: boolean;
  readonly skipReason?:
    | "sameNameExists"
    | "invalidName"
    | "duplicateInBatch"
    | "tooLarge";
}

/** Scan result of one harness. */
export interface CustomCommandHarnessScan {
  readonly id: CustomCommandHarness;
  readonly installed: boolean;
  readonly candidates: readonly CustomCommandImportCandidate[];
}

/** Outcome of one imported file. */
export interface CustomCommandImportResult {
  readonly path: string;
  readonly name: string;
  readonly status: "imported" | "skipped" | "failed";
  readonly reason?: CustomCommandError;
}

/** The model-visible prompt of one `/name args` line. */
export interface CustomCommandExpansion {
  readonly name: string;
  readonly prompt: string;
}
