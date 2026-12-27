import "reflect-metadata";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContextualArgs } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { ConflictError, type PrimaryKeyType } from "@decaf-ts/db-decorators";
import { Model } from "@decaf-ts/decorator-validation";
import { FilesystemAdapter, type FilesystemConfig } from "@decaf-ts/core/fs";
import { RamAdapter, type RamContext } from "@decaf-ts/core/ram";
import { rehydrateModelDates } from "./dateHydration";
import { HarnessPersistenceLock, withDeleteLock } from "./persistenceLock";

/** The file steps of the library, private in its types; each one takes no lock. */
interface FileSteps {
  writeRecord(tableName: string, id: PrimaryKeyType, record: Record<string, any>): Promise<void>;
  removeRecord(tableName: string, id: PrimaryKeyType): Promise<void>;
  syncIndexesForWrite(
    clazz: Constructor<Model>,
    tableName: string,
    id: PrimaryKeyType,
    record: Record<string, any>,
    previous?: Record<string, any>
  ): Promise<void>;
  removeIndexesForRecord(
    clazz: Constructor<Model>,
    tableName: string,
    id: PrimaryKeyType,
    record: Record<string, any>
  ): Promise<void>;
}

/**
 * @description Filesystem adapter that rehydrates model Date columns
 * @summary Persisted JSON turns Date fields into ISO strings. This adapter
 * coerces them back to Date instances before constructing a model so reads,
 * queries, and updates validate against the model's declared types after a
 * restart. Its table locks are {@link HarnessPersistenceLock} by default, so the
 * lock left by a dead server does not block every later write. Each write is
 * the one of {@link RamAdapter}, which takes the table lock, and then its files.
 * Only the files of one table are written one after another, because the index
 * files of the library hold a whole-table snapshot and concurrent writes could
 * restore an entry already removed; the wait for the lock is not queued, so its
 * limit never adds up. A delete drops the index entry before the record file so a stop
 * between the two files leaves the row for the next delete instead of an index
 * entry naming a record that is gone.
 * @class HarnessFilesystemAdapter
 * @category Persistence
 */
export class HarnessFilesystemAdapter extends FilesystemAdapter {
  /** Tail of the file writes of each table, by table name. */
  private readonly writers = new Map<string, Promise<void>>();

  constructor(
    conf: FilesystemConfig = { user: "harness" } as FilesystemConfig,
    alias?: string
  ) {
    const rootDir = conf.rootDir ?? join(tmpdir(), "decaf-fs-adapter");
    const lockDir = conf.lockDir ?? join(rootDir, alias || "fs", "locks");
    super(
      { ...conf, lock: conf.lock ?? new HarnessPersistenceLock(lockDir) },
      alias
    );
  }

  /** Writes files after the previous file writes of the same table, also when those failed. */
  private inFileOrder<T>(tableName: string, work: () => Promise<T>): Promise<T> {
    const previous = this.writers.get(tableName) ?? Promise.resolve();
    const run = previous.then(work);
    this.writers.set(tableName, run.then(() => undefined, () => undefined));
    return run;
  }

  private get files(): FileSteps {
    return this as unknown as FileSteps;
  }

  /** Whether a write failed because the disk has no room (a delete must still free space). */
  private static diskFull(error: unknown): boolean {
    const code = (error as NodeJS.ErrnoException)?.code ?? "";
    return code === "ENOSPC" || code === "EDQUOT";
  }

  /**
   * @description Create a record without keeping a failed disk write in memory
   * @summary The filesystem adapter inserts the record into its in-memory table
   * before writing it to disk. When the write fails (for example, a full disk),
   * a newly inserted record is removed from that table so it cannot appear in
   * reads until restart; an existing row is left untouched.
   * @template M - the model type.
   * @param {Constructor<M>} clazz - the model class.
   * @param {PrimaryKeyType} id - the primary key of the record.
   * @param {Record<string, any>} model - the record to persist.
   * @param {...any} args - contextual arguments.
   * @return {Promise<Record<string, any>>} the created record.
   */
  override async create<M extends Model>(
    clazz: Constructor<M>,
    id: PrimaryKeyType,
    model: Record<string, any>,
    ...args: ContextualArgs<RamContext>
  ): Promise<Record<string, any>> {
    const tableName = Model.tableName(clazz);
    try {
      const record = await RamAdapter.prototype.create.call(this, clazz, id, model, ...args);
      await this.inFileOrder(tableName, async () => {
        await this.files.writeRecord(tableName, id, record);
        await this.files.syncIndexesForWrite(clazz, tableName, id, record);
      });
      return record;
    } catch (error) {
      if (
        !(error instanceof ConflictError) &&
        this.client.get(tableName)?.get(id) === model
      ) {
        this.client.get(tableName)?.delete(id);
      }
      throw error;
    }
  }

