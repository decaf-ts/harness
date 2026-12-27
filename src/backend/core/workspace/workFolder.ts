/**
 * @module workspace/workFolder
 * @description The one owner of the work folder of a workspace
 * @summary Resolves `WorkspaceSettings.workFolder` (a relative path inside the
 * workspace, default `workdocs/ai`) into the absolute folder the AI is told
 * about in the prompt, the folder whose skills are discovered and the folder
 * that is created only when the AI first writes there. Every reader goes
 * through {@link resolveWorkFolder}, so the setting has one effect and one
 * place that validates the stored value again before it reaches a path.
 */
import { join, resolve } from "node:path";
import { Service, type MaybeContextualArg } from "@decaf-ts/core";

/**
 * @description Default relative work folder of a workspace
 * @summary Mirrors `DEFAULT_WORKSPACE_SETTINGS.workFolder` of the workspaces
 * plugin, used when the settings row cannot be read (the plugin is off or a
 * test wires no service).
 * @const DEFAULT_WORK_FOLDER
 * @category Workspace
 */
export const DEFAULT_WORK_FOLDER = "workdocs/ai";

/**
 * @description Event channel published when the workspace settings are saved
 * @summary The workspaces plugin dispatches `{ fields }` on `"workspace/settings"`
 * after a save that changed the work folder, so skill discovery resolves the
 * new root without a restart.
 * @const WORKSPACE_SETTINGS_CHANNEL
 * @category Workspace
 */
export const WORKSPACE_SETTINGS_CHANNEL = "workspace/settings";

/**
 * @description The resolved work folder of one workspace
 * @property {string} relative - the normalised relative path, POSIX separators.
 * @property {string} absolute - the absolute folder inside the workspace.
 * @interface WorkFolderLocation
 * @category Workspace
 */
export interface WorkFolderLocation {
  readonly relative: string;
  readonly absolute: string;
}

interface WorkspaceSettingsReader {
  get(...args: MaybeContextualArg<any>[]): Promise<{ workFolder?: unknown }>;
}

interface WorkspaceLister {
  list(...args: MaybeContextualArg<any>[]): Promise<Array<{ path?: string }>>;
}

/**
 * @description Normalise a stored work folder value into a safe relative path
 * @summary Accepts a relative POSIX path inside the workspace (backslashes
 * become slashes). An empty, missing or invalid value (absolute, drive
 * prefix, `.`, `..`, empty segment) falls back to
 * {@link DEFAULT_WORK_FOLDER}, so a corrupt row never reaches a path outside
 * the workspace.
 * @param {unknown} value - stored work folder value.
 * @return {string} the normalised relative path.
 * @function normalizeWorkFolderSetting
 * @category Workspace
 */
export function normalizeWorkFolderSetting(value: unknown): string {
  if (typeof value !== "string") return DEFAULT_WORK_FOLDER;
  const trimmed = value.trim();
  if (!trimmed) return DEFAULT_WORK_FOLDER;
  const normalized = trimmed.replace(/\\/g, "/");
  if (normalized.startsWith("/") || /^[A-Za-z]:/.test(normalized)) {
    return DEFAULT_WORK_FOLDER;
  }
  const segments = normalized.split("/");
  if (segments.some((segment) => !segment || segment === "." || segment === "..")) {
    return DEFAULT_WORK_FOLDER;
  }
  return segments.join("/");
}

/**
 * @description Resolve the work folder of a workspace from the stored setting
 * @summary Reads `workFolder` from `harness-workspace-settings` (when the
 * service is registered), normalises it and joins it under `workspaceRoot`.
 * A missing or unreadable settings service uses {@link DEFAULT_WORK_FOLDER}.
 * @param {string} workspaceRoot - absolute root of the workspace.
 * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
 * @return {Promise<WorkFolderLocation>} the relative and absolute work folder.
 * @function resolveWorkFolder
 * @category Workspace
 */
export async function resolveWorkFolder(
  workspaceRoot: string,
  ...args: MaybeContextualArg<any>[]
): Promise<WorkFolderLocation> {
  let stored: unknown;
  try {
    const settings = Service.get<WorkspaceSettingsReader & Service>(
      "harness-workspace-settings"
    );
    stored = (await settings.get(...args))?.workFolder;
  } catch {
    stored = undefined;
  }
  const relative = normalizeWorkFolderSetting(stored);
  return {
    relative,
    absolute: join(resolve(workspaceRoot), ...relative.split("/")),
  };
}

/**
 * @description The line the prompt gives the model about the work folder
 * @summary Names the absolute folder and says it holds documents, plans and
 * specs, is relative to the workspace root, and is created on the first write.
 * @param {WorkFolderLocation} location - resolved work folder.
 * @return {string} the prompt line.
 * @function workFolderPromptLine
 * @category Workspace
 */
export function workFolderPromptLine(location: WorkFolderLocation): string {
  return `Work folder: ${location.absolute} (relative to the workspace root: ${location.relative}; read and write project documents, plans and specs there; created when you first write to it)`;
}

/**
 * @description Resolve every workspace root used for work-folder skills
 * @summary Combines the extra roots given by the caller (the server workspace
 * root) with the registered workspaces and resolves each work folder.
 * @param {readonly string[]} [extraRoots] - roots added before the registry.
 * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
 * @return {Promise<string[]>} absolute work folder paths, without repeats.
 * @function workFolderPaths
 * @category Workspace
 */
export async function workFolderPaths(
  extraRoots: readonly string[] = [],
  ...args: MaybeContextualArg<any>[]
): Promise<string[]> {
  const roots: string[] = [];
  const add = (root: unknown): void => {
    if (typeof root !== "string" || !root.trim()) return;
    const absolute = resolve(root);
    if (!roots.includes(absolute)) roots.push(absolute);
  };
  for (const root of extraRoots) add(root);
  try {
    const registry = Service.get<WorkspaceLister & Service>(
      "harness-workspace-registry"
    );
    for (const view of await registry.list(...args)) add(view?.path);
  } catch {
    // No registry: the extra roots are the whole list.
  }
  const folders: string[] = [];
  for (const root of roots) {
    const location = await resolveWorkFolder(root, ...args);
    if (!folders.includes(location.absolute)) folders.push(location.absolute);
  }
  return folders;
}

/**
 * @description Resolve the project skill roots of every work folder
 * @summary `<workspace>/<workFolder>/skills` per workspace, discovered in the
 * `project` skill layer like `<workspace>/.harness/skills`.
 * @param {readonly string[]} [extraRoots] - roots added before the registry.
 * @param {...MaybeContextualArg<any>} args - trailing contextual arguments.
 * @return {Promise<string[]>} absolute skill root paths, without repeats.
 * @function workFolderSkillRoots
 * @category Workspace
 */
export async function workFolderSkillRoots(
  extraRoots: readonly string[] = [],
  ...args: MaybeContextualArg<any>[]
): Promise<string[]> {
  return (await workFolderPaths(extraRoots, ...args)).map((folder) =>
    join(folder, "skills")
  );
}
