/**
 * The texts our code asks for are in OUR catalogues, in English and Portuguese: the catalogue of the application and those of the
 * plugins, never the one of `@decaf-ts/for-angular`, which may drop them. Read from the files the application loads: a spec with no
 * catalogue shows the key and passes.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { uiFolders } from "../../support/ui-folders";
import { describe, it, expect } from "vitest";

/** First segments of the keys that are ours. A key of another family is the library's. */
const OURS = "harness|component\\.agent|settings|main|rewind|goal|resume|message|agent|at|shell|login|theme\\.toggle|menu";
/** A whole key between quotes. */
const KEY = new RegExp(`["'\`]((?:${OURS})(?:\\.[\\w-]+)*)["'\`]`, "g");
/** The fixed start of a key built from parts: `'harness.x.' + part` or `` `harness.x.${part}` ``. */
const PREFIX = new RegExp(`["'\`]((?:${OURS})(?:\\.[\\w-]+)*)\\.(?=["'\`]|\\$\\{)`, "g");

/** The plugins the application loads: one marked as a reference is an example to copy, and neither its code nor its texts count. */
const plugins = readdirSync("plugins").filter(
  (id) => existsSync(`plugins/${id}/package.json`) && !JSON.parse(readFileSync(`plugins/${id}/package.json`, "utf8")).decaf?.plugin?.reference,
);
/** The UI folders the application loads: the reference plugin's screens and texts do not count. */
const screens = uiFolders().filter(
  (folder) => !readdirSync("plugins").some((id) => folder.startsWith(`plugins/${id}/`) && !plugins.includes(id)),
);

