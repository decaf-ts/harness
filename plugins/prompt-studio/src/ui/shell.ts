/**
 * @module harness-prompt-studio/ui/shell
 * @description What the application needs from the prompt-studio plugin at start (`@decaf-ts/harness-prompt-studio/ui/shell`).
 * @summary Nothing here may import a component.
 */
export { PromptStudioPlugin } from "./plugin";
export {
  leavePromptStudioGuard,
  registerPromptStudioLeaveHandler,
} from "./services/leave.guard";
export type { PromptStudioLeaveHandler } from "./services/leave.guard";
