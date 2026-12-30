import "reflect-metadata";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/**
 * @description One environment variable given to a CLI
 * @summary Kept inside the row of its `CliProvider`; it has no table. The value of a secret one is
 * never here: it is in the encrypted store.
 * @class CliVariable
 * @extends Model
 * @category Providers
 */
@model()
export class CliVariable extends Model {
  constructor(data?: ModelArg<CliVariable>) {
    super(data);
    // `@model()` writes the given `data` over the defaults afterwards.
    Object.assign(this, { secret: false });
  }

  /** Name of the variable. */
  @required()
  name!: string;

  /** Value of a variable that is not secret. */
  @prop()
  value?: string;

  /** Whether the value is in the encrypted store and is never answered. */
  @required()
  @prop()
  secret!: boolean;
}

/**
 * The plain fields of a {@link CliVariable}, as they travel in JSON. A request gives the `value` of
 * a secret one to set it, and leaves it out to keep the stored one; an answer never has it.
 */
export type CliVariableRecord = Pick<CliVariable, "name" | "value" | "secret">;
