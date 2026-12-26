/**
 * @module harness-open-in-app/backend/icons
 * @description Own-icon resolution for discovered applications.
 * @summary Reads the discovered entry's own icon file and reports its bytes
 * with the matching media type (`image/png`, `image/svg+xml`, `image/x-icon`).
 * macOS `.icns` bundles are converted to PNG through the injected converter
 * seam (`sips` by default); an unresolvable icon returns `null` so the client
 * shows the kind fallback icon.
 */
import type { DiscoveredApp, DiscoveryProbes } from "./discovery.js";
import { resolveDiscoveryProbes } from "./discovery.js";
import type {
  OpenInAppIcon,
  OpenInAppIconContentType,
} from "../shared/contracts.js";

const CONTENT_TYPE_BY_EXTENSION: Readonly<
  Record<string, OpenInAppIconContentType>
> = {
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
};

function extensionOf(path: string): string {
  const index = path.lastIndexOf(".");
  return index >= 0 ? path.slice(index).toLowerCase() : "";
}

/**
 * @description Resolve the icon bytes of a discovered application
 * @param {DiscoveredApp} app - discovered application with its icon path.
 * @param {DiscoveryProbes} [probes={}] - filesystem and converter seams.
 * @return {Promise<OpenInAppIcon | null>} icon bytes and media type, or `null`
 * when the app has no readable icon.
 * @function resolveAppIcon
 */
export async function resolveAppIcon(
  app: DiscoveredApp,
  probes: DiscoveryProbes = {}
): Promise<OpenInAppIcon | null> {
  if (!app.iconPath) return null;
  const resolved = resolveDiscoveryProbes(probes);
  const extension = extensionOf(app.iconPath);
  if (extension === ".icns") {
    const converted = await resolved.convertIcns(app.iconPath);
    if (!converted || converted.byteLength === 0) return null;
    return { bytes: converted, contentType: "image/png" };
  }
  const contentType = CONTENT_TYPE_BY_EXTENSION[extension];
  if (!contentType) return null;
  const bytes = await resolved.fs.readBytes(app.iconPath);
  if (!bytes || bytes.byteLength === 0) return null;
  return { bytes, contentType };
}
