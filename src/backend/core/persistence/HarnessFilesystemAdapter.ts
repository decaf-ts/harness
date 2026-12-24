import "reflect-metadata";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ContextualArgs, MaybeContextualArg } from "@decaf-ts/core";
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
 * restart. It also installs {@link HarnessPersistenceLock} by default, so a
 * server registers itself as a live user of its data root and a leftover lock
 * of a dead server is reclaimed instead of blocking every later write.
 * @class HarnessFilesystemAdapter
 * @category Persistence
 */
export class HarnessFilesystemAdapter extends FilesystemAdapter {
  private readonly persistenceLock?: HarnessPersistenceLock;

  constructor(conf?: FilesystemConfig, alias?: string) {
    const settings: FilesystemConfig = conf ?? ({ user: "harness" } as FilesystemConfig);
    const rootDir = settings.rootDir ?? join(tmpdir(), "decaf-fs-adapter");
    const dbPath = join(rootDir, alias || "fs");
    const lock =
      settings.lock ??
      new HarnessPersistenceLock(settings.lockDir ?? join(dbPath, "locks"));
    super({ ...settings, lock }, alias);
    this.persistenceLock =
      lock instanceof HarnessPersistenceLock ? lock : undefined;
  }

  /**
   * @description Initialize the adapter and register this server in its data root
   * @summary Registers the live server (pid, process start time, host) and
   * sweeps leftover locks before the adapter opens its files.
   * @param {...MaybeContextualArg} args - contextual initialization arguments.
   * @return {Promise<void>} resolves once the adapter is initialized.
   */
  override async initialize(
    ...args: MaybeContextualArg<any>
  ): Promise<void> {
    await this.persistenceLock?.start();
    await super.initialize(...args);
  }

  /**
   * @description Shut the adapter down and remove this server's live record
   * @param {...MaybeContextualArg} args - contextual shutdown arguments.
   * @return {Promise<void>} resolves once the adapter is shut down.
   */
  override async shutdown(...args: MaybeContextualArg<any>): Promise<void> {
    try {
      await super.shutdown(...args);
    } finally {
      await this.persistenceLock?.stop();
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