/** Every source file of the screens and of what they share with the server. */
const sources = [...screens, "src/frontend/src", "src/shared", ...plugins.map((id) => `plugins/${id}/src/shared`)]
  .filter((root) => existsSync(root))
  .flatMap((root) => readdirSync(root, { recursive: true, encoding: "utf8" }).map((file) => join(root, file)))
  .filter((file) => /\.(ts|html)$/.test(file) && !/\.(spec|test|stories|d)\.ts$/.test(file))
  .filter((file) => !/\/(testing|stories|node_modules|dist)\//.test(file))
  // Comments, the names of injection tokens and the names of the slots of the shell are no keys.
  .map((file) => readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|^\s*\/\/.*$|InjectionToken(<[^(]*>)?\([^,)]*|["']shell\.(top|bottom|footer|right|absolute|actions)["']/gm, ""));

const found = (pattern: RegExp): string[] => [...new Set(sources.flatMap((code) => [...code.matchAll(pattern)].map(([, key]) => key)))].sort();
const keys = found(KEY).filter((key) => key.includes("."));
const prefixes = found(PREFIX);

/**
 * Quoted names that look like a key and have no text: names of storage, of events or of files, and keys that no catalogue ever had
 * (the screen shows the key today). This list only goes down.
 */
const NO_TEXT: readonly string[] = [
  // Storage keys, file names, slot names and ids: nothing a person reads.
  "harness.api-token", "harness.keybindings.v1", "harness.shell-layout.v1", "settings.json", "settings.local.json",
  "settings.providers.tab",
  "harness.command.compact", "harness.command.custom", "harness.command.export", "harness.command.feedback", "harness.command.goal",
  "harness.command.model", "harness.command.permission", "harness.command.plan",
  // Stored as the content of a message and replaced by the screen.
  "agent.chat.status.cancelled", "agent.chat.status.failed",
  // Attributes of decorated models that no form draws.
  "message.attachments", "message.content", "message.createdAt", "message.id", "message.role", "message.trigger.kind",
  "harness.session.id.label", "harness.session.title.label", "harness.session.title.placeholder", "harness.session.createdAt.label",
  "harness.session.updatedAt.label", "harness.session.model.label", "harness.session.model.placeholder", "harness.session.status.label",
  "harness.sessionEvent.id.label", "harness.sessionEvent.sessionId.label", "harness.sessionEvent.seq.label",
  "harness.sessionEvent.type.label", "harness.sessionEvent.payload.label", "harness.sessionEvent.ts.label",
  "harness.git.settings.id.label", "harness.terminal.interaction.actor.label",
  "harness.terminal.interaction.credentialSource.label", "settings.terminal.id.label",
];

/** Quoted keys that are the start of other keys, not a text: a layout, a translate service or a model completes them. */
const GROUPS: readonly string[] = [
  "goal.phase", "harness.ai.cli", "harness.ai.providers", "harness.board.settings", "harness.board.sources", "harness.workspaces.list.table", "settings.commands", "settings.fields",
  "settings.genui.fenceSections", "settings.preferences.busySend.options", "settings.preferences.connection.options",
  "settings.preferences.language.options", "settings.preferences.sideMenu.options", "settings.preferences.workDetail.options",
  "settings.workspace.archiveRetention.options", "settings.workspace.sidebarActions.options", "settings.workspace.sidebarCollapse.options",
];

const isText = (value: unknown): boolean => typeof value === "string" && value.trim() !== "";
const isGroup = (value: unknown): boolean => !!value && typeof value === "object";

/** The quoted names of the declaration that starts at `from` and ends at the next `;`: the members of a union or of a list. */
function declared(file: string, from: RegExp, member = /["']([\w-]+)["']/g): string[] {
  const code = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, "");
  const start = code.search(from);
  const names = start < 0 ? [] : [...code.slice(start, code.indexOf(";", start)).matchAll(member)].map(([, name]) => name);
  if (!names.length) throw new Error(`No member found in ${file} at ${from}`);
  return names;
}

const CHAT = "plugins/chat/src";
const taskStatuses = declared("plugins/core/src/ui/api/types/constants.ts", /const TASK_STATUSES/);
const approvalModes = declared("plugins/chat/src/ui/services/workspace-composer.ts", /const WORKSPACE_APPROVAL_MODES/);
const evalTabs = declared("plugins/evals/src/ui/components/harness-evals/harness-evals.page.ts", /type EvalTab/);
const commandHarnesses = declared("plugins/commands/src/shared/types.ts", /type CustomCommandHarness/);

/**
 * The members of the keys built from parts whose list the code declares, so that one missing in both languages is seen too. A key
 * built from another kind of part is only held to have the same members in the two languages.
 */
const FAMILIES: Readonly<Record<string, readonly string[]>> = {
  "harness.sessionPanel.activityStatus": declared(
    "node_modules/@decaf-ts/ui-decorators/lib/types/plugin/session-activity.d.mts",
    /const SESSION_ACTIVITY_ITEM_STATUSES/,
  ),
  "harness.graph.status": taskStatuses,
  "harness.board.status": taskStatuses,
  "harness.graph.priority": declared("plugins/core/src/ui/api/types/constants.ts", /const TASK_PRIORITIES/),
  "harness.board.source": declared("plugins/core/src/ui/api/types/tasks.ts", /type TaskSource/),
  "harness.credentials.level": declared("plugins/core/src/ui/api/types/bindings.ts", /type BindingScopeType/),
  "harness.workflow.class": declared("plugins/core/src/ui/api/types/workflows.ts", /type BlockClass/),
  "harness.workflow.badge": declared("plugins/core/src/ui/api/types/workflows.ts", /type BlockMixBadge/),
  "harness.workspaces.activity.state": [...declared("plugins/core/src/ui/api/types/workspaces.ts", /type WorkspaceSessionActivityState/), "archived"],
  "harness.workspaces.session.tool": declared("plugins/workspaces/src/ui/helpers/workspace-session-model.ts", /state: 'pending' \| 'done'/),
  "harness.ai.runners.healthState": declared("plugins/core/src/ui/api/cost-types.ts", /type HarnessRunnerHealthState/),
  "harness.ai.runners.authState": declared("plugins/core/src/ui/api/cost-types.ts", /type HarnessRunnerAuthState/).map((state) =>
    state === "not-required" ? "notRequired" : state,
  ),
  "harness.ai.runners.test.state": declared("plugins/runners/src/ui/components/harness-runners/harness-runners.page.ts", /type HarnessRunnerReadinessState/),
  "harness.evals.tab": evalTabs,
  "harness.evals.tabHint": evalTabs.filter((tab) => tab !== "overview"),
  "resume.policy.value": declared("plugins/session-auto-resume/src/ui/components/harness-recovery.types.ts", /type SessionAutoResumePolicy/),
  "resume.row.status": declared("plugins/session-auto-resume/src/ui/components/harness-recovery.types.ts", /type SessionAutoResumeStatus/),
  "harness.workspace.approval.mode": approvalModes,
  "harness.workspace.approval.description": approvalModes,
  "harness.sessionsList.time": declared("plugins/workspaces/src/ui/components/list/harness-session-list.model.ts", /type RelativeTimeBucket/),
  "harness.commands.feedback.category": declared("src/shared/commands/types.ts", /const FEEDBACK_CATEGORIES/),
  "harness.workspace.info.state": declared("src/shared/session/models.ts", /const SESSION_STATUSES/),
  "harness.workspace.info.connectors.state": declared("src/shared/session/info.ts", /type SessionConnectorState/),
  "harness.workspace.info.connectors.reason": declared("src/shared/session/info.ts", /type SessionConnectorReason/),
  "harness.workspace.info.budgetState": declared("plugins/core/src/ui/workspace/workspace-api.ts", /type HarnessBudgetState/),
  "harness.chat.plan.state": declared(`${CHAT}/ui/components/plan-table/plan-table.model.ts`, /type ChatPlanStepStatus/),
  "component.agent.chat_tool.state": declared(`${CHAT}/shared/types.ts`, /'input-streaming' \|/),
  "settings.commands.harness": commandHarnesses,
  "settings.skills.harness": commandHarnesses,
  "settings.commands.scope": declared("plugins/commands/src/shared/types.ts", /type CustomCommandScope/),
  "settings.hooks.status": declared("plugins/hooks/src/shared/contracts.ts", /type HookSourceStatus/),
  "settings.hooks.errors": declared("plugins/hooks/src/shared/settings.ts", /\| "invalid-boolean"/),
  "harness.promptStudio.importProject.notice": declared("plugins/prompt-studio/src/shared/contracts.ts", /type PromptStudioImportNoticeCode/, /"([\w-]+)"/g),
  "harness.git.selector.error": declared("plugins/git/src/ui/helpers/error-copy.ts", /const CODE_KEYS/, /: "(\w+)"/g),
  "harness.git.selector.worktree.manager.loss": declared("plugins/git/src/shared/contracts.ts", /type GitRemovalLoss/),
  "harness.ai.providers.address": declared("plugins/providers/src/shared/address.ts", /type ProviderAddressProblem/),
  "harness.ai.providers.status": declared("plugins/providers/src/ui/services/providers.service.ts", /type ProviderStatus/),
  "harness.ai.usage.account.status": declared("plugins/usage/src/ui/components/account/account.component.ts", /const STATUSES/),
  // The role of a command has no label of its own, and a replayed roundtrip is shown by a flag of its row.
  "component.agent.message.role": declared(`${CHAT}/shared/types.ts`, /type AgentChatRole\b/).filter((role) => role !== "command"),
  "component.agent.message.tool.status": declared(`${CHAT}/shared/types.ts`, /type AgentChatToolPartStatus/),
  "component.agent.chat_telemetry.status": declared(`${CHAT}/shared/types.ts`, /type AgentChatRoundtripStatus/).filter(
    (status) => status !== "replayed",
  ),
  // Written as the two sides of a condition in the screen that asks for them.
  "component.agent.chat_tool": ["hide_details", "show_details"],
  "harness.ai.runners.spec": ["yes", "no", "modeCli", "modeNative"],
  "harness.workspaces.session.tab": declared("plugins/workspaces/src/ui/undrawn/harness-workspace-session/harness-workspace-session.page.ts", /readonly tabs:/, /id: "([\w-]+)"/g),
  "harness.memory.skills.blocker": [
    ...readFileSync("plugins/core/src/ui/api/harness-memory.types.ts", "utf8").matchAll(/(?:blockedReasons|blockers)\.push\('([\w-]+)'\)/g),
  ].map(([, blocker]) => blocker),
};

/**
 * Every text and group of the given catalogues (the application and every plugin by default), by its dotted key, as the screen
 * gets them: the application wins over the plugins, except that a group of a plugin wins over a string.
 */
function catalogue(language: string, folders: readonly string[] = ["src/frontend/src/assets", ...screens]): Map<string, unknown> {
  const entries = new Map<string, unknown>();
  const visit = (node: unknown, path: string): void => {
    if (path && (!entries.has(path) || (isGroup(node) && !isGroup(entries.get(path))))) entries.set(path, node);
    if (node && typeof node === "object") for (const [key, child] of Object.entries(node)) visit(child, path ? `${path}.${key}` : key);
  };
  for (const folder of folders) {
    const file = `${folder}/i18n/${language}.json`;
    if (existsSync(file)) visit(JSON.parse(readFileSync(file, "utf8")), "");
  }
  return entries;
}

describe.each(["en", "pt"])("our texts: %s", (language) => {
  const texts = catalogue(language);
  const other = catalogue(language === "en" ? "pt" : "en");

  it("finds the keys, those of a screen of the application, of a plugin and built from parts among them", () => {
    expect(keys).toEqual(expect.arrayContaining(["settings.failure.save", "component.agent.composer.send", "harness.ai.providers.apiKeyLabel", "menu.promptStudio"]));
    expect(prefixes).toEqual(expect.arrayContaining(["component.agent.chat_tool.state", "harness.graph.status"]));
  });

  it("has a text that is not blank for every key that our code uses", () => {
    expect(keys.filter((key) => !NO_TEXT.includes(key) && !GROUPS.includes(key) && !isText(texts.get(key)))).toEqual([]);
  });

  it("lists as a group only a group that our code quotes", () => {
    expect(GROUPS.filter((key) => !isGroup(texts.get(key)) || !keys.includes(key))).toEqual([]);
  });

  it("has texts under every key built from parts", () => {
    expect(prefixes.filter((prefix) => typeof texts.get(prefix) !== "object" && !NO_TEXT.includes(prefix))).toEqual([]);
  });

  it.each(Object.entries(FAMILIES))("has a text for every member of %s", (family, members) => {
    expect(prefixes).toContain(family);
    expect(members.filter((member) => !isText(texts.get(`${family}.${member}`)))).toEqual([]);
  });

  it("has a text for every member of settings.skills.mode", () => {
    const members = declared("src/shared/skills/library.ts", /type SkillImportMode/);
    expect(members.filter((member) => !isText(texts.get(`settings.skills.mode.${member}`)))).toEqual([]);
  });

  it("has under a key built from parts every text that the other language has", () => {
    const under = (key: string): boolean => prefixes.some((prefix) => key.startsWith(`${prefix}.`));
    expect([...other.keys()].filter((key) => under(key) && isText(other.get(key)) && !isText(texts.get(key)))).toEqual([]);
  });

  it("has no empty name in the list of what has no text", () => {
    expect(NO_TEXT.filter((key) => texts.has(key) || !(keys.includes(key) || prefixes.includes(key)))).toEqual([]);
  });
});

/** The core is on every screen: its texts are registered by the always-on core plugin under those of the application. */
const CORE = "plugins/core/src/ui";
const coreKeys = [
  ...new Set(
    readdirSync(CORE, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.(ts|html)$/.test(file) && !file.endsWith(".spec.ts"))
      .map((file) => readFileSync(join(CORE, file), "utf8"))
      .concat(readFileSync("src/frontend/src/app/components/main/main.component.html", "utf8"))
      .flatMap((code) => [...code.matchAll(/["']((?:settings|main)\.[a-zA-Z.]+[a-zA-Z])["']/g)].map(([, key]) => key)),
  ),
].sort();

describe.each(["en", "pt"])("texts of the settings parts of the core: %s", (language) => {
  const texts = catalogue(language, ["src/frontend/src/assets", CORE]);

  it("finds the keys, the ones of the row of the plugin and of a failure among them", () => {
    expect(coreKeys).toEqual(expect.arrayContaining(["settings.active.label", "settings.failure.save", "settings.retry"]));
  });

  it.each(coreKeys)("has %s in the application or in the core plugin", (key) => {
    expect(isText(texts.get(key))).toBe(true);
  });
});
