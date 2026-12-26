import "reflect-metadata";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContextualArgs } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { ConflictError, type PrimaryKeyType } from "@decaf-ts/db-decorators";
import { Model } from "@decaf-ts/decorator-validation";
import { FilesystemAdapter, type FilesystemConfig } from "@decaf-ts/core/fs";
import type { RamContext } from "@decaf-ts/core/ram";
import { rehydrateModelDates } from "./dateHydration";
import { HarnessPersistenceLock, withDeleteLock } from "./persistenceLock";

/**
 * @description Filesystem adapter that rehydrates model Date columns
 * @summary Persisted JSON turns Date fields into ISO strings. This adapter
 * coerces them back to Date instances before constructing a model so reads,
 * queries, and updates validate against the model's declared types after a
 * restart. Its table locks are {@link HarnessPersistenceLock} by default, so the
 * lock left by a dead server does not block every later write.
 * @class HarnessFilesystemAdapter
 * @category Persistence
 */
export class HarnessFilesystemAdapter extends FilesystemAdapter {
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
      return await super.create(clazz, id, model, ...args);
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
      return await super.update(clazz, id, model, ...args);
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
   * @summary The delete frees space, so its table lock may be taken without
   * room for the owner (see {@link withDeleteLock}). When the file removal
   * fails while the record is still on disk, the row returns to the in-memory
   * table.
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
    const previous = this.client.get(tableName)?.get(id);
    try {
      return await withDeleteLock(() => super.delete(clazz, id, ...args));
    } catch (error) {
      const table = this.client.get(tableName);
      if (
        previous !== undefined &&
        table &&
        !table.has(id) &&
        existsSync(
          join(this.getTablePath(tableName), `${encodeURIComponent(String(id))}.json`)
        )
      ) {
        table.set(id, previous);
      }
      throw error;
    }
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
