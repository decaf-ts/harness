import "reflect-metadata";
import type { ContextualArgs } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import type { PrimaryKeyType } from "@decaf-ts/db-decorators";
import type { Model } from "@decaf-ts/decorator-validation";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import type { RamContext } from "@decaf-ts/core/ram";
import { rehydrateModelDates } from "./dateHydration";

/**
 * @description Filesystem adapter that rehydrates model Date columns
 * @summary Persisted JSON turns Date fields into ISO strings. This adapter
 * coerces them back to Date instances before constructing a model so reads,
 * queries, and updates validate against the model's declared types after a
 * restart.
 * @class HarnessFilesystemAdapter
 * @category Persistence
 */
export class HarnessFilesystemAdapter extends FilesystemAdapter {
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
