import { Context } from "@decaf-ts/core";

/**
 * @description Ensure contextual args contain a decaf `Context`
 * @summary Appends a fresh {@link Context} when the caller supplied none, so
 * plugin logging can resolve a context without changing existing call
 * arguments.
 * @param {any[]} args - caller-supplied contextual args.
 * @returns {any[]} args guaranteed to contain a `Context`.
 * @function withModlensContext
 * @category Plugins
 * @memberOf module:harness-modlens
 */
export function withModlensContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}
