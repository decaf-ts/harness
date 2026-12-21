/**
 * @module harness-open-with/backend/linux.desktop
 * @description Linux desktop-entry discovery and Exec field-code expansion.
 * @summary Reads `[Desktop Entry]` files from the XDG user/system application
 * directories, the flatpak export directories, the snap desktop directory and
 * the JetBrains Toolbox directories; skips hidden, no-display and unresolved
 * `TryExec` entries; lets the user data directory win over system duplicates;
 * classifies entries by `Categories` and the `inode/directory` mime default;
 * and resolves each entry's own `Icon=` through the icon theme and pixmap
 * search paths.
 */
import { join } from "node:path";
import type {
  DiscoveredApp,
  ResolvedDiscoveryProbes,
} from "./discovery.js";
import { sanitizeOpenWithId } from "./discovery.js";
import type { OpenWithKind } from "../shared/contracts.js";

/** Parsed fields of one `[Desktop Entry]` group. */
export interface DesktopEntryFields {
  readonly type: string;
  readonly name: string;
  readonly icon: string | null;
  readonly categories: readonly string[];
  readonly exec: string;
  readonly terminal: boolean;
  readonly tryExec: string | null;
  readonly hidden: boolean;
  readonly noDisplay: boolean;
}

/** Parse the `[Desktop Entry]` group of a desktop file. */
function parseDesktopFields(content: string): DesktopEntryFields | null {
  let inMain = false;
  const values: Record<string, string> = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("[") && line.endsWith("]")) {
      if (inMain) break;
      inMain = line === "[Desktop Entry]";
      continue;
    }
    if (!inMain) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    const value = line.slice(index + 1).trim();
    // Ignore localized keys such as Name[pt]; the plain key wins.
    if (key.includes("[")) continue;
    if (!(key in values)) values[key] = value;
  }
  if (!inMain && !values["Type"] && !values["Name"]) return null;
  const categories = (values["Categories"] ?? "")
    .split(";")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return {
    type: values["Type"] ?? "",
    name: values["Name"] ?? "",
    icon: values["Icon"] && values["Icon"].length ? values["Icon"] : null,
    categories,
    exec: values["Exec"] ?? "",
    terminal: values["Terminal"] === "true",
    tryExec: values["TryExec"] && values["TryExec"].length ? values["TryExec"] : null,
    hidden: values["Hidden"] === "true",
    noDisplay: values["NoDisplay"] === "true",
  };
}

/** @description Parse the main group of a desktop entry; `null` when absent. */
export function parseDesktopEntry(content: string): DesktopEntryFields | null {
  return parseDesktopFields(content);
}

function xdgDataHome(probes: ResolvedDiscoveryProbes): string {
  const configured = probes.env["XDG_DATA_HOME"];
  return configured && configured.length
    ? configured
    : join(probes.homeDir, ".local", "share");
}

function xdgConfigHome(probes: ResolvedDiscoveryProbes): string {
  const configured = probes.env["XDG_CONFIG_HOME"];
  return configured && configured.length
    ? configured
    : join(probes.homeDir, ".config");
}

function xdgDataDirs(probes: ResolvedDiscoveryProbes): string[] {
  const configured = probes.env["XDG_DATA_DIRS"];
  const raw =
    configured && configured.trim().length
      ? configured.split(":")
      : ["/usr/local/share", "/usr/share"];
  return raw.map((entry) => entry.trim()).filter(Boolean);
}

/** Priority-ordered desktop-entry directories (user first). */
export function linuxApplicationDirs(probes: ResolvedDiscoveryProbes): string[] {
  const dataHome = xdgDataHome(probes);
  const dirs = [
    join(dataHome, "applications"),
    join(dataHome, "flatpak", "exports", "share", "applications"),
    "/var/lib/flatpak/exports/share/applications",
    "/var/lib/snapd/desktop/applications",
    ...xdgDataDirs(probes).map((dir) => join(dir, "applications")),
  ];
  return [...new Set(dirs)];
}

/** JetBrains Toolbox directories scanned recursively for desktop entries. */
export function jetbrainsToolboxDirs(
  probes: ResolvedDiscoveryProbes
): string[] {
  return [
    join(xdgDataHome(probes), "JetBrains", "Toolbox"),
    join(probes.homeDir, ".local", "share", "JetBrains", "Toolbox"),
  ].filter((dir, index, all) => all.indexOf(dir) === index);
}

async function desktopFilesUnder(
  probes: ResolvedDiscoveryProbes,
  root: string
): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string, prefix: string): Promise<void> => {
    const entries = await probes.fs.listDir(dir);
    for (const name of [...entries].sort()) {
      const full = join(dir, name);
      if (await probes.fs.isDirectory(full)) {
        await walk(full, prefix ? `${prefix}/${name}` : name);
      } else {
        out.push(prefix ? `${prefix}/${name}` : name);
      }
    }
  };
  await walk(root, "");
  return out;
}

