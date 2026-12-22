import "reflect-metadata";
import {
  Model,
  type ModelArg,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description One model of a provider
 * @summary Kept inside the row of its {@link CustomProvider}; it has no table.
 * `contextWindow` drives the pressure and the compaction of the sessions that run
 * it on that provider; `name` and `maxTokens` are only kept and shown.
 * @class CustomProviderModel
 * @extends Model
 * @category Providers
 */
@model()
export class CustomProviderModel extends Model {
  constructor(data?: ModelArg<CustomProviderModel>) {
    super(data);
  }

  /** Model id sent to the provider. */
  @required()
  id!: string;

  /** Name shown to people. */
  @prop()
  name?: string;

  /** Size of the context window, in tokens. */
  @prop()
  contextWindow?: number;

  /** Longest answer, in tokens. */
  @prop()
  maxTokens?: number;
}

/** The plain fields of a {@link CustomProviderModel}, as they travel in JSON. */
export type ProviderModelRecord = Pick<
  CustomProviderModel,
  "id" | "name" | "contextWindow" | "maxTokens"
>;

/**
 * @description Model records of a stored or submitted list
 * @summary A row saved before the records existed holds plain ids: each reads as
 * `{ id }`. Empty fields are left out, and the instances become plain records.
 * @param {unknown} value - the list, or anything else.
 * @return {ProviderModelRecord[]} the records, in order; unusable entries are left out.
 * @function providerModelRecords
 * @category Providers
 */
export function providerModelRecords(value: unknown): ProviderModelRecord[] {
  return (Array.isArray(value) ? value : []).flatMap((entry) => {
    const { id, name, contextWindow, maxTokens } = (
      typeof entry === "string" ? { id: entry } : (entry ?? {})
    ) as Partial<ProviderModelRecord>;
    if (typeof id !== "string") return [];
    return [
      {
        id,
        ...(name ? { name } : {}),
        ...(contextWindow ? { contextWindow } : {}),
        ...(maxTokens ? { maxTokens } : {}),
      },
    ];
  });
}
