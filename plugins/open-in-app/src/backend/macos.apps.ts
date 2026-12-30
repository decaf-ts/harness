/**
 * @module harness-open-in-app/backend/macos.apps
 * @description macOS `.app` bundle application discovery.
 * @summary Enumerates `.app` bundles in `/Applications`, `/System/Applications`
 * and `~/Applications`, reads `Info.plist` for the display name, bundle
 * identifier, category and icon, and classifies editors and terminals from the
 * bundle category and name/identifier.
 */
import { join } from "node:path";
import type {
  DiscoveredApp,
  ResolvedDiscoveryProbes,
} from "./discovery.js";
import { sanitizeOpenInAppId } from "./discovery.js";
import type { OpenInAppKind } from "../shared/contracts.js";

/** Values read from one `Info.plist`. */
export interface MacBundleInfo {
  readonly displayName: string | null;
  readonly bundleName: string | null;
  readonly bundleId: string | null;
  readonly category: string | null;
  readonly iconFile: string | null;
  readonly executable: string | null;
}

function decodeXmlEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * @description Parse the string keys of a macOS `Info.plist`
 * @param {string} content - XML plist contents.
 * @return {MacBundleInfo} the string values discovery reads.
 * @function parseInfoPlist
 */
export function parseInfoPlist(content: string): MacBundleInfo {
  const values: Record<string, string> = {};
  const pattern =
    /<key>\s*([^<]+?)\s*<\/key>\s*<string>([\s\S]*?)<\/string>/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    const key = match[1].trim();
    if (!(key in values)) values[key] = decodeXmlEntities(match[2].trim());
  }
  return {
    displayName: values["CFBundleDisplayName"] ?? null,
    bundleName: values["CFBundleName"] ?? null,
    bundleId: values["CFBundleIdentifier"] ?? null,
    category: values["LSApplicationCategoryType"] ?? null,
    iconFile: values["CFBundleIconFile"] ?? null,
    executable: values["CFBundleExecutable"] ?? null,
  };
}

function classifyMacBundle(
  name: string,
  bundleId: string | null,
  category: string | null,
  executable: string | null
): OpenInAppKind | null {
  const hint = `${name} ${bundleId ?? ""} ${executable ?? ""}`.toLowerCase();
  if (
    /iterm|terminal|alacritty|kitty|wezterm|ghostty|hyper\b/.test(hint)
  ) {
    return "terminal";
  }
  if (
    /finder\b|file manager/.test(hint) ||
    category === "public.app-category.file-management"
  ) {
    return "file-manager";
  }
  if (
    category === "public.app-category.developer-tools" ||
    /visual studio code|vscode|vscodium|\bcursor\b|\bzed\b|sublime|textmate|bbedit|\bnova\b|\bxcode\b|android studio|intellij|webstorm|phpstorm|pycharm|goland|rubymine|clion|\bfleet\b|antigravity|\bacme\b|\beditor\b/.test(
      hint
    )
  ) {
    return "editor";
  }
  return null;
}

/**
 * @description Discover installed macOS applications from `.app` bundles
 * @param {ResolvedDiscoveryProbes} probes - resolved discovery seams.
 * @return {Promise<DiscoveredApp[]>} discovered applications (unordered).
 * @function discoverMacApps
 */
export async function discoverMacApps(
  probes: ResolvedDiscoveryProbes
): Promise<DiscoveredApp[]> {
  const roots = [
    "/Applications",
    "/System/Applications",
    join(probes.homeDir, "Applications"),
  ];
  const seen = new Set<string>();
  const out: DiscoveredApp[] = [];
  for (const root of roots) {
    const entries = await probes.fs.listDir(root);
    for (const entry of [...entries].sort()) {
      if (!entry.toLowerCase().endsWith(".app")) continue;
      const bundlePath = join(root, entry);
      if (!(await probes.fs.isDirectory(bundlePath))) continue;
      const plistContent = await probes.fs.readTextFile(
        join(bundlePath, "Contents", "Info.plist")
      );
      if (!plistContent) continue;
      const info = parseInfoPlist(plistContent);
      const fallbackName = entry.replace(/\.app$/i, "");
      const name = info.displayName || info.bundleName || fallbackName;
      const id = sanitizeOpenInAppId(
        info.bundleId || name,
        sanitizeOpenInAppId(fallbackName, "app")
      );
      if (seen.has(id)) continue;
      const kind = classifyMacBundle(
        name,
        info.bundleId,
        info.category,
        info.executable
      );
      if (!kind) continue;
      seen.add(id);
      let iconPath: string | null = null;
      if (info.iconFile) {
        const iconName = info.iconFile.endsWith(".icns")
          ? info.iconFile
          : `${info.iconFile}.icns`;
        const candidate = join(bundlePath, "Contents", "Resources", iconName);
        if (await probes.fs.isFile(candidate)) iconPath = candidate;
      }
      out.push({
        id,
        name,
        kind,
        iconPath,
        launch: { kind: "macos-bundle", bundlePath },
      });
    }
  }
  return out;
}
