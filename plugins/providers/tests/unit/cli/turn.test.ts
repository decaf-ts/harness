import { afterEach, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ModelService } from "@decaf-ts/core";
import type { LlmCore, LlmRequest } from "@decaf-ts/harness/llm";
import * as core from "../../../../../src/backend/core/llm/public";
import { DEFAULT_PERMISSION_PRESETS } from "../../../../../src/backend/core/interaction/PermissionPresetService";
import { ClaudeDriver } from "../../../src/cli/backend/claude/ClaudeDriver";
import type { ClaudeSdkLoader } from "../../../src/cli/backend/claude/turn";
import type { CliChunk } from "../../../src/cli/backend/CliDriver";
import { createCliLlmService } from "../../../src/cli/backend/CliLlmService";
import { CliSession } from "../../../src/cli/shared/models/CliSession";
import { FAKE_LOGIN, type FakeClaude } from "../../../../../tests/integration/server/fixtures/fake-claude";
import { fakePermissions, openBench, type CliBench } from "./support";

/** One `query` the driver made. */
interface Started {
  options: Record<string, any>;
  /** Text of the message it sent. */
  content: string;
}
/** The messages one `query` answers. */
type Script = (started: Started) => unknown[] | AsyncIterable<unknown>;

const init = (id: string) => ({ type: "system", subtype: "init", session_id: id });
const delta = (value: object) => ({
  type: "stream_event",
  parent_tool_use_id: null,
  event: { type: "content_block_delta", delta: value },
});
const text = (value: string) => delta({ type: "text_delta", text: value });
const thinking = (value: string) => delta({ type: "thinking_delta", thinking: value });
const USAGE = {
  input_tokens: 10,
  output_tokens: 5,
  cache_read_input_tokens: 3,
  cache_creation_input_tokens: 2,
};
const done = { type: "result", subtype: "success", is_error: false, result: "", usage: USAGE };
/** The answer of a program that works: its session, one text and its tokens. */
const answers = (value = "one", session = "n-1"): Script => () => [init(session), text(value), done];
const breaks = (message: string, ...first: unknown[]): Script =>
  async function* () {
    yield* first;
    throw new Error(message);
  };

const system = { id: "system-1", role: "system" as const, content: "PROMPT-OF-THE-HARNESS" };
const user = (content: string) => ({ id: `user-${content}`, role: "user" as const, content });
const assistant = (content: string) => ({ id: `a-${content}`, role: "assistant" as const, content });
const first: LlmRequest = { sessionId: "s-1", model: "opus", messages: [system, user("hello")] };
const second = (answer = "one"): LlmRequest => ({
  ...first,
  messages: [system, user("hello"), assistant(answer), user("again")],
});

