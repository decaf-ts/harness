/**
 * @module harness-files/ui/helpers/upload-items
 * @description Files picked or dropped for an upload, with their relative paths.
 * @summary A folder keeps its structure; a path with
 * an empty, `.` or `..` segment is left out.
 */

/** One file to upload and where it goes below the target folder. */
export interface UploadItem {
  readonly file: File;
  readonly path: string;
}

function safe(path: string): boolean {
  return !!path && !path.split(/[\\/]/).some((part) => /^(|\.|\.\.)$/.test(part));
}

/**
 * @description Items of a file or folder picker
 * @param {ArrayLike<File>} files - picked files.
 * @returns {UploadItem[]} items with safe relative paths.
 */
export function uploadItemsFromFiles(files: ArrayLike<File>): UploadItem[] {
  return Array.from(files)
    .map((file) => ({ file, path: file.webkitRelativePath || file.name }))
    .filter((item) => safe(item.path));
}

async function itemsFromEntry(entry: FileSystemEntry, prefix: string): Promise<UploadItem[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((resolve, reject) =>
      (entry as FileSystemFileEntry).file(resolve, reject)
    );
    const path = prefix + file.name;
    return safe(path) ? [{ file, path }] : [];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children: FileSystemEntry[] = [];
  // readEntries returns one batch per call: read until an empty one.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject)
    );
    if (!batch.length) break;
    children.push(...batch);
  }
  const nested = await Promise.all(
    children.map((child) => itemsFromEntry(child, `${prefix}${entry.name}/`))
  );
  return nested.flat();
}

/**
 * @description Items of a drop, folders included
 * @param {DataTransfer} data - dropped data; its entries are read before the first await.
 * @returns {Promise<UploadItem[]>} items with safe relative paths.
 */
export async function uploadItemsFromDrop(data: DataTransfer): Promise<UploadItem[]> {
  const entries = Array.from(data.items ?? [])
    .map((item) => (item.kind === "file" ? item.webkitGetAsEntry?.() : null))
    .filter((entry): entry is FileSystemEntry => !!entry);
  if (!entries.length) return uploadItemsFromFiles(data.files);
  return (await Promise.all(entries.map((entry) => itemsFromEntry(entry, "").catch(() => [])))).flat();
}
