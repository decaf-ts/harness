/**
 * @module shared/file-link
 * @description Local file destination parsing and workspace resolution shared by the client, the server and the plugins.
 * @summary The one parser lives in `@decaf-ts/harness-plugin-sdk/utils` because a plugin build resolves the SDK and not the harness; this entry re-exports it for the server and the client.
 */
export {
  classifyLinkTarget,
  parseFileLink,
  resolveWorkspaceFileLink,
  type LinkTarget,
  type ParsedFileLink,
  type WorkspaceFileLink,
} from "@decaf-ts/harness-plugin-sdk/utils";
