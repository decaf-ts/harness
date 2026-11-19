import { Context } from "@decaf-ts/core";

/**
 * @description Append a decaf context when the caller did not supply one
 * @summary Mirrors the harness convention that every service call is
 * contextual. Existing arguments are preserved and a fresh {@link Context} is
 * appended only when none is present.
 * @param {Array<any>} args - the contextual argument list.
 * @return {Array<any>} the list with a context.
 * @function withWorkflowContext
 * @category Plugins
 * @memberOf module:harness-workflow
 */
export function withWorkflowContext(args: any[]): any[] {
  const list = [...args];
  return list.some((value) => value instanceof Context)
    ? list
    : [...list, new Context()];
}
