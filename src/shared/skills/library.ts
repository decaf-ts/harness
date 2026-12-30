/**
 * @module shared/skills/library
 * @description Contracts of the Settings > Skills page: the global skills folder
 * and the import from other agents' skill folders.
 */
import type { SkillPreferences } from "../settings/skill-preferences";

/** Agent whose skill folder can be imported. */
export type SkillImportHarness = "claude-code" | "codex" | "opencode";

/** How an imported skill lands in the global folder. */
export type SkillImportMode = "copy" | "symlink";

/** Why a row has a problem: the linked source is gone, or the name is not kebab-case. */
export type SkillLibraryProblem = "source-missing" | "invalid-name";

/** One skill of the global folder. */
export interface SkillLibraryRow {
  /** Skill name, the key of `excludedSkills`. */
  name: string;
  /** Entry name inside the global folder; empty for a switched-off skill kept elsewhere. */
  dir: string;
  description: string;
  /** False when the name is listed in `excludedSkills`. */
  enabled: boolean;
  /** Absolute path of the skill file, empty when unknown. */
  path: string;
  /** Raw skill file, shown by the preview. */
  content: string;
  error?: SkillLibraryProblem;
  /** The entry is a link: deleting it removes only the link. */
  linked?: boolean;
}

/** One skill folder found under another agent's skills directory. */
export interface SkillImportCandidate {
  /** Absolute source folder, also the selection key. */
  path: string;
  /** Kebab folder name the import uses. */
  name: string;
  description: string;
  importable: boolean;
  skipReason?: "sameNameExists" | "duplicateInBatch";
}

/** Candidates of one agent. */
export interface SkillImportScan {
  id: SkillImportHarness;
  /** Source directory, absolute. */
  dir: string;
  installed: boolean;
  candidates: SkillImportCandidate[];
}

/** One folder to import. */
export interface SkillImportSelection {
  path: string;
  harnessId?: SkillImportHarness;
}

/** Outcome of one selection. */
export interface SkillImportResult {
  path: string;
  name: string;
  status: "imported" | "skipped" | "failed";
  reason?: "nameTaken" | "pathOutsideAllowed" | "operationFailed";
}

/** Server calls of the Settings > Skills page. */
export interface SkillLibraryTransport {
  skillLibrary(): Promise<SkillLibraryRow[]>;
  refreshSkillLibrary(): Promise<SkillLibraryRow[]>;
  consolidateSkillLibrary(): Promise<SkillLibraryRow[]>;
  scanSkillImports(): Promise<SkillImportScan[]>;
  importSkills(
    mode: SkillImportMode,
    selections: SkillImportSelection[]
  ): Promise<{ results: SkillImportResult[]; rows: SkillLibraryRow[] }>;
  /** Remove one skill of the global folder, by its entry name. */
  deleteSkill(dir: string): Promise<SkillLibraryRow[]>;
  /** Stored `skills` preferences. */
  skillPreferences(): Promise<SkillPreferences>;
  saveSkillPreferences(preferences: SkillPreferences): Promise<void>;
}