/** Read the default `inode/directory` desktop id from mimeapps.list files. */
async function defaultDirectoryHandler(
  probes: ResolvedDiscoveryProbes
): Promise<string | null> {
  const dataHome = xdgDataHome(probes);
  const files = [
    join(xdgConfigHome(probes), "mimeapps.list"),
    join(dataHome, "applications", "mimeapps.list"),
    ...xdgDataDirs(probes).map((dir) =>
      join(dir, "applications", "mimeapps.list")
    ),
    "/etc/xdg/mimeapps.list",
    join(dataHome, "flatpak", "exports", "share", "applications", "mimeapps.list"),
    "/var/lib/flatpak/exports/share/applications/mimeapps.list",
  ];
  for (const file of files) {
    const content = await probes.fs.readTextFile(file);
    if (!content) continue;
    let inDefaults = false;
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;
      if (line.startsWith("[") && line.endsWith("]")) {
        inDefaults = line === "[Default Applications]";
        continue;
      }
      if (!inDefaults) continue;
      const index = line.indexOf("=");
      if (index <= 0) continue;
      if (line.slice(0, index).trim() !== "inode/directory") continue;
      const first = line
        .slice(index + 1)
        .split(";")
        .map((entry) => entry.trim())
        .find(Boolean);
      if (first) return first.toLowerCase();
    }
  }
  return null;
}

/** Candidate paths where a desktop `Icon=` value may resolve. */
function linuxIconCandidates(
  icon: string,
  probes: ResolvedDiscoveryProbes
): string[] {
  if (!icon) return [];
  const extensions = ["png", "svg", "ico"];
  if (icon.startsWith("/")) {
    if (/\.(png|svg|ico)$/i.test(icon)) return [icon];
    return extensions.map((ext) => `${icon}.${ext}`);
  }
  const dataHome = xdgDataHome(probes);
  const roots = [
    join(dataHome, "icons"),
    join(probes.homeDir, ".icons"),
    ...xdgDataDirs(probes).map((dir) => join(dir, "icons")),
    join(dataHome, "flatpak", "exports", "share", "icons"),
    "/var/lib/flatpak/exports/share/icons",
    "/var/lib/snapd/desktop/icons",
  ];
  const pixmapDirs = [
    join(dataHome, "pixmaps"),
    ...xdgDataDirs(probes).map((dir) => join(dir, "pixmaps")),
  ];
  const candidates: string[] = [];
  for (const root of roots) {
    for (const ext of extensions) {
      candidates.push(join(root, `${icon}.${ext}`));
    }
    for (const size of [256, 128, 64, 48, 32]) {
      candidates.push(
        join(root, "hicolor", `${size}x${size}`, "apps", `${icon}.png`)
      );
    }
    candidates.push(
      join(root, "hicolor", "scalable", "apps", `${icon}.svg`)
    );
    candidates.push(
      join(root, "hicolor", "symbolic", "apps", `${icon}-symbolic.svg`)
    );
  }
  for (const dir of pixmapDirs) {
    for (const ext of extensions) {
      candidates.push(join(dir, `${icon}.${ext}`));
    }
  }
  return candidates;
}

/**
 * @description Resolve a Linux desktop `Icon=` value to an existing file
 * @param {string | null} icon - absolute path or icon theme name.
 * @param {ResolvedDiscoveryProbes} probes - filesystem probes.
 * @return {Promise<string | null>} the resolved icon path, or `null`.
 * @function resolveLinuxIconPath
 */
export async function resolveLinuxIconPath(
  icon: string | null,
  probes: ResolvedDiscoveryProbes
): Promise<string | null> {
  if (!icon) return null;
  for (const candidate of linuxIconCandidates(icon, probes)) {
    if (await probes.fs.isFile(candidate)) return candidate;
  }
  return null;
}

function classifyDesktopEntry(
  fields: DesktopEntryFields,
  desktopFileName: string,
  handler: string | null
): OpenWithKind | null {
  const categories = new Set(fields.categories);
  if (categories.has("TerminalEmulator")) return "terminal";
  const fileName = desktopFileName.toLowerCase();
  if (
    categories.has("FileManager") ||
    (handler !== null &&
      (fileName === handler || fileName.endsWith(`-${handler}`)))
  ) {
    return "file-manager";
  }
  if (
    categories.has("Development") ||
    categories.has("IDE") ||
    categories.has("TextEditor")
  ) {
    return "editor";
  }
  return null;
}

/**
 * @description Tokenize a desktop `Exec=` line
 * @summary Splits on whitespace while honoring double quotes and backslash
 * escapes, matching the desktop-entry Exec quoting rules.
 * @param {string} exec - raw `Exec=` value.
 * @return {string[]} argument tokens before field-code expansion.
 * @function tokenizeDesktopExec
 */
