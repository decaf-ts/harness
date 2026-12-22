/**
 * @module harness-browser/backend/context
 * @description Trailing context of the synchronous service methods.
 */
import { Context, type MaybeContextualArg } from "@decaf-ts/core";

/**
 * @description The trailing arguments of a call, with a context in them.
 * @summary `logCtx` can only create a context asynchronously, so a synchronous method adds one when
 * its caller gave none.
 * @param {MaybeContextualArg<any>} args - trailing arguments of the caller.
 * @returns {any[]} arguments `logCtx` accepts without waiting.
 * @function withContext
 */
export function withContext(args: MaybeContextualArg<any>): any[] {
  const list: any[] = [...args];
  return list.some((value) => value instanceof Context) ? list : [...list, new Context()];
}