  /**
   * @description Update a record without keeping a failed disk write in memory
   * @summary The filesystem adapter replaces the in-memory row before writing
   * it to disk. When the write fails, the previous row is restored if this call
   * still owns the table entry.
   * @template M - the model type.
   * @param {Constructor<M>} clazz - the model class.
   * @param {PrimaryKeyType} id - the primary key of the record.
   * @param {Record<string, any>} model - the replacement record.
   * @param {...any} args - contextual arguments.
   * @return {Promise<Record<string, any>>} the updated record.
   */
  override async update<M extends Model>(
    clazz: Constructor<M>,
    id: PrimaryKeyType,
    model: Record<string, any>,
    ...args: ContextualArgs<RamContext>
  ): Promise<Record<string, any>> {
    const tableName = Model.tableName(clazz);
    const previous = this.client.get(tableName)?.get(id);
    try {
      const record = await RamAdapter.prototype.update.call(this, clazz, id, model, ...args);
      await this.inFileOrder(tableName, async () => {
        await this.files.writeRecord(tableName, id, record);
        await this.files.syncIndexesForWrite(clazz, tableName, id, record, previous);
      });
      return record;
    } catch (error) {
      const table = this.client.get(tableName);
      if (previous !== undefined && table?.get(id) === model) {
        table.set(id, previous);
      }
      throw error;
    }
  }

  /**
   * @description Delete a record, also on a full disk
   * @summary The index entry leaves before the record file: a stop between the
   * two leaves a row without its index entry, which the next delete finds and
   * removes, never an entry naming a record that is gone. The entry is found by
   * the key of the record, with no scan of the index. On a full disk the index
   * drop may fail first; the delete then frees the record file and drops the
   * entry after it. The delete frees space, so its table lock may be
   * taken without room for the owner (see {@link withDeleteLock}). When the file
   * removal fails while the record is still on disk, the row returns to the
   * in-memory table and its index entry is written again.
   * @template M - the model type.
   * @param {Constructor<M>} clazz - the model class.
   * @param {PrimaryKeyType} id - the primary key of the record.
   * @param {...any} args - contextual arguments.
   * @return {Promise<Record<string, any>>} the deleted record.
   */
  override async delete<M extends Model>(
    clazz: Constructor<M>,
    id: PrimaryKeyType,
    ...args: ContextualArgs<RamContext>
  ): Promise<Record<string, any>> {
    const tableName = Model.tableName(clazz);
    // Only the table lock may be taken without room for its owner.
    const record: Record<string, any> = await withDeleteLock(() =>
      RamAdapter.prototype.delete.call(this, clazz, id, ...args)
    );
    return this.inFileOrder(tableName, async () => {
      const { files } = this;
      const dropIndex = (): Promise<void> =>
        files.removeIndexesForRecord(clazz, tableName, id, record);
      const putIndexBack = (): Promise<void> =>
        files.syncIndexesForWrite(clazz, tableName, id, record).catch(() => undefined);
      try {
        try {
          await dropIndex();
          await files.removeRecord(tableName, id);
        } catch (error) {
          if (!HarnessFilesystemAdapter.diskFull(error)) throw error;
          // The failed write left the library's index copy without the entry: it writes the file
          // again only when it finds the entry there.
          await putIndexBack();
          await files.removeRecord(tableName, id);
          await dropIndex();
        }
      } catch (error) {
        if (
          existsSync(
            join(this.getTablePath(tableName), `${encodeURIComponent(String(id))}.json`)
          )
        ) {
          const table = this.client.get(tableName);
          if (table && !table.has(id)) table.set(id, record);
          await putIndexBack();
        }
        throw error;
      }
      return record;
    });
  }

  override revert<M extends Model>(
    obj: Record<string, any>,
    clazz: Constructor<M>,
    id: PrimaryKeyType,
    transient?: Record<string, any>,
    ...args: ContextualArgs<RamContext>
  ): M {
    return super.revert(
      rehydrateModelDates(clazz, obj),
      clazz,
      id,
      transient,
      ...args
    );
  }
}
