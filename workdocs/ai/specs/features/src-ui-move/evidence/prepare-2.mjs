#!/usr/bin/env node
/**
 * Before part 2: the page as other plugins read it becomes a contract (`HARNESS_WORKSPACE_PAGE`), and the types of the
 * composer leave `workspace.service.ts`, so that the service moves and no plugin but the workspaces one names it.
 *   node prepare-2.mjs --root <checkout>
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
const root = resolve(process.argv[process.argv.indexOf("--root") + 1]);
const edit = (file, change) => { const old = readFileSync(join(root, file), "utf8"), next = change(old); if (next === old) throw new Error(`nothing changed in ${file}`); writeFileSync(join(root, file), next); };
const W = "src/ui/harness/workspaces";

writeFileSync(join(root, W, "workspace-page.ts"), `/**
 * @module harness-ui/workspaces/workspace-page
 * @description The Workspace page, as the plugins that are drawn in it read it.
 */
import { InjectionToken } from "@angular/core";
import type { Signal } from "@angular/core";
import type { HarnessSession, WorkspaceSummary } from "./workspace-api";

/** What a plugin may ask the open page; \`WorkspaceService\` of the workspaces plugin answers. */
export interface HarnessWorkspacePage {
  readonly workspaces: Signal<WorkspaceSummary[]>;
  readonly sessions: Signal<HarnessSession[]>;
  readonly activeWorkspaceId: Signal<string | null>;
  readonly activeSessionId: Signal<string | null>;
  /** Id the conversation not started yet will get. */
  readonly draftSessionId: Signal<string | null>;
  /** The choice of a worktree for the next conversation. */
  readonly newSessionIsolationAvailable: Signal<boolean>;
  readonly newSessionIsolate: Signal<boolean>;
  readonly newSessionIsolating: Signal<boolean>;
  setNewSessionIsolate(enabled: boolean): void;
  /** Reads the workspaces and the conversations again. */
  refresh(): Promise<void>;
  selectWorkspace(workspaceId: string, moveDraft?: boolean): Promise<void>;
  newSession(): Promise<void>;
}

/** Binds {@link HarnessWorkspacePage}; the application binds it to the service of the page. */
export const HARNESS_WORKSPACE_PAGE = new InjectionToken<HarnessWorkspacePage>("HARNESS_WORKSPACE_PAGE");
`);

// The composer, out of the service.
let moved = "";
edit(`${W}/workspace.service.ts`, (text) => {
  const take = (from, to) => { const start = text.indexOf(from), end = text.indexOf(to, start); if (start < 0 || end < 0) throw new Error(from); moved += text.slice(start, end); text = text.slice(0, start) + text.slice(end); };
  take("/** Approval mode choices offered", "/** Per-session auto-compact");
  take("/** What is written in the composer", "/** First message being prepared");
  return text
    .replace("import { HARNESS_CHAT_ENGINE }", "import type { WorkspaceApprovalMode, WorkspaceComposer, WorkspaceComposerDraft } from './workspace-composer';\nimport type { HarnessWorkspacePage } from './workspace-page';\nimport { HARNESS_CHAT_ENGINE }")
    .replace("export class WorkspaceService {", "export class WorkspaceService implements HarnessWorkspacePage {");
});
writeFileSync(join(root, W, "workspace-composer.ts"), `/**
 * @module harness-ui/workspaces/workspace-composer
 * @description What the composer of the chat and the page that places it say to each other.
 */
import type { AgentChatStagedAttachment } from "@decaf-ts/harness-chat/shared";

${moved.trimEnd()}
`);
edit("src/ui/harness/public-api.ts", (text) => text
  .replace(/export \{\s*WORKSPACE_APPROVAL_MODES,\s*WorkspaceService,\s*\} from "\.\/workspaces\/workspace\.service";/, 'export { WorkspaceService } from "./workspaces/workspace.service";\nexport { WORKSPACE_APPROVAL_MODES } from "./workspaces/workspace-composer";\nexport { HARNESS_WORKSPACE_PAGE } from "./workspaces/workspace-page";\nexport type { HarnessWorkspacePage } from "./workspaces/workspace-page";')
  .replace('export type { WorkspaceComposer, WorkspaceComposerDraft } from "./workspaces/workspace.service";', 'export type { WorkspaceApprovalMode, WorkspaceComposer, WorkspaceComposerDraft } from "./workspaces/workspace-composer";')
  .replace('export type { WorkspaceApprovalMode, WorkspaceTab } from "./workspaces/workspace.service";', 'export type { WorkspaceTab } from "./workspaces/workspace.service";'));

edit(`${W}/harness-workspace-approval-selector/harness-workspace-approval-selector.component.ts`, (text) => text
  .replace(/import \{\s*WORKSPACE_APPROVAL_MODES,\s*WorkspaceService,?\s*\} from "\.\.\/workspace\.service";/, 'import { WorkspaceService } from "../workspace.service";\nimport { WORKSPACE_APPROVAL_MODES } from "../workspace-composer";')
  .replace('import type { WorkspaceApprovalMode } from "../workspace.service";', 'import type { WorkspaceApprovalMode } from "../workspace-composer";'));

// The other plugins ask the contract.
const users = execFileSync("git", ["-C", root, "grep", "-lw", "WorkspaceService", "--", "plugins/*.ts"], { encoding: "utf8" }).split("\n").filter((file) => file && !file.startsWith("plugins/workspaces/"));
for (const file of users) edit(file, (text) => {
  const next = text.replace(/\bWorkspaceService\b/g, "HARNESS_WORKSPACE_PAGE");
  // A spec that also starts the workspaces plugin still gives the service that plugin asks for.
  if (!/\bWorkspacesPlugin\b/.test(text)) return next;
  return next
    .replace(/\{\s*provide: HARNESS_WORKSPACE_PAGE,/, (match) => `{ provide: WorkspaceService, useExisting: HARNESS_WORKSPACE_PAGE },\n        ${match}`)
    .replace(/\bHARNESS_WORKSPACE_PAGE\b/, "HARNESS_WORKSPACE_PAGE, WorkspaceService");
});
console.log(users.join("\n"));

edit("src/frontend/src/app/app.config.ts", (text) => text
  .replace("  HARNESS_WORKSPACE_NOTICES,\n", "  HARNESS_WORKSPACE_NOTICES,\n  HARNESS_WORKSPACE_PAGE,\n  WorkspaceService,\n")
  .replace("    { provide: HARNESS_WORKSPACE_NOTICES, useExisting", "    { provide: HARNESS_WORKSPACE_PAGE, useExisting: WorkspaceService },\n    { provide: HARNESS_WORKSPACE_NOTICES, useExisting"));
