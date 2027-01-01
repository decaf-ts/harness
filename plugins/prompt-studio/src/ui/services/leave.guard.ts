/**
 * @module harness-prompt-studio/ui/services/leave
 * @description The question asked on every route out of Prompt Studio
 * @summary A component with unsaved input registers its handler while mounted; the route guard
 * calls every registered handler and cancels the navigation when one answers `false`. The
 * evaluator form registers its discard question, so browser Back and leaving the page ask before
 * losing a dirty draft.
 */
import type { CanDeactivateFn } from "@angular/router";

/**
 * Handler asked before a navigation leaves Prompt Studio
 * @summary Answers `true` when the person accepts leaving (or nothing is dirty) and `false` when
 * the navigation must be cancelled.
 * @callback PromptStudioLeaveHandler
 * @return {boolean | Promise<boolean>} whether the navigation may proceed.
 */
export type PromptStudioLeaveHandler = () => boolean | Promise<boolean>;

const handlers = new Set<PromptStudioLeaveHandler>();

/**
 * @description Register a handler asked before a route leaves Prompt Studio
 * @param {PromptStudioLeaveHandler} handler - the question of the component with unsaved input.
 * @return {() => void} disposer that removes the handler.
 * @function registerPromptStudioLeaveHandler
 */
export function registerPromptStudioLeaveHandler(
  handler: PromptStudioLeaveHandler
): () => void {
  handlers.add(handler);
  return () => {
    handlers.delete(handler);
  };
}

/**
 * @description Asks before the browser Back button, a link or a page leaves Prompt Studio
 * @summary Runs the handlers registered by the open screens; a handler that answers `false`
 * cancels the navigation (the evaluator form keeps its modal and typed text when the person
 * chooses Keep editing).
 * @return {Promise<boolean>} `true` when the navigation may proceed.
 * @function leavePromptStudioGuard
 */
export const leavePromptStudioGuard: CanDeactivateFn<unknown> = async () => {
  for (const handler of [...handlers]) {
    if (!(await handler())) return false;
  }
  return true;
};
