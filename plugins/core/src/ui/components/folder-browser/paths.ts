/**
 * @module harness-core/ui/components/folder-browser/paths
 * @description Absolute folder paths of the server, whatever its system: `/home/ana`, `C:\Users\Ana` and
 * `\\server\share\docs`.
 * @summary The page may run on another system than the server, so the path itself says its kind. Nothing here
 * decides whether a folder exists or is allowed: the server does.
 */

/**
 * @description Root of an absolute path, with its separator at the end
 * @param {string} path - path given by the server or typed.
 * @return {string} `/`, `C:\` or `\\server\share\`; `""` when the path is not absolute.
 * @function folderRoot
 */
export function folderRoot(path: string): string {
  const share = /^\\\\[^\\/]+[\\/][^\\/]+/.exec(path);
  if (share) return `${share[0]}\\`;
  const drive = /^[A-Za-z]:(?=[\\/]|$)/.exec(path);
  if (drive) return `${drive[0]}\\`;
  return path.startsWith("/") ? "/" : "";
}

/** Names between the root and the folder; only a Windows path is also split at `\`. */
function folderParts(path: string): string[] {
  const root = folderRoot(path);
  return path
    .slice(root.length)
    .split(root.endsWith("\\") ? /[\\/]+/ : "/")
    .filter(Boolean);
}

function joinFolder(root: string, parts: readonly string[]): string {
  return `${root}${parts.join(root.endsWith("\\") ? "\\" : "/")}`;
}

/**
 * @description Whether nothing is above the folder
 * @param {string} path - absolute path, or `""` before the first answer.
 * @return {boolean} `true` for `/`, a drive, a network share and an empty path.
 * @function isRootFolder
 */
export function isRootFolder(path: string): boolean {
  return folderParts(path).length === 0;
}

/**
 * @description Path of a folder inside another
 * @param {string} parent - absolute path of the folder that holds it.
 * @param {string} name - name of the child folder.
 * @return {string} the absolute path of the child, with the separator of the parent.
 * @function childFolder
 */
export function childFolder(parent: string, name: string): string {
  return joinFolder(folderRoot(parent), [...folderParts(parent), name]);
}

/**
 * @description Folder that holds another
 * @param {string} path - absolute path.
 * @return {string | null} the absolute path of the parent; `null` at a root and for a path that is not absolute.
 * @function parentFolder
 */
export function parentFolder(path: string): string | null {
  const root = folderRoot(path);
  const parts = folderParts(path);
  return root && parts.length ? joinFolder(root, parts.slice(0, -1)) : null;
}

/** One step of the way to a folder. */
export interface FolderStep {
  /** Text shown: the name, the root, or `~` for the home folder of the server. */
  readonly label: string;
  /** Absolute path of the step. */
  readonly path: string;
}

/**
 * @description The way from the root, or from the home folder of the server, to a folder
 * @param {string} path - absolute path.
 * @param {string | null} home - home folder of the server, drawn as `~`; `null` when it is not known.
 * @return {FolderStep[]} the steps, the folder itself last; none for an empty path.
 * @function folderSteps
 */
export function folderSteps(path: string, home: string | null): FolderStep[] {
  if (!path) return [];
  const parts = folderParts(path);
  const homeParts = home && folderRoot(home) === folderRoot(path) ? folderParts(home) : null;
  const underHome = !!homeParts?.length && homeParts.every((part, index) => part === parts[index]);
  const steps: FolderStep[] = [
    underHome && home ? { label: "~", path: home } : { label: folderRoot(path), path: folderRoot(path) },
  ];
  for (const name of underHome ? parts.slice(homeParts.length) : parts) {
    steps.push({ label: name, path: childFolder(steps[steps.length - 1].path, name) });
  }
  return steps;
}
