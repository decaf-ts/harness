import { Context, type MaybeContextualArg } from "@decaf-ts/core";

/**
 * @description Context type shared by the harness runtime
 * @summary The harness uses the base decaf context; capability services resolve
 * their logger and flags through `logCtx(...)` exactly like the rest of the
 * decaf service layer.
 * @typedef HarnessContext
 * @category Core
 */
export type HarnessContext = Context<any>;

/**
 * @description Whether contextual arguments already carry a decaf context
 * @param {any[]} args - the trailing arguments supplied by a caller.
 * @return {boolean} true when the last-class arguments include a {@link Context}.
 * @function hasHarnessContext
 * @category Core
 */
export function hasHarnessContext(args: any[]): boolean {
  return args.some((value) => value instanceof Context);
}

/**
 * @description Ensure synchronous service methods can resolve `logCtx(...)`
 * @summary `logCtx(...)` requires a context unless the async `allowCreate` path
 * is used. Synchronous service methods (registrations, metadata lookups) still
 * have to log through the decaf API, so this helper appends a base
 * {@link Context} when the caller did not supply one.
 * @param {MaybeContextualArg<any>} args - the trailing arguments supplied by a caller.
 * @return {any[]} arguments that can be passed to `logCtx(...)` synchronously.
 * @function withHarnessContext
 * @category Core
 */
export function withHarnessContext(
  args: MaybeContextualArg<any>
): any[] {
  const list = [...args];
  return hasHarnessContext(list) ? list : [...list, new Context()];
}
