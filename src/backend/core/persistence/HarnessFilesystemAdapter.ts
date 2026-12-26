import "reflect-metadata";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContextualArgs } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import type { PrimaryKeyType } from "@decaf-ts/db-decorators";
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
    const existed = this.client.get(tableName)?.has(id) ?? false;
    try {
      return await super.create(clazz, id, model, ...args);
    } catch (error) {
      if (!existed) this.client.get(tableName)?.delete(id);
      throw error;
    }
  }

  /**
   * @description Delete a record, also on a full disk
   * @summary The delete frees space, so its table lock may be taken without
   * room for the owner (see {@link withDeleteLock}).
   * @template M - the model type.
   * @param {Constructor<M>} clazz - the model class.
   * @param {PrimaryKeyType} id - the primary key of the record.
   * @param {...any} args - contextual arguments.
   * @return {Promise<Record<string, any>>} the deleted record.
   */
  override delete<M extends Model>(
    clazz: Constructor<M>,
    id: PrimaryKeyType,
    ...args: ContextualArgs<RamContext>
  ): Promise<Record<string, any>> {
    return withDeleteLock(() => super.delete(clazz, id, ...args));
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
