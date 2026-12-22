/**
 * @module harness-files/ui/helpers/markdown-media
 * @description Workspace files named by a preview.
 */

/** Content types of the files the view draws as media, by extension. */
export const MEDIA_TYPES: Readonly<Record<string, string>> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  ico: "image/x-icon",
  avif: "image/avif",
  svg: "image/svg+xml",
  pdf: "application/pdf",
};

/**
 * @description Media type a path is drawn with
 * @param {string} path - workspace-relative path.
 * @returns {string | undefined} content type, or nothing for other files.
 */
export function mediaTypeOf(path: string): string | undefined {
  return MEDIA_TYPES[path.slice(path.lastIndexOf(".") + 1).toLowerCase()];
}

/**
 * @description Workspace path a relative link of a file points at
 * @param {string} from - workspace-relative path of the file that holds the link.
 * @param {string} href - link as written; a leading `/` means the workspace root.
 * @returns {string | null} the path without query or fragment, or `null` when the link is a
 * web address, a fragment alone or leaves the workspace.
 */
export function resolveWorkspaceLink(from: string, href: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return null;
  let target = href.split(/[?#]/)[0];
  try {
    target = decodeURIComponent(target);
  } catch {
    // Not percent-encoded: taken as written.
  }
  if (!target) return null;
  const parts = target.startsWith("/") ? [] : from.split("/").slice(0, -1);
  for (const part of target.split("/")) {
    if (!part || part === ".") continue;
    if (part !== "..") parts.push(part);
    else if (parts.pop() === undefined) return null;
  }
  return parts.join("/") || null;
}
