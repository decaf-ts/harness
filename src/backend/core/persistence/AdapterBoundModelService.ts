import { ModelService, type Repo } from "@decaf-ts/core";
import type { Constructor } from "@decaf-ts/decoration";
import { Model } from "@decaf-ts/decorator-validation";

/**
 * @description Model service bound to one repository of a named adapter alias
 * @summary Used where a service must read or write through an adapter other
 * than the current one, such as the session log adapter of a conversation.
 * @class AdapterBoundModelService
 * @extends ModelService
 * @category Persistence
 */
export class AdapterBoundModelService<
  M extends Model<boolean>
> extends ModelService<M> {
  constructor(clazz: Constructor<M>, repository: Repo<M>) {
    super(clazz);
    this._repository = repository;
  }
}
