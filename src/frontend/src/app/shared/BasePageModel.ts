/**
 * @module app/shared/BasePageModel
 * @description Base of every page model.
 * @summary Declares the shell positions once; a position fills the slot of the same name with `@uislot(Component)`.
 * A page model extends this class and overrides only the positions it fills (typically with
 * `@uielement(...)`); positions it leaves alone stay empty.
 */
import { Model } from "@decaf-ts/decorator-validation";

export class BasePageModel extends Model {
  top!: string;
  left!: string;
  main!: string;
  right!: string;
  bottom!: string;
  footer!: string;
}