export function tokenizeDesktopExec(exec: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let quoted = false;
  let hasContent = false;
  for (let index = 0; index < exec.length; index += 1) {
    const char = exec[index];
    if (char === "\\" && index + 1 < exec.length) {
      if (exec[index + 1] === "\n") continue;
      current += exec[index + 1];
      index += 1;
      hasContent = true;
      continue;
    }
    if (char === '"') {
      quoted = !quoted;
      hasContent = true;
      continue;
    }
    if (!quoted && /\s/.test(char)) {
      if (current.length || hasContent) {
        tokens.push(current);
        current = "";
        hasContent = false;
      }
      continue;
    }
    current += char;
    hasContent = true;
  }
  if (current.length || hasContent) tokens.push(current);
  return tokens;
}

/**
 * @description Expand desktop `Exec=` field codes for one workspace folder
 * @summary Replaces `%f`, `%F`, `%u` and `%U` with the workspace folder path,
 * expands `%c` to the display name and `%k` to the desktop file path, removes
 * `%i` and the deprecated `%d`, `%D`, `%n`, `%N`, `%v`, `%m` codes, and turns
 * `%%` into a literal percent sign. An Exec line without any file/URL field
 * code receives the workspace folder as a trailing argument (unless
 * `appendPath` is `false`) so the launched application still opens the folder.
 * @param {string} exec - raw `Exec=` value.
 * @param {Object} context - expansion context.
 * @param {string} context.workspacePath - folder path substituted for file codes.
 * @param {string} [context.name] - display name for `%c`.
 * @param {string} [context.desktopPath] - desktop file path for `%k`.
 * @return {string[]} the expanded argv.
 * @function expandDesktopExec
 */
export function expandDesktopExec(
  exec: string,
  context: {
    workspacePath: string;
    name?: string;
    desktopPath?: string;
    appendPath?: boolean;
  }
): string[] {
  let sawFileCode = false;
  const expanded: string[] = [];
  for (const token of tokenizeDesktopExec(exec)) {
    let out = "";
    for (let index = 0; index < token.length; index += 1) {
      const char = token[index];
      if (char !== "%" || index + 1 >= token.length) {
        out += char;
        continue;
      }
      const code = token[index + 1];
      index += 1;
      switch (code) {
        case "%":
          out += "%";
          break;
        case "f":
        case "F":
        case "u":
        case "U":
          sawFileCode = true;
          out += context.workspacePath;
          break;
        case "c":
          out += context.name ?? "";
          break;
        case "k":
          out += context.desktopPath ?? "";
          break;
        case "i":
        case "d":
        case "D":
        case "n":
        case "N":
        case "v":
        case "m":
          break;
        default:
          break;
      }
    }
    if (out.length > 0) expanded.push(out);
  }
  if (!sawFileCode && context.appendPath !== false) {
    expanded.push(context.workspacePath);
  }
  return expanded;
}

/**
 * @description Discover installed Linux applications from desktop entries
 * @param {ResolvedDiscoveryProbes} probes - resolved discovery seams.
 * @return {Promise<DiscoveredApp[]>} discovered applications (unordered).
 * @function discoverLinuxApps
 */
export async function discoverLinuxApps(
  probes: ResolvedDiscoveryProbes
): Promise<DiscoveredApp[]> {
  const handler = await defaultDirectoryHandler(probes);
  const seen = new Set<string>();
  const out: DiscoveredApp[] = [];

  const consider = async (
    desktopFile: string,
    relativeName: string,
    idSource: string
  ): Promise<void> => {
    const id = sanitizeOpenWithId(idSource);
    if (seen.has(id)) return;
    seen.add(id);
    const content = await probes.fs.readTextFile(desktopFile);
    if (!content) return;
    const fields = parseDesktopFields(content);
    if (!fields) return;
    if (fields.type !== "Application") return;
    if (fields.hidden || fields.noDisplay) return;
    if (!fields.name || !fields.exec) return;
    if (fields.tryExec) {
      const resolved = await probes.resolveExecutable(fields.tryExec);
      if (!resolved) return;
    }
    const baseName = relativeName.split("/").pop() ?? relativeName;
    const kind = classifyDesktopEntry(fields, baseName, handler);
    if (!kind) return;
    const iconPath = await resolveLinuxIconPath(fields.icon, probes);
    out.push({
      id,
      name: fields.name,
      kind,
      iconPath,
      launch: {
        kind: "linux-desktop",
        exec: fields.exec,
        terminal: fields.terminal,
        desktopPath: desktopFile,
        icon: fields.icon,
      },
    });
  };

  for (const dir of linuxApplicationDirs(probes)) {
    const files = await desktopFilesUnder(probes, dir);
    for (const relative of files) {
      if (!relative.toLowerCase().endsWith(".desktop")) continue;
      await consider(
        join(dir, relative),
        relative,
        relative.replace(/[\\/]/g, "-")
      );
    }
  }
  for (const dir of jetbrainsToolboxDirs(probes)) {
    const files = await desktopFilesUnder(probes, dir);
    for (const relative of files) {
      if (!relative.toLowerCase().endsWith(".desktop")) continue;
      const base = relative.split("/").pop() ?? relative;
      await consider(join(dir, relative), base, base);
    }
  }
  return out;
}
