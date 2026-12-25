import "reflect-metadata";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContextualArgs } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import type { PrimaryKeyType } from "@decaf-ts/db-decorators";
import type { Model } from "@decaf-ts/decorator-validation";
import { FilesystemAdapter, type FilesystemConfig } from "@decaf-ts/core/fs";
import type { RamContext } from "@decaf-ts/core/ram";
import { rehydrateModelDates } from "./dateHydration";
import { HarnessPersistenceLock } from "./persistenceLock";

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
