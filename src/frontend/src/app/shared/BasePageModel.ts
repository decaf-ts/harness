/**
 * @module app/shared/BasePageModel
 * @description Base of every page model.
 * @summary Declares the shell positions once, each bound to the slot of the same name with `@slot()`.
 * A page model extends this class and overrides only the positions it fills (typically with
 * `@uielement(...)`); positions it leaves alone stay empty.
 */
import { Model } from "@decaf-ts/decorator-validation";
import { slot } from "../slots/slot.decorator";

export class BasePageModel extends Model {
  @slot() top!: string;
  @slot() left!: string;
  @slot() main!: string;
  @slot() right!: string;
  @slot() bottom!: string;
  @slot() footer!: string;
}
