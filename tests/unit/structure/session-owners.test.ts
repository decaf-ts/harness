/**
 * @module harness/tests/unit/structure/session-owners.test
 * @summary Every stored table of the application is classified: rows removed
 * with a conversation and the owner that removes them, rows that stay with the
 * reason, or rows that name no conversation with the reason (C16); and only
 * `SessionLogService.deleteSession` removes events and nothing updates one
 * (C17).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../..");

/** Tables whose rows leave, or are cleaned, when the conversation is deleted for good. */
const REMOVED_BY: Readonly<Record<string, string>> = {
  Attachment:
    "core AttachmentService.deleteUnscoped (cited only by this conversation; bytes when no other record shares them)",
  AutoResumeMarker:
    "session-auto-resume on workspace/session-deleted (SessionAutoResumeService.forgetSession)",
  AutoResumeRun:
    "session-auto-resume on workspace/session-deleted (items of this conversation removed; row removed when empty)",
  BrowserTabRecord:
    "browser plugin on workspace/session-deleted (BrowserTabService.removeSession)",
  CliSession:
    "providers CliConversations on workspace/session-deleted (link row only, never the CLI session file)",
  Deliverable: "core DeliverableService.deleteSession",
  Goal: "SessionLogService.deleteSession (goal snapshots are session events; GoalService.forgetSession clears the cache)",
  InboxItem: "inbox plugin on workspace/session-deleted",
  Interaction: "core InteractionService.deleteSession",
  PermissionSelection: "core PermissionPresetService.forgetSession",
  Schedule:
    "core ScheduleService.deleteSession (schedules targeting or reserved for the conversation)",
  ScheduleDelivery:
    "core ScheduleService.deleteSession (deliveries of the conversation or its schedules)",
  Session: "core SessionLogService.deleteSession",
  SessionEvent: "core SessionLogService.deleteSession",
  SessionQuotes: "files plugin on workspace/session-deleted (FileQuotesService.deleteSession)",
  TerminalInteraction:
    "terminal plugin on workspace/session-deleted (TerminalInteractionService.deleteSession)",
  WorkflowPotetoMode:
    "workflow plugin on workspace/session-deleted (WorkflowPotetoService.deleteSession)",
  WorkspaceRecord: "core WorkspaceRegistry.forgetSession",
  WorkspaceRegistryState: "core WorkspaceRegistry.forgetSession",
};

/** Tables that keep their rows after a conversation is gone, with the reason. */
const STAYS: Readonly<Record<string, string>> = {
  AuditEntry: "the activity trail only grows; rows carry no conversation text",
  DeletedSession:
    "a one-way hash of the id, so a write for a deleted conversation is refused after a restart",
  CostRow: "money already spent; rows carry no conversation text",
  MemoryEntry:
    "memory belongs to its layer (workspace/project/user), not to a conversation",
  Task: "tasks have a life of their own; a dead link shows nothing",
  TaskMessage: "the thread of a task, which has a life of its own",
  WorkflowRun: "workflow runs belong to a workflow, not a conversation",
  WorkflowRunEvent: "append-only workflow run log, not owned by a conversation",
  WorkflowTriggerEvent: "workflow trigger event log, belongs to a workflow, not a conversation",
  WorkflowTriggerRow: "workflow trigger state, belongs to a workflow, not a conversation",
};

