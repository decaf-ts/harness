/**
 * @module harness-open-in-app/backend/windows.apps
 * @description Windows Start Menu shortcut and `App Paths` application discovery.
 * @summary Enumerates `.lnk` shortcuts under the per-user and all-users Start
 * Menu Programs folders and the `App Paths` registry entries exposed by the
 * probe, derives the display name and target executable, and classifies editors
 * and terminals from the name and executable.
 */
import { join } from "node:path";
import type {
  DiscoveredApp,
  ResolvedDiscoveryProbes,
} from "./discovery.js";
import { sanitizeOpenInAppId } from "./discovery.js";
import type { OpenInAppKind } from "../shared/contracts.js";

function decodeTarget(bytes: Uint8Array): string {
  const latin = Buffer.from(bytes).toString("latin1");
  const utf16 = Buffer.from(bytes).toString("utf16le");
  return `${latin}\n${utf16}`;
}

function parseShortcutTarget(content: string): string | null {
  const match = /[A-Za-z]:\\[^\r\n\0"]*?\.exe/i.exec(content);
  return match ? match[0] : null;
}

function classifyWindowsApp(
  name: string,
  executable: string
): OpenInAppKind | null {
  const exeBase = executable.split(/[\\/]/).pop() ?? executable;
  const hint = `${name} ${exeBase}`.toLowerCase();
  if (
    /terminal|\bwt\.exe\b|powershell|cmd\.exe|mintty|alacritty|wezterm|hyper\b/.test(
      hint
    )
  ) {
    return "terminal";
  }
  if (
    /explorer\b|file manager/.test(hint)
  ) {
    return "file-manager";
  }
  if (
    /editor|\bcode\b|vscode|vscodium|cursor|zed|sublime|notepad|intellij|webstorm|phpstorm|pycharm|goland|rubymine|clion|\brider\b|studio|\bfleet\b|antigravity|\bvim\b|emacs|\bacme\b/.test(
      hint
    )
  ) {
    return "editor";
  }
  return null;
}

async function windowsIconPath(
  executable: string,
  probes: ResolvedDiscoveryProbes
): Promise<string | null> {
  const withoutExt = executable.replace(/\.exe$/i, "");
  const candidate = `${withoutExt}.ico`;
  return (await probes.fs.isFile(candidate)) ? candidate : null;
}

/**
 * @description Discover installed Windows applications
 * @param {ResolvedDiscoveryProbes} probes - resolved discovery seams.
 * @return {Promise<DiscoveredApp[]>} discovered applications (unordered).
 * @function discoverWindowsApps
 */
export async function discoverWindowsApps(
  probes: ResolvedDiscoveryProbes
): Promise<DiscoveredApp[]> {
  const roots = [
    probes.env["APPDATA"]
      ? join(
          probes.env["APPDATA"],
          "Microsoft",
          "Windows",
          "Start Menu",
          "Programs"
        )
      : null,
    probes.env["PROGRAMDATA"]
      ? join(
          probes.env["PROGRAMDATA"],
          "Microsoft",
          "Windows",
          "Start Menu",
          "Programs"
        )
      : null,
  ].filter((value): value is string => Boolean(value));
  const seen = new Set<string>();
  const out: DiscoveredApp[] = [];

  const add = async (
    name: string,
    executable: string,
    idSource: string
  ): Promise<void> => {
    const id = sanitizeOpenInAppId(idSource || name);
    if (seen.has(id)) return;
    const kind = classifyWindowsApp(name, executable);
    if (!kind) return;
    seen.add(id);
    out.push({
      id,
      name,
      kind,
      iconPath: await windowsIconPath(executable, probes),
      launch: { kind: "windows-exe", executable },
    });
  };

  const walk = async (dir: string): Promise<void> => {
    const entries = await probes.fs.listDir(dir);
    for (const entry of [...entries].sort()) {
      const full = join(dir, entry);
      if (await probes.fs.isDirectory(full)) {
        await walk(full);
        continue;
      }
      if (!entry.toLowerCase().endsWith(".lnk")) continue;
      const bytes = await probes.fs.readBytes(full);
      if (!bytes) continue;
      const target = parseShortcutTarget(decodeTarget(bytes));
      if (!target) continue;
      await add(entry.replace(/\.lnk$/i, ""), target, entry.replace(/\.lnk$/i, ""));
    }
  };

  for (const root of roots) await walk(root);

  const appPaths = await probes.listAppPaths().catch(() => []);
  for (const entry of appPaths) {
    const name =
      entry.name ||
      (entry.executable.split(/[\\/]/).pop() ?? entry.executable).replace(
        /\.exe$/i,
        ""
      );
    await add(name, entry.executable, name);
  }
  return out;
}
