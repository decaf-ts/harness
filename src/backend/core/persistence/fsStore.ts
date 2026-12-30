import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { ConflictError } from "@decaf-ts/db-decorators";

/**
 * @description Disk access of the filesystem adapter
 * @summary The fs adapter is a write-through memory cache: it reads the disk at
 * boot only, so it neither sees nor refuses what another process writes under
 * the same root. These members are what the harness needs to check the disk.
 * @interface FsStore
 * @category Persistence
 */
export interface FsStore {
  getStoragePath(): string;
  getTablePath(tableName: string): string;
  hydrateTable(tableName: string): Promise<void>;
  applyRecord(tableName: string, payload: unknown): unknown;
  /** The cache: the stored records of each table by primary key. */
  readonly client: Map<string, Map<unknown, Record<string, any>>>;
}

/**
 * @description The disk access of an adapter, when it is a filesystem one
 * @param {object} [adapter] - any decaf adapter.
 * @return {FsStore | undefined} the adapter as an fs store, else `undefined`.
 * @function asFsStore
 * @category Persistence
 */
export function asFsStore(adapter?: object): FsStore | undefined {
  return adapter && "getTablePath" in adapter
    ? (adapter as unknown as FsStore)
    : undefined;
}

const recordFile = (store: FsStore, tableName: string, id: string) =>
  join(store.getTablePath(tableName), `${encodeURIComponent(id)}.json`);

/**
 * @description Reserve a record id on disk, across processes
 * @summary Creates the record file exclusively and empty; the adapter's write
 * then replaces it with the record. An empty file left by a crash is skipped by
 * every reader and its id is never reused.
 * @param {FsStore} store - the fs adapter.
 * @param {string} tableName - the record's table.
 * @param {string} id - the record's primary key.
 * @return {Promise<function(): Promise<void>>} removes the reservation after a
 * failed write.
 * @throws {ConflictError} when the id is already on disk.
 * @function claimRecord
 * @category Persistence
 */
export async function claimRecord(
  store: FsStore,
  tableName: string,
  id: string
): Promise<() => Promise<void>> {
  const file = recordFile(store, tableName, id);
  await mkdir(store.getTablePath(tableName), { recursive: true });
  try {
    await writeFile(file, "", { flag: "wx" });
  } catch (error: unknown) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new ConflictError(`Record "${id}" already exists in "${tableName}"`);
    }
    throw error;
  }
  return () => rm(file, { force: true });
}

/**
 * @description Read into the adapter's cache the records written by others
 * @param {FsStore} store - the fs adapter.
 * @param {string} tableName - the table to read.
 * @param {string} idPrefix - only ids starting with this text.
 * @param {function(string): boolean} [skip] - ids whose cached record is already
 * right; asked before the file is read and again before it enters the cache.
 * @return {Promise<void>} resolves once the records are cached.
 * @function loadRecords
 * @category Persistence
 */
export async function loadRecords(
  store: FsStore,
  tableName: string,
  idPrefix: string,
  skip?: (id: string) => boolean
): Promise<void> {
  const directory = store.getTablePath(tableName);
  const prefix = encodeURIComponent(idPrefix);
  const names = await readdir(directory).catch(() => [] as string[]);
  for (const name of names) {
    if (!name.startsWith(prefix) || !name.endsWith(".json")) continue;
    try {
      const id = decodeURIComponent(name.slice(0, -".json".length));
      if (skip?.(id)) continue;
      const payload = JSON.parse(
        await readFile(join(directory, name), "utf8")
      );
      if (skip?.(id)) continue;
      store.applyRecord(tableName, payload);
    } catch {
      // reserved and not written yet, or removed meanwhile
    }
  }
}
