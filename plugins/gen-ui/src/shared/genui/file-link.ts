/**
 * @module harness-genui/shared/genui/file-link
 * @description Re-export of the one file-link rule of the harness for the gen-ui guard.
 */
export {
  classifyLinkTarget,
  parseFileLink,
  resolveWorkspaceFileLink,
  type LinkTarget,
  type ParsedFileLink,
  type WorkspaceFileLink,
} from "@decaf-ts/harness-plugin-sdk/utils";
