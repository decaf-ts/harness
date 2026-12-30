import { ProviderValidationError } from "../../shared/errors";
import {
  CustomProviderModel,
  type ProviderModelRecord,
} from "../../shared/models/CustomProviderModel";

/**
 * @description Give the stored models the order and the switches of a request
 * @summary The models come from the CLI, so a request adds and removes none: an unknown one is
 * refused, and one it leaves out stays as it is, at the end.
 * @param {CustomProviderModel[]} stored - the models of the row.
 * @param {Object[]} wanted - id and switch of each one, in order.
 * @return {CustomProviderModel[]} the new list.
 * @throws {ProviderValidationError} (400) for a model that is unknown or repeated.
 * @function orderModels
 * @category Providers
 */
export function orderModels(
  stored: CustomProviderModel[],
  wanted: Array<{ id: string; enabled?: boolean }>
): CustomProviderModel[] {
  const left = new Map(stored.map((model) => [model.id, model]));
  const ordered = wanted.map(({ id, enabled }) => {
    const model = left.get(id);
    if (!model) {
      throw new ProviderValidationError(
        `"${id.slice(0, 200)}" is not a model of this CLI, or is repeated`
      );
    }
    left.delete(id);
    return new CustomProviderModel({ ...model, enabled: enabled ?? model.enabled });
  });
  return [...ordered, ...left.values()];
}

/**
 * @description Join the models a CLI announced to the stored ones
 * @summary A stored one keeps its place and its switch and takes the rest from the CLI. A new one
 * goes to the end, turned on. One the CLI no longer announces leaves the list.
 * @param {CustomProviderModel[]} stored - the models of the row.
 * @param {ProviderModelRecord[]} fetched - the ones the CLI announced.
 * @return {CustomProviderModel[]} the new list.
 * @function mergeModels
 * @category Providers
 */
export function mergeModels(
  stored: CustomProviderModel[],
  fetched: ProviderModelRecord[]
): CustomProviderModel[] {
  const announced = new Map(fetched.map((model) => [model.id, model]));
  const kept = stored.flatMap(({ id, enabled }) => {
    const model = announced.get(id);
    announced.delete(id);
    return model ? [new CustomProviderModel({ ...model, enabled })] : [];
  });
  const added = [...announced.values()].map(
    (model) => new CustomProviderModel({ ...model, enabled: true })
  );
  return [...kept, ...added];
}
