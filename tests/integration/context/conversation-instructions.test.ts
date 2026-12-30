import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { SessionInstructionsAnswer } from "../../../src/shared/session/info";
import {
  installReporter,
  newReport,
  removeDir,
  submitReport,
} from "../../unit/core/tools/support";
import {
  bootHarness,
  postJson,
  promptsOf,
  request,
  serverUrl,
  sessionsApi,
} from "../server/server-support";
import { afterAll, beforeAll, describe, vi } from "vitest";

const RULES_SERVER = "SERVER_FOLDER_RULE_A";
const RULES_WORKSPACE = "WORKSPACE_FOLDER_RULE_B";
const RULES_CHANGED = "WORKSPACE_CHANGE_RULE_TWO";

const root = mkdtempSync(join(tmpdir(), "harness-conversation-instructions-"));
const serverDir = join(root, "server-folder");
const workspaceDir = join(root, "workspace-b");
const changeDir = join(root, "workspace-change");
const emptyDir = join(root, "workspace-empty");
const homeDir = join(root, "home");

for (const dir of [serverDir, workspaceDir, changeDir, emptyDir, homeDir]) {
  mkdirSync(dir, { recursive: true });
}
writeFileSync(join(serverDir, "AGENTS.md"), RULES_SERVER, "utf8");
writeFileSync(join(workspaceDir, "AGENTS.md"), RULES_WORKSPACE, "utf8");
writeFileSync(
  join(changeDir, "AGENTS.md"),
  "WORKSPACE_CHANGE_RULE_ONE",
  "utf8"
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = serverDir;
process.env.HARNESS__WORKSPACES__ROOTS = root;
process.env.HARNESS__HOME = homeDir;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("conversation instructions (real server)", () => {
  const reporter = installReporter("integration-conversation-instructions");
  let server: HarnessServer;
  let baseUrl = "";
  let sessionA = "";
  let sessionB = "";
  let sessionChange = "";
  let sessionEmpty = "";
  let sessionAgent = "";
  let agentProfileId = "";

  async function createWorkspace(path: string, title: string): Promise<string> {
    const response = await postJson<{
      workspace?: { workspaceId: string };
      workspaceId?: string;
    }>(`${baseUrl}/workspaces`, { path, title });
    if (response.status !== 201) {
      throw new Error(
        `POST /workspaces failed with ${response.status}: ${response.text}`
      );
    }
    const workspaceId =
      response.body.workspace?.workspaceId ?? response.body.workspaceId;
    if (!workspaceId) {
      throw new Error(`POST /workspaces returned no workspace id: ${response.text}`);
    }
    return workspaceId;
  }

  async function createSession(
    title: string,
    workspaceId?: string
  ): Promise<string> {
    const response = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions`,
      {
        title,
        model: "mock-model",
        provider: "mock",
        ...(workspaceId ? { workspaceId } : {}),
      }
    );
    if (response.status !== 201) {
      throw new Error(
        `POST /sessions failed with ${response.status}: ${response.text}`
      );
    }
    return response.body.sessionId;
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `conversation-instructions-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    const workspaceB = await createWorkspace(workspaceDir, "Workspace B");
    const workspaceChange = await createWorkspace(changeDir, "Workspace change");
    const workspaceEmpty = await createWorkspace(emptyDir, "Workspace empty");
    sessionA = await createSession("server folder");
    sessionB = await createSession("workspace b", workspaceB);
    sessionChange = await createSession("workspace change", workspaceChange);
    sessionEmpty = await createSession("workspace empty", workspaceEmpty);
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "C37 no project instructions",
      persona: "AGENT_PERSONA_C37",
      provider: "mock",
      model: "mock-model",
      projectInstructions: false,
    });
    agentProfileId = agent.id;
    const opened = await Service.get<SessionLogService>(
      "harness-sessions"
    ).createSession({
      title: "agent without project instructions",
      model: "mock-model",
      provider: "mock",
      workspaceId: workspaceB,
      agentProfileId: agent.id,
    });
    sessionAgent = opened.sessionId;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    for (const name of [
      "LLM__PROVIDER",
      "GUARD",
      "TOOLS__WORKSPACE_ROOT",
      "WORKSPACES__ROOTS",
      "HOME",
    ]) {
      delete process.env[`HARNESS__${name}`];
    }
  });

  void itReportsOnFailure(
    "each conversation has the instructions of its folder",
    async () => {
      const report = newReport();
      const prompts = promptsOf();
      const [fromServerFolder, fromWorkspace] = await Promise.all([
        prompts.assemble({ sessionId: sessionA }),
        prompts.assemble({ sessionId: sessionB }),
      ]);

      report.assertToContain(
        fromServerFolder.system,
        RULES_SERVER,
        "conversation without a workspace uses the server folder"
      );
      report.assertToBe(
        false,
        fromServerFolder.system.includes(RULES_WORKSPACE),
        "conversation without a workspace does not use the workspace folder"
      );
      report.assertToContain(
        fromWorkspace.system,
        RULES_WORKSPACE,
        "conversation in a workspace uses the workspace folder"
      );
      report.assertToBe(
        false,
        fromWorkspace.system.includes(RULES_SERVER),
        "conversation in a workspace does not use the server folder"
      );
      report.assertToContain(
        fromServerFolder.system,
        `Workspace root: ${realpathSync(serverDir)}`,
        "conversation without a workspace names the server folder"
      );
      report.assertToContain(
        fromWorkspace.system,
        `Workspace root: ${realpathSync(workspaceDir)}`,
        "conversation in a workspace names the workspace folder"
      );

      await submitReport(reporter, report, {
        data: {
          serverFolderHasOwn: fromServerFolder.system.includes(RULES_SERVER),
          workspaceHasOwn: fromWorkspace.system.includes(RULES_WORKSPACE),
        },
      });
    }
  );

  void itReportsOnFailure(
    "a changed file reaches the next turn",
    async () => {
      const report = newReport();
      const prompts = promptsOf();
      const before = await prompts.assemble({ sessionId: sessionChange });
      writeFileSync(join(changeDir, "AGENTS.md"), RULES_CHANGED, "utf8");
      const after = await prompts.assemble({ sessionId: sessionChange });
      const empty = await prompts.assemble({ sessionId: sessionEmpty });
      const workspace = await prompts.assemble({ sessionId: sessionB });

      report.assertToContain(
        before.system,
        "WORKSPACE_CHANGE_RULE_ONE",
        "first turn reads the first file text"
      );
      report.assertToContain(
        after.system,
        RULES_CHANGED,
        "next turn reads the changed file text"
      );
      report.assertToBe(
        false,
        after.system.includes("WORKSPACE_CHANGE_RULE_ONE"),
        "next turn does not keep the old file text"
      );
      report.assertToBe(
        false,
        empty.system.includes("Instructions from"),
        "a folder with no instruction file adds no section text"
      );

      const workspaceIndex = workspace.system.indexOf("Workspace root:");
      const instructionsIndex = workspace.system.indexOf(RULES_WORKSPACE);
      report.assertToBe(
        true,
        workspaceIndex >= 0 &&
          instructionsIndex > workspaceIndex,
        "the instructions stay after the earlier sections"
      );

      await submitReport(reporter, report, {
        data: {
          beforeHasFirst: before.system.includes("WORKSPACE_CHANGE_RULE_ONE"),
          afterHasSecond: after.system.includes(RULES_CHANGED),
          emptyHasInstructions: empty.system.includes("Instructions from"),
        },
      });
    }
  );

  void itReportsOnFailure(
    "the box lists the files that entered",
    async () => {
      const report = newReport();
      await promptsOf().assemble({ sessionId: sessionB });
      const listed = await request<SessionInstructionsAnswer>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionB)}/instructions`
      );
      const empty = await request<SessionInstructionsAnswer>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionEmpty)}/instructions`
      );

      report.assertToBe(200, listed.status, "instructions route answers");
      report.assertToEqual(
        [{ name: "AGENTS.md", path: "AGENTS.md" }],
        listed.body.files,
        "the box lists the file of the conversation folder"
      );
      report.assertToBe(200, empty.status, "empty instructions route answers");
      report.assertToEqual(
        [],
        empty.body.files,
        "a folder with no instruction file lists nothing"
      );

      await submitReport(reporter, report, {
        data: { listed: listed.body, empty: empty.body },
      });
    }
  );

  void itReportsOnFailure(
    "an agent without the project instructions",
    async () => {
      const report = newReport();
      const prompts = promptsOf();
      const ordinary = await prompts.assemble({ sessionId: sessionB });
      report.assertToContain(
        ordinary.system,
        RULES_WORKSPACE,
        "the conversation beside it keeps its instructions"
      );

      const row = await server.sessions.getSession(sessionAgent);
      report.assertToBe(
        agentProfileId,
        row.agentProfileId,
        "the agent conversation is marked"
      );
      const runtime = await Service.get<AgentProfileService>(
        "harness-agent-profiles"
      ).runtimeOf(agentProfileId);
      report.assertToContain(
        runtime.systemPrompt,
        "AGENT_PERSONA_C37",
        "the agent runtime has its persona"
      );
      report.assertToBe(
        false,
        runtime.projectInstructions,
        "the agent runtime says project instructions are off"
      );

      const api = await sessionsApi(server);
      const sent = await postJson(
        `${baseUrl}/sessions/${encodeURIComponent(sessionAgent)}/messages`,
        { content: "answer with no project instructions" }
      );
      report.assertToBe(201, sent.status, "agent message status");
      await api.whenIdle(sessionAgent);
      report.assertToBe(undefined, api.failureOf(sessionAgent), "agent turn failure");

      const events = await server.sessions.history(sessionAgent);
      const header = events.find((event) => event.type === "request/header");
      const system = String(
        (header?.payload as Record<string, any> | undefined)?.header?.system ??
          ""
      );
      report.assertToBe(
        false,
        system.includes(RULES_WORKSPACE),
        "agent turn leaves the workspace instruction file out"
      );
      report.assertToBe(
        false,
        system.includes(RULES_SERVER),
        "agent turn leaves the server instruction file out"
      );
      report.assertToContain(
        system,
        "AGENT_PERSONA_C37",
        "agent text still enters its turn"
      );

      const listedAgent = await request<SessionInstructionsAnswer>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionAgent)}/instructions`
      );
      report.assertToBe(200, listedAgent.status, "agent instructions route status");
      report.assertToEqual(
        [],
        listedAgent.body.files,
        "the box lists no instruction file for the agent"
      );
      const listedOrdinary = await request<SessionInstructionsAnswer>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionB)}/instructions`
      );
      report.assertToEqual(
        [{ name: "AGENTS.md", path: "AGENTS.md" }],
        listedOrdinary.body.files,
        "the conversation beside it still lists its file"
      );

      await submitReport(reporter, report, {
        data: {
          agentSystemHasInstructions: system.includes(RULES_WORKSPACE),
          listedAgent: listedAgent.body.files,
        },
      });
    }
  );
});
