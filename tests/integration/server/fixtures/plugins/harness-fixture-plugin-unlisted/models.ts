import "reflect-metadata";
import { column, pk, table } from "@decaf-ts/core";
import {
  Model,
  model,
  required,
  type ModelArg,
} from "@decaf-ts/decorator-validation";

/**
 * Global key the plain-ESM bundle reads to find the Jest-transformed model.
 */
export const UNLISTED_MODELS_GLOBAL = "__HARNESS_FIXTURE_UNLISTED_MODELS__";

/**
 * A decorated model shipped by the unlisted fixture plugin. Its REST route only
 * exists when the plugin is activated before the Nest module is built.
 */
@table("harness_unlisted_notes")
@model()
export class UnlistedNote extends Model {
  constructor(data?: ModelArg<UnlistedNote>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @column()
  text!: string;
}

/**
 * Publishes the decorated class for the plugin bundle.
 */
export function installUnlistedModels(): void {
  (globalThis as Record<string, unknown>)[UNLISTED_MODELS_GLOBAL] = {
    UnlistedNote,
  };
}