/** Tables that name no conversation, with the reason. */
const NO_CONVERSATION: Readonly<Record<string, string>> = {
  Account: "the account of this installation, not a conversation",
  AccountSession: "a signed-in login session of the account, not a conversation",
  AgentHierarchy: "agent hierarchy definition, not a conversation",
  AgentsSettings: "plugin settings row, not a conversation",
  AgentHierarchyNode: "agent hierarchy node, not a conversation",
  AgentProfile: "studio agent profile, not a conversation",
  AgentProfileVersion: "studio agent profile snapshot, not a conversation",
  AgentRule: "agent rule definition, not a conversation",
  AutoResumeState: "single process crash-loop flag, not a conversation",
  BoardColumnRow: "board column settings of a project or all, not a conversation",
  BoardSyncRow: "board source reading log, not a conversation",
  BrandingAsset: "application branding asset, not a conversation",
  ChangeRecord: "change trail of a project or a budget, not a conversation",
  BrowserSettings: "plugin settings row, not a conversation",
  CliProfile: "CLI login profile, not a conversation",
  CliProvider: "CLI provider row, not a conversation",
  CreatorAuditEvent: "creator request audit event, not a conversation",
  CreatorRequest: "creator request, not a conversation",
  CredentialBinding: "credential binding by scope, not a conversation",
  CustomCommandRecord: "workspace/user command definition, not a conversation",
  CustomProvider: "AI provider definition, not a conversation",
  DummyNote: "reference-plugin note, not a conversation",
  DummySettings: "reference-plugin settings row, not a conversation",
  EvalCase: "eval suite case, not a conversation",
  EvalCaseResult: "eval case result, not a conversation",
  EvalRun: "eval suite run, not a conversation",
  EvalSuite: "eval suite definition, not a conversation",
  FilesSettings: "plugin settings row, not a conversation",
  GeneralSettings: "application settings row, not a conversation",
  GenuiSettings: "plugin settings row, not a conversation",
  GitSettings: "plugin settings row, not a conversation",
  HookTrustRecord: "trusted project hook file, not a conversation",
  HooksSettingsRecord: "plugin settings row, not a conversation",
  IntegrationBinding: "integration binding by scope, not a conversation",
  LastUsedModel: "last-used model per workspace, not a conversation",
  MemorySettings: "plugin settings row, not a conversation",
  MemorySkillAlias: "memory skill alias, not a conversation",
  MemorySkillVersion: "memory skill version, not a conversation",
  ModlensSettings: "plugin settings row, not a conversation",
  Project: "project definition; sessions reference a project",
  PromptEvalRun: "prompt eval run, not a conversation",
  PromptStudioCompletion: "prompt studio completion of a prompt, not a conversation",
  PromptStudioDataset: "prompt studio dataset, not a conversation",
  PromptStudioEvaluator: "prompt studio evaluator of a prompt, not a conversation",
  PromptStudioItem: "prompt studio dataset item, not a conversation",
  PromptStudioProject: "prompt studio project variables, not a conversation",
  PromptStudioPrompt: "prompt studio prompt, not a conversation",
  PromptStudioVersion: "prompt studio version of a variant, item or evaluator, not a conversation",
  ProviderDefault: "default provider/model selection, not a conversation",
  RemoteDevice: "admitted remote device, not a conversation",
  RemoteSettings: "plugin settings row, not a conversation",
  Settings: "legacy settings singleton, not a conversation",
  SidePanelSettings: "plugin settings row, not a conversation",
  SlackSettings: "plugin settings row, not a conversation",
  SkillImport: "imported skill metadata, not a conversation",
  SkillRecord: "skill catalogue record, not a conversation",
  SkillSettings: "skill preferences singleton, not a conversation",
  TaskDependency: "dependency between tasks, not a conversation",
  TeamTask: "team task, not a conversation",
  TeamTaskEvent: "team task event log, not a conversation",
  TerminalSettings: "plugin settings row, not a conversation",
  UserHookRecord: "user hook definition, not a conversation",
  VoiceSettings: "plugin settings row, not a conversation",
  WebhookSettingsForm: "plugin settings row, not a conversation",
  Workflow: "workflow definition, not a conversation",
  WorkflowPreferences: "plugin settings row, not a conversation",
  WorkflowRoleConfiguration: "workflow role routes, not a conversation",
  WorkflowVersion: "published workflow snapshot, not a conversation",
  WorkspaceChecks: "the checks of a workspace, not a conversation",
  WorkspaceCheckRun: "a run of the checks of a workspace, not of a conversation",
  WorkspaceSettings: "plugin settings row, not a conversation",
};

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(join(ROOT, dir), { withFileTypes: true })) {
    const rel = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (
        ["node_modules", "dist", "lib", "ui", "tests", "assets", ".git"].includes(
          entry.name
        )
      ) {
        continue;
      }
      out.push(...sourceFiles(rel));
    } else if (
      entry.name.endsWith(".ts") &&
      !entry.name.endsWith(".d.ts") &&
      !entry.name.endsWith(".spec.ts")
    ) {
      out.push(rel);
    }
  }
  return out;
}

function productFiles(): string[] {
  const pluginFiles = readdirSync(join(ROOT, "plugins"), { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      const src = join("plugins", entry.name, "src");
      try {
        readdirSync(join(ROOT, src));
        return sourceFiles(src);
      } catch {
        return [];
      }
    });
  return [...sourceFiles("src"), ...pluginFiles];
}

interface TableModel {
  readonly name: string;
  readonly file: string;
  readonly fields: string[];
  readonly table: string;
}