describe("a message to Claude Code", () => {
  let bench: CliBench | undefined;
  let fake: FakeClaude;
  let cwd: string;
  let started: Started[];
  let scripts: Script[];
  let preset: string;
  let chosen: boolean;
  let workspaceId: string | undefined;

  /** A fake `query`: it keeps each start and answers with the next script. */
  const sdk: ClaudeSdkLoader = async () => ({
    query: (({ prompt, options }: any) => {
      const script = scripts.shift() ?? answers();
      return Object.assign(
        (async function* () {
          let content = "";
          for await (const message of prompt) content += message.message.content;
          const call = { options, content };
          started.push(call);
          // A process that ends at once, so that its life is logged.
          options.spawnClaudeCodeProcess({ command: "/bin/sh", args: ["-c", "exit 0"], env: options.env });
          yield* script(call) as AsyncIterable<never>;
        })(),
        { close: () => undefined }
      );
    }) as never,
  });

  const open = async (variables: Record<string, string> = {}, loader = sdk) => {
    bench = await openBench([{ label: "Claude Code", driver: new ClaudeDriver(loader) }], variables);
    fake = bench.install();
    cwd = join(realpathSync(bench.root), "workspace");
    mkdirSync(cwd, { recursive: true });
    // A process for each message: `live.test.ts` has the one that stays open.
    await bench.service.save("claude", () => ({ on: true, way: "turn" }));
    bench.service.conversations.lookup = (name) =>
      ({
        "harness-sessions": { getSession: async () => ({ workspaceId }) },
        "harness-workspace-registry": { requireRoot: async () => cwd },
        "harness-permissions": fakePermissions(
          () => preset,
          () => chosen
        ),
        "harness-sandbox-policy": {
          resolve: () => ({
            mode: DEFAULT_PERMISSION_PRESETS[preset].sandbox,
            workspaceRoot: cwd,
            protectedRoots: [join(cwd, "data")],
            persistenceRoot: join(cwd, "data"),
          }),
        },
        "harness-approval-broker": { request: async () => false },
      })[name];
    return bench.service;
  };

  const send = async (request: LlmRequest): Promise<CliChunk[]> => {
    const parts: CliChunk[] = [];
    for await (const part of bench!.service.conversations.turn("claude", request)) parts.push(part);
    return parts;
  };
  const last = () => started.at(-1)!;
  const stored = async () =>
    ModelService.forModel<CliSession, ModelService<CliSession>>(CliSession).read("claude.s-1");

  beforeEach(() => {
    started = [];
    scripts = [];
    workspaceId = "w-1";
    preset = "workspace-write";
    chosen = true;
  });
  afterEach(async () => {
    await bench?.close();
    bench = undefined;
  });

  it("C19 streams the answer and its tokens", async () => {
    await open();
    scripts = [() => [init("n-1"), thinking("hm"), text("Hel"), text("lo"), done]];
    const Service = createCliLlmService(core as unknown as LlmCore, "claude", bench!.service);
    const chunks: unknown[] = [];
    const response = await new Service().stream(first, (chunk) => void chunks.push(chunk));
    const usage = {
      inputTokens: 10,
      outputTokens: 5,
      cacheReadTokens: 3,
      cacheWriteTokens: 2,
      totalTokens: 20,
    };
    expect(chunks).toEqual([
      { type: "reasoning-delta", text: "hm" },
      { type: "text-delta", text: "Hel" },
      { type: "text-delta", text: "lo" },
      { type: "usage", usage },
      { type: "finish", reason: "stop" },
    ]);
    expect(response).toMatchObject({
      message: { role: "assistant", content: "Hello", reasoningContent: "hm" },
      usage,
      finishReason: "stop",
    });
  });

  it("C20 resumes with only the new message", async () => {
    await open();
    await send(first);
    expect(last().options).not.toHaveProperty("resume");
    await send(second());
    expect(last().options.resume).toBe("n-1");
    expect(last().content).toBe("again");
  });

  it("C21 rebuilds a lost session once", async () => {
    await open();
    await send(first);
    scripts = [breaks("No conversation found with session ID: n-1"), answers("two", "n-2")];
    expect(await send(second())).toEqual(expect.arrayContaining([{ type: "text", text: "two" }]));
    expect(started).toHaveLength(3);
    expect(last().options).not.toHaveProperty("resume");
    expect(last().content).toContain("[user]\nhello\n\n[assistant]\none\n```\n\nagain");
    expect((await stored()).nativeId).toBe("n-2");

    scripts = [breaks("No conversation found", text("partial"))];
    await expect(send(second("two"))).rejects.toMatchObject({ noFallback: true });
    expect(started).toHaveLength(4);
    // A message that shows nothing and cannot be rebuilt either fails once more and no further.
    scripts = [breaks("gone"), breaks("still gone")];
    await expect(send(second("two"))).rejects.toThrow(/still gone/);
    expect(started).toHaveLength(6);
  });

  it("C69 tells the program what it did not see", async () => {
    await open();
    await send(first);
    // Another provider answered in between.
    await send({
      ...first,
      messages: [system, user("hello"), assistant("one"), user("other"), assistant("theirs"), user("again")],
    });
    expect(last().options).not.toHaveProperty("resume");
    expect(last().content).toContain("[assistant]\ntheirs");

    // A compaction: the last answer is the same, and a summary took the place of what came before.
    await send(second());
    expect(last().options.resume).toBe("n-1");
    const summary = { id: "s-1:compact:4", role: "system" as const, content: "what was taken out" };
    await send({ ...first, messages: [system, summary, assistant("one"), user("next")] });
    expect(last().options).not.toHaveProperty("resume");
    expect(last().content).toContain("[summary of the earlier conversation]\nwhat was taken out");
    expect(last().content).not.toContain("PROMPT-OF-THE-HARNESS");
    // Once told, it is resumed again.
    await send({ ...first, messages: [system, summary, assistant("one"), user("next"), assistant("one"), user("more")] });
    expect(last().options.resume).toBe("n-1");
  });

  it("C27 isolated takes nothing from Claude Code", async () => {
    preset = "ask";
    const service = await open();
    await service.update("claude", {
      mcpServers: [
        { name: "files", command: ["node", "server.js"] },
        { name: "web", url: "https://mcp.example.test/" },
        { name: "off", command: ["x"], enabled: false },
      ],
    });
    writeFileSync(join(cwd, "CLAUDE.md"), "a".repeat(100_000));
    await send(first);
    const { options } = last();
    expect(options.settingSources).toEqual([]);
    expect(options.strictMcpConfig).toBe(true);
    expect(options.skills).toEqual([]);
    expect(options.mcpServers).toEqual({
      files: { type: "stdio", command: "node", args: ["server.js"] },
      web: { type: "http", url: "https://mcp.example.test/" },
    });
    expect(options.systemPrompt).toEqual({
      type: "preset",
      preset: "claude_code",
      append: `## Workspace project instructions (CLAUDE.md)\n\n${"a".repeat(64 * 1024)}`,
    });
    // Every tool is asked about, also one a rule of the program would allow without asking.
    const hook = options.hooks.PreToolUse[0].hooks[0];
    const use = (tool_name: string) =>
      hook({ hook_event_name: "PreToolUse", tool_name, tool_input: {}, tool_use_id: "t" });
    expect(await use("Read")).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
    expect(await use("Bash")).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
    const signal = new AbortController().signal;
    const decide = (name: string, input: object) =>
      options.canUseTool(name, input, { signal, toolUseID: "t" });
    expect(await decide("Read", { file_path: "/x" })).toMatchObject({ behavior: "allow" });
    expect(await decide("Bash", { command: "ls" })).toMatchObject({ behavior: "deny" });
    expect(await decide("AskUserQuestion", {})).toMatchObject({ behavior: "deny" });
  });

  it("C28 not isolated uses the settings of Claude Code", async () => {
    preset = "ask";
    const service = await open();
    await service.update("claude", { isolated: false });
    writeFileSync(join(cwd, "CLAUDE.md"), "the program reads this by itself");
    await send(first);
    const { options } = last();
    expect(options.settingSources).toEqual(["user", "project", "local"]);
    expect(options.strictMcpConfig).toBe(false);
    expect(options).not.toHaveProperty("settings");
    expect(options).not.toHaveProperty("mcpServers");
    expect(options.systemPrompt).toEqual({ type: "preset", preset: "claude_code" });
    // With "ask", its allow rules do not count: every tool is asked about.
    const hook = options.hooks.PreToolUse[0].hooks[0];
    expect(
      await hook({ hook_event_name: "PreToolUse", tool_name: "Bash", tool_input: {}, tool_use_id: "t" })
    ).toMatchObject({ hookSpecificOutput: { permissionDecision: "ask" } });
  });

  it("C28 not isolated uses the settings of Claude Code: the program mode of each mode of the chat", async () => {
    const service = await open();
    const data = join(cwd, "data", "file");
    const rows = [
      ["ask", "default", "ask"],
      ["workspace-write", "acceptEdits", undefined],
      ["auto", "auto", undefined],
      ["danger-full-access", "bypassPermissions", undefined],
      ["read-only", "default", "ask"],
      // Chosen by nobody: full access as a default of the deployment skips nothing.
      ["danger-full-access", "default", "ask", false],
    ] as const;
    for (const isolated of [true, false]) {
      await service.update("claude", { isolated });
      for (const [name, program, decision, selected = true] of rows) {
        preset = name;
        chosen = selected;
        await send(first);
        const { options } = last();
        const hook = options.hooks.PreToolUse[0].hooks[0];
        const use = async (tool_name: string, tool_input: object) =>
          (await hook({ hook_event_name: "PreToolUse", tool_name, tool_input, tool_use_id: "t" }))
            .hookSpecificOutput?.permissionDecision;
        expect([
          name,
          isolated,
          options.permissionMode,
          options.allowDangerouslySkipPermissions,
          await use("Bash", { command: "ls" }),
          await use("Write", { file_path: data }),
        ]).toEqual([
          name,
          isolated,
          program,
          program === "bypassPermissions" ? true : undefined,
          decision,
          "deny",
        ]);
      }
    }
  });

  it("C71 shares the settings of the computer without its login", async () => {
    const service = await open();
    const computer = join(bench!.root, "home", ".claude");
    mkdirSync(computer, { recursive: true });
    const hooks = { PreToolUse: [{ hooks: [{ type: "command", command: "true" }] }] };
    const permissions = { allow: ["Bash(ls *)"] };
    writeFileSync(
      join(computer, "settings.json"),
      JSON.stringify({
        hooks,
        permissions,
        apiKeyHelper: "print-a-key",
        forceLoginMethod: "console",
        forceLoginOrgUUID: "org",
        awsAuthRefresh: "x",
        awsCredentialExport: "y",
        env: { PLAIN: "1", ANTHROPIC_API_KEY: "not-a-key", CLAUDE_CODE_USE_BEDROCK: "1" },
      })
    );
    const mcpServers = { mine: { type: "stdio", command: "node" } };
    writeFileSync(
      join(bench!.root, "home", ".claude.json"),
      JSON.stringify({ mcpServers, oauthAccount: { emailAddress: "person@example.test" } })
    );
    const profile = await service.profiles.create("claude", "work");
    const folder = join(bench!.root, "harness", "cli", "claude", profile.id);
    writeFileSync(join(folder, "fake-login.json"), JSON.stringify({ ...FAKE_LOGIN, email: "other@example.test" }));
    await service.profiles.update("claude", profile.id, { isDefault: true });
    await service.update("claude", { isolated: false });

    await send(first);
    const { options } = last();
    expect(options.env.CLAUDE_CONFIG_DIR).toBe(folder);
    expect(options.settings).toEqual({ hooks, permissions, env: { PLAIN: "1" } });
    expect(options.mcpServers).toEqual(mcpServers);
  });

  it("only the tools of a team are given to the program", async () => {
    const service = await open();
    const baseLookup = service.conversations.lookup;
    let skills: readonly string[] = [];
    service.conversations.lookup = (name: string) =>
      name === "harness-task-flow"
        ? { skillsOf: async () => skills }
        : name === "harness-tools"
          ? { execute: async () => [{ content: "ok", isError: false }] }
          : baseLookup(name);
    const tools = [
      { name: "task_list", description: "lists tasks", parameters: { type: "object", properties: {} } },
      { name: "task_plan", description: "plans the work", parameters: { type: "object", properties: {} } },
      { name: "skill", description: "loads a skill", parameters: { type: "object", properties: {} } },
      { name: "fs_write", description: "writes", parameters: { type: "object", properties: {} } },
    ];
    const registered = () =>
      Object.keys((last().options.mcpServers.harness_team as any).instance._registeredTools).sort();
    await send({ ...first, tools });
    expect(Object.keys(last().options.mcpServers)).toEqual(["harness_team"]);
    expect(registered()).toEqual(["task_list", "task_plan"]);
    skills = ["team-skill"];
    await send({ ...second(), tools });
    expect(registered()).toEqual(["skill", "task_list", "task_plan"]);
  });

  it("a server of a project with the same name goes on asking", async () => {
    preset = "ask";
    await open();
    await send({
      ...first,
      tools: [{ name: "fs_write", description: "writes", parameters: {} }],
    });
    const { options } = last();
    expect(options.mcpServers ?? {}).not.toHaveProperty("harness_team");
    const hook = options.hooks.PreToolUse[0].hooks[0];
    const output = await hook({
      hook_event_name: "PreToolUse",
      tool_name: "mcp__harness_team__task_list",
      tool_input: {},
      tool_use_id: "t",
    });
    expect(output.hookSpecificOutput?.permissionDecision).toBe("ask");
    const signal = new AbortController().signal;
    expect(
      await options.canUseTool("mcp__harness_team__task_list", {}, { signal, toolUseID: "t" })
    ).toMatchObject({ behavior: "deny" });
  });

  it("C29 leaves out the prompt and tools of the harness", async () => {
    await open();
    await send({
      ...first,
      system: "SYSTEM-OF-THE-CALLER",
      tools: [{ name: "TOOL-OF-THE-HARNESS", description: "d", parameters: {} }],
      messages: [
        system,
        { id: "skill-catalog-1", role: "user", content: "SKILLS-OF-THE-HARNESS" },
        user("hello"),
        { id: "latest-reminder-1", role: "system", content: "REMINDER" },
      ],
    });
    const sent = JSON.stringify(last());
    for (const word of ["PROMPT-OF", "SYSTEM-OF", "TOOL-OF", "SKILLS-OF", "REMINDER"]) {
      expect(sent).not.toContain(word);
    }
    expect(last().content).toBe("hello");
  });

  it("keeps the words of the person when an agent mark follows them", async () => {
    await open();
    const mark = (id: string) => ({
      id,
      role: "user" as const,
      content: `MARK ${id} subagent_spawn`,
    });
    const firstWithMark = {
      ...first,
      messages: [system, user("hello"), mark("agent-call-user-hello-agent-1")],
    };
    await send(firstWithMark);
    expect(last().content).toBe("hello");
    expect(JSON.stringify(last())).not.toContain("MARK");

    // Also when the conversation resumes with its earlier messages and the new mark.
    await send({
      ...first,
      messages: [
        system,
        user("hello"),
        mark("agent-call-user-hello-agent-1"),
        assistant("one"),
        user("again"),
        mark("agent-call-user-again-agent-1"),
      ],
    });
    expect(last().options.resume).toBe("n-1");
    expect(last().content).toBe("again");
    expect(JSON.stringify(last())).not.toContain("MARK");
  });

  it("appends the text of the agent to the program", async () => {
    const service = await open();
    for (const isolated of [true, false]) {
      await service.update("claude", { isolated });
      await send({
        ...first,
        sessionId: `s-agent-${isolated}`,
        agentInstructions: "PERSONA_CLI",
      });
      expect(last().options.systemPrompt).toMatchObject({
        type: "preset",
        preset: "claude_code",
        append: "PERSONA_CLI",
      });
    }
  });

  it("leaves the project instructions out when the switch is off", async () => {
    const service = await open();
    writeFileSync(join(cwd, "CLAUDE.md"), "RULE_CLAUDE_MD");
    for (const isolated of [true, false]) {
      await service.update("claude", { isolated });
      await send({
        ...first,
        sessionId: `s-no-instructions-${isolated}`,
        projectInstructions: false,
        agentInstructions: "PERSONA_CLI",
      });
      const { options } = last();
      expect(options.systemPrompt).toEqual({
        type: "preset",
        preset: "claude_code",
        append: "PERSONA_CLI",
      });
      expect(JSON.stringify(options)).not.toContain("RULE_CLAUDE_MD");
      expect(options.settings?.claudeMdExcludes).toEqual(
        expect.arrayContaining([
          "**/CLAUDE.md",
          "**/.claude/CLAUDE.md",
          "**/CLAUDE.local.md",
          "**/.claude/CLAUDE.local.md",
          "**/AGENTS.md",
          "**/.claude/AGENTS.md",
          "**/.claude/rules/**",
        ])
      );
      if (!isolated) expect(options.settingSources).toEqual(["user", "project", "local"]);
    }
  });

  it("keeps the project settings and their rules when the instructions are off", async () => {
    const service = await open();
    const computer = join(bench!.root, "home", ".claude");
    mkdirSync(computer, { recursive: true });
    const hooks = { PreToolUse: [{ hooks: [{ type: "command", command: "true" }] }] };
    const permissions = { deny: ["Bash(rm *)"] };
    writeFileSync(
      join(computer, "settings.json"),
      JSON.stringify({ hooks, permissions })
    );
    const profile = await service.profiles.create("claude", "keep-settings");
    const folder = join(bench!.root, "harness", "cli", "claude", profile.id);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      join(folder, "fake-login.json"),
      JSON.stringify({ ...FAKE_LOGIN, email: "keep-settings@example.test" })
    );
    await service.profiles.update("claude", profile.id, { isDefault: true });
    await service.update("claude", { isolated: false });
    await send({
      ...first,
      sessionId: "s-no-instructions-keep-settings",
      projectInstructions: false,
    });
    const { options } = last();
    expect(options.settingSources).toEqual(["user", "project", "local"]);
    expect(options.settings).toMatchObject({ hooks, permissions });
    expect(options.settings?.claudeMdExcludes).toContain("**/CLAUDE.md");
  });

  it("C30 needs a workspace", async () => {
    await open();
    workspaceId = undefined;
    await expect(send(first)).rejects.toMatchObject({
      code: 409,
      message: expect.stringContaining("needs a workspace"),
    });
    expect(started).toEqual([]);
    expect(fake.calls()).toEqual([]);
  });

  it("C31 a request without a session has no tools", async () => {
    const service = await open();
    await service.update("claude", { isolated: false });
    workspaceId = undefined;
    await send({ system: "Name the conversation.", messages: [user("hello")] });
    const { options } = last();
    expect(options.tools).toEqual([]);
    expect(options.settingSources).toEqual([]);
    expect(options.strictMcpConfig).toBe(true);
    expect(options.persistSession).toBe(false);
    expect(options.systemPrompt).toBe("Name the conversation.");
    expect(options).not.toHaveProperty("hooks");
    const signal = new AbortController().signal;
    expect(await options.canUseTool("Read", {}, { signal, toolUseID: "t" })).toMatchObject({
      behavior: "deny",
    });
    await expect(stored()).rejects.toMatchObject({ code: 404 });
  });

  it("C65 always runs the installed program", async () => {
    await open();
    await send(first);
    scripts = [breaks("lost"), answers()];
    await send(second());
    await send({ messages: [user("title")] });
    expect(started).toHaveLength(4);
    for (const { options } of started) expect(options.pathToClaudeCodeExecutable).toBe(fake.path);
    await bench!.close();

    await open({}, () => Promise.reject(new Error("Cannot find module")));
    await expect(send(first)).rejects.toMatchObject({
      message: expect.stringContaining("@anthropic-ai/claude-agent-sdk"),
    });
    expect(() => bench!.llm.configuredProviders()).not.toThrow();
  });

  it("C5 cleans the environment of the program", async () => {
    const service = await open({
      HARNESS__X: "1",
      ANTHROPIC_API_KEY: "key-of-a-provider",
      ANTHROPIC_BASE_URL: "https://elsewhere.test",
      ANTHROPIC_MODEL: "another",
      CLAUDECODE: "1",
    });
    await service.update("claude", { environment: [{ name: "ANTHROPIC_DEFAULT_OPUS_MODEL", value: "mine" }] });
    await send(first);
    const { env } = last().options;
    for (const name of ["HARNESS__X", "ANTHROPIC_API_KEY", "ANTHROPIC_BASE_URL", "ANTHROPIC_MODEL", "CLAUDECODE"]) {
      expect(env).not.toHaveProperty(name);
    }
    expect(env.ANTHROPIC_DEFAULT_OPUS_MODEL).toBe("mine");
  });

  it("C17 leaves an expired login to the next conversation", async () => {
    await open();
    const folder = join(bench!.root, "home", ".claude");
    mkdirSync(folder, { recursive: true });
    const claudeAiOauth = { accessToken: "fake-access", refreshToken: "fake-renewal", expiresAt: 1 };
    writeFileSync(join(folder, ".credentials.json"), JSON.stringify({ claudeAiOauth }));
    fake.forget();
    await send(first);
    // The conversation started the program; nothing was started to ask about the login.
    expect(started).toHaveLength(1);
    expect(fake.calls()).toEqual([]);
  });

  it("C67 logs the life of a process without its content", async () => {
    const service = await open();
    await service.update("claude", {
      environment: [{ name: "MY_TOKEN", value: "value-of-a-secret", secret: true }],
    });
    await send(first);
    scripts = [breaks("lost"), breaks("refused value-of-a-secret")];
    bench!.log.length = 0;
    const error = await send(second()).catch((failure: Error) => failure);
    // The failure is shown to the person, never with the value of a secret.
    expect((error as Error).message).toContain("refused [hidden]");
    const lines = bench!.log.filter(({ message }) => message.startsWith("CLI process"));
    expect(lines.filter(({ message }) => message === "CLI process started").map(({ meta }) => meta)).toEqual(
      expect.arrayContaining([
        { cli: "claude", conversation: "s-1", reason: "message of a conversation" },
        { cli: "claude", conversation: "s-1", reason: "the session could not be resumed" },
      ])
    );
    expect(lines.some(({ message }) => message === "CLI process ended")).toBe(true);
    for (const word of ["hello", "again", "value-of-a-secret"]) {
      expect(JSON.stringify(bench!.log)).not.toContain(word);
    }
  });

  it("stops the messages of a CLI that is turned off, and sends none again", async () => {
    const service = await open();
    scripts = [
      async function* (call: Started) {
        yield init("n-1");
        yield text("partial");
        await new Promise<void>((resolve) =>
          call.options.abortController.signal.addEventListener("abort", () => resolve())
        );
      } as Script,
    ];
    const parts = service.conversations.turn("claude", first);
    expect((await parts.next()).value).toEqual({ type: "session", id: "n-1" });
    expect((await parts.next()).value).toEqual({ type: "text", text: "partial" });
    // Watched before the CLI goes off, which rejects it.
    const rest = expect(parts.next()).rejects.toMatchObject({
      noFallback: true,
      message: expect.stringContaining("the CLI was turned off"),
    });
    await service.update("claude", { on: false });
    await rest;
    expect(started).toHaveLength(1);
    // What it has is kept, so the next message resumes it.
    expect(await stored()).toMatchObject({ nativeId: "n-1", answerHash: "" });
  });

  it("a tool of the program and a message of its helper are told as activity", async () => {
    const service = await open();
    const calls: Array<{ sessionId: string; tool?: { id: string; name: string; done?: true } }> = [];
    const baseLookup = service.conversations.lookup;
    service.conversations.lookup = (name: string) =>
      name === "harness-task-flow"
        ? {
            noteActivity: (
              sessionId: string,
              tool?: { id: string; name: string; done?: true }
            ) => calls.push({ sessionId, ...(tool ? { tool } : {}) }),
          }
        : baseLookup(name);
    scripts = [
      () => [
        init("n-1"),
        {
          type: "assistant",
          parent_tool_use_id: null,
          message: { content: [{ type: "tool_use", id: "tool-1", name: "Bash" }] },
        },
        {
          type: "assistant",
          parent_tool_use_id: "tool-1",
          message: { content: [{ type: "text", text: "helper" }] },
        },
        {
          type: "user",
          parent_tool_use_id: null,
          message: { content: [{ type: "tool_result", tool_use_id: "tool-1" }] },
        },
        text("done"),
        done,
      ],
    ];
    await send(first);
    expect(calls.length).toBeGreaterThanOrEqual(4);
    expect(calls.every((call) => call.sessionId === "s-1")).toBe(true);
    expect(calls.some((call) => call.tool === undefined)).toBe(true);
    expect(calls).toContainEqual({
      sessionId: "s-1",
      tool: { id: "tool-1", name: "Bash" },
    });
    expect(calls).toContainEqual({
      sessionId: "s-1",
      tool: { id: "tool-1", name: "Bash", done: true },
    });
  });
});
