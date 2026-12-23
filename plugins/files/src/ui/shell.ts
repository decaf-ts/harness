/**
 * @module harness-files/ui/shell
 * @description What the application needs from the files plugin at start
 * (`@decaf-ts/harness-files/ui/shell`).
 * @summary The full entry (`/ui`) carries the panel components; anything imported statically from it
 * lands in the first load of the client. Nothing here may import a component.
 */
export { FilesPlugin } from "./plugin";
export { provideHarnessFiles } from "./provide";
export { isFileUnsaved, moveFileText } from "./helpers/buffers";
export { fileIconName, fileIconTone } from "./helpers/tree";
export { quoteWhere } from "../shared/quotes";
export type { FileQuote } from "../shared/quotes";
export type { IFilesExtrasTransport } from "../shared/extras";
export { WORKSPACE_FILES_EXTRAS } from "./transport/extras.transport";
export { WORKSPACE_FILES_CHAT } from "./transport/chat";
export type { WorkspaceFilesChat } from "./transport/chat";
export { WORKSPACE_FILES_TABS } from "./transport/tabs";
export type { WorkspaceFilesTabs, WorkspaceFilesTarget } from "./transport/tabs";
export { WORKSPACE_FILES_TRANSPORT } from "./transport/workspace.transport";