function classEnd(source: string, openBrace: number): number {
  let depth = 0;
  for (let index = openBrace; index < source.length; index += 1) {
    const char = source[index];
    if (char === "{") depth += 1;
    else if (char === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return source.length - 1;
}

function tableExpression(source: string, open: number): string | undefined {
  let depth = 0;
  let quote: string | undefined;
  for (let index = open; index < source.length; index += 1) {
    const char = source[index];
    if (quote) {
      if (char === "\\") index += 1;
      else if (char === quote) quote = undefined;
      continue;
    }
    if (char === '"' || char === "'" || char === "`") {
      quote = char;
      continue;
    }
    if (char === "(") depth += 1;
    else if (char === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(open + 1, index).trim();
    }
  }
  return undefined;
}

function tableModels(): TableModel[] {
  const models: TableModel[] = [];
  for (const file of productFiles()) {
    const source = readFileSync(join(ROOT, file), "utf8");
    if (!source.includes("@table(")) continue;
    const classRe = /export class (\w+) extends Model\b/g;
    let previousEnd = 0;
    for (const match of source.matchAll(classRe)) {
      const start = match.index ?? 0;
      const open = source.indexOf("{", start + match[0].length - 1);
      if (open === -1) continue;
      const end = classEnd(source, open);
      const between = source.slice(previousEnd, start);
      previousEnd = end + 1;
      const tableAt = between.lastIndexOf("@table(");
      if (tableAt === -1) continue;
      const expression = tableExpression(
        between,
        tableAt + "@table".length
      );
      if (!expression || expression.includes("${")) continue;
      const body = source.slice(open + 1, end);
      const fields = [
        ...body.matchAll(
          /(?:^|\n)\s{2}(?:readonly\s+)?([A-Za-z_]\w*)[?!]?\s*:/g
        ),
      ].map((entry) => entry[1]);
      models.push({
        name: match[1],
        file,
        fields,
        table: expression,
      });
    }
  }
  return models;
}

describe("session owners (C16)", () => {
  it("classifies every @table model of the application in exactly one list", () => {
    const models = tableModels();
    expect(models.length).toBeGreaterThan(0);
    const names = models.map((model) => model.name);
    expect(new Set(names).size).toBe(names.length);
    const unclaimed = models
      .filter(
        (model) =>
          !(model.name in REMOVED_BY) &&
          !(model.name in STAYS) &&
          !(model.name in NO_CONVERSATION)
      )
      .map((model) => `${model.name} (${model.file}, table ${model.table})`);
    expect(unclaimed).toEqual([]);
    const classified = {
      ...REMOVED_BY,
      ...STAYS,
      ...NO_CONVERSATION,
    };
    expect(
      Object.keys(classified).filter((name) => !names.includes(name))
    ).toEqual([]);
    const overlapping = Object.keys(REMOVED_BY).filter(
      (name) => name in STAYS || name in NO_CONVERSATION
    );
    expect(overlapping).toEqual([]);
    for (const [name, reason] of Object.entries(classified)) {
      expect(reason.trim(), `${name} has a reason`).not.toBe("");
    }
  });

  it("a field that names a conversation is never classed as naming none", () => {
    const models = tableModels();
    const misclassified = models
      .filter(
        (model) =>
          model.name in NO_CONVERSATION &&
          model.fields.some((field) =>
            /sessionids?$|sessionid$|targetsession|parentsession|pendingsession|creatorsession/i.test(
              field
            )
          )
      )
      .map((model) => `${model.name} (${model.file}, table ${model.table})`);
    expect(misclassified).toEqual([]);
  });

  it("the removal owners are present in the product", () => {
    const sources = productFiles().map((file) =>
      readFileSync(join(ROOT, file), "utf8")
    );
    expect(
      sources.some((source) => source.includes("class SessionDeletionService"))
    ).toBe(true);
    expect(
      sources.some((source) => source.includes("deleteSession(sessionId"))
    ).toBe(true);
  });
});

describe("event deletion (C17)", () => {
  it("only SessionLogService.deleteSession deletes SessionEvent rows and nothing else changes one", () => {
    const offending: string[] = [];
    for (const file of productFiles()) {
      if (file.endsWith(join("session", "SessionLogService.ts"))) continue;
      const source = readFileSync(join(ROOT, file), "utf8");
      if (
        !source.includes("SessionEvent") &&
        !source.includes("harness-session-events")
      ) {
        continue;
      }
      if (
        /\.events!?\.delete\(/.test(source) ||
        /SessionEvent[^;\n]{0,120}\.delete\(/.test(source) ||
        /(?:Repository|ModelService)\.forModel(?:<[^>]*>)?\(\s*SessionEvent\s*[,)][\s\S]{0,240}\.delete\(/.test(
          source
        ) ||
        /(?:Repository|ModelService)\.forModel(?:<[^>]*>)?\(\s*SessionEvent\s*[,)][\s\S]{0,240}\.update\(/.test(
          source
        )
      ) {
        offending.push(relative(ROOT, join(ROOT, file)));
      }
    }
    expect(offending).toEqual([]);

    const logPath = join(
      ROOT,
      "src/backend/core/session/SessionLogService.ts"
    );
    const source = readFileSync(logPath, "utf8");
    const deleteCalls = [...source.matchAll(/this\.events!?\.delete\(/g)];
    expect(deleteCalls).toHaveLength(1);
    const methodStart = source.indexOf("async deleteSession(");
    const methodEnd = source.indexOf("\n  /**", methodStart + 1);
    expect(methodStart).toBeGreaterThanOrEqual(0);
    expect(deleteCalls[0].index).toBeGreaterThan(methodStart);
    expect(deleteCalls[0].index).toBeLessThan(methodEnd);
    expect(/this\.events!?\.(update|deleteAll|upsert)\(/.test(source)).toBe(false);
  });
});
