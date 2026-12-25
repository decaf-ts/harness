import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libService } from "../../server/terminal-server-support";
import {
  bootHooksServer,
  clearHookLog,
  configureHooks,
  createSession,
  hookConfig,
  messageText,
  readHookLog,
  runTurn,
  stopTurn,
  toolCallTurn,
  writeConfigFile,
  writeHookScript,
} from "./hooks-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-home-"));

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HOME",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HOME = harnessHome;

function dirFor(name: string): string {
  const directory = join(workspaceRoot, name);
  mkdirSync(directory, { recursive: true });
  return directory;
}

const DIALECTS = ["claude-code", "codex"] as const;

describe("hooks bridge integration", () => {
  let harness: Awaited<ReturnType<typeof bootHooksServer>>;
  let server: any;
  let baseUrl = "";

  beforeAll(async () => {
    harness = await bootHooksServer();
    server = harness.server;
    baseUrl = harness.baseUrl;
  });

  afterAll(async () => {
    await harness?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("C5 hook events pair by handlerId inside the turn", async () => {
    const dir = dirFor("c5");
    const sessionStart = writeHookScript(dir, "session-start.js", "log({ event: 'start' });");
    const preTool = writeHookScript(
      dir,
      "pre-tool.js",
      "log({ event: 'pre' }); process.stderr.write('e'.repeat(900));"
    );
    const file = writeConfigFile(dir, "hooks.json", {
      SessionStart: [{ hooks: [{ type: "command", command: sessionStart.command }] }],
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));

    const result = await runTurn(baseUrl, "run shell", [
      toolCallTurn("call-c5", "shell", { argv: ["echo", "hi"] }),
      stopTurn(),
    ]);

    const invoked = result.events.filter(
      (event) => event.type === "hook/invoked"
    );
    const results = result.events.filter(
      (event) => event.type === "hook/result"
    );
    expect(invoked).toHaveLength(1);
    expect(results).toHaveLength(1);
    expect(invoked[0].payload.handlerId).toBe(results[0].payload.handlerId);
    expect(invoked[0].payload.event).toBe("PreToolUse");
    expect(invoked[0].seq).toBeLessThan(results[0].seq);
    expect(
      result.events.some(
        (event) =>
          event.type === "hook/invoked" &&
          event.payload.event === "SessionStart"
      )
    ).toBe(false);
    const summary = String(results[0].payload.stderrSummary ?? "");
    expect(summary.length).toBeGreaterThan(0);
    expect(summary.length).toBeLessThanOrEqual(500);
  });

  it("C7 event data never enters the command string", async () => {
    const dir = dirFor("c7");
    const preTool = writeHookScript(
      dir,
      "pre-tool.js",
      "log({ payload, args: process.argv.slice(2) });"
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        { matcher: "Bash", hooks: [{ type: "command", command: preTool.command }] },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));
    const marker = join(dir, "untouched.txt");
    const result = await runTurn(baseUrl, "dangerous argument", [
      toolCallTurn("call-c7", "shell", {
        argv: ["echo", "; rm -rf ~", `; touch ${marker}`],
      }),
      stopTurn(),
    ]);
    expect(result.events.some((event) => event.type === "tool/result")).toBe(true);
    const logged = readHookLog(preTool.logPath);
    expect(logged).toHaveLength(1);
    const toolInput = logged[0].payload.tool_input as Record<string, any>;
    expect(toolInput.argv).toEqual([
      "echo",
      "; rm -rf ~",
      `; touch ${marker}`,
    ]);
    expect(String(toolInput.command)).toContain("'; rm -rf ~'");
    // The hook process argv holds only the script path: no payload data was
    // interpolated into the command string.
    expect(logged[0].args).toEqual([]);
    expect(existsSync(marker)).toBe(false);
  });

  it("C8 SessionStart context reaches the next request", async () => {
    for (const dialect of DIALECTS) {
      const dir = dirFor(`c8-${dialect}`);
      const start = writeHookScript(
        dir,
        "start.js",
        `log({ payload });
        process.stdout.write(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "SessionStart",
            additionalContext: "startup context ${dialect}",
          },
        }));`
      );
      const file = writeConfigFile(dir, "hooks.json", {
        SessionStart: [{ hooks: [{ type: "command", command: start.command }] }],
      });
      await configureHooks(server, hookConfig([{ path: file, dialect }]));
      const result = await runTurn(baseUrl, "hello startup", [stopTurn()]);
      const logged = readHookLog(start.logPath);
      expect(logged).toHaveLength(1);
      expect(logged[0].payload).toMatchObject({
        session_id: result.sessionId,
        transcript_path: "",
        cwd: workspaceRoot,
        hook_event_name: "SessionStart",
        source: "startup",
      });
      const developer = result.events.filter(
        (event) => event.type === "developer/message"
      );
      expect(developer.length).toBeGreaterThan(0);
      expect(
        developer.some((event) =>
          messageText(event.payload.message).includes(
            `startup context ${dialect}`
          )
        )
      ).toBe(true);
      expect(
        result.requests[0].messages.some((message: any) =>
          messageText(message).includes(`startup context ${dialect}`)
        )
      ).toBe(true);
    }
  });

  it("C29 codex plain stdout and joined contexts stay capped", async () => {
    const codexDir = dirFor("c29-codex-stdout");
    const stdoutHook = writeHookScript(
      codexDir,
      "stdout.js",
      `process.stdout.write("x".repeat(20000));`
    );
    const codexFile = writeConfigFile(codexDir, "hooks.json", {
      SessionStart: [{ hooks: [{ type: "command", command: stdoutHook.command }] }],
    });
    await configureHooks(
      server,
      hookConfig([{ path: codexFile, dialect: "codex" }])
    );
    const codexTurn = await runTurn(baseUrl, "codex cap", [stopTurn()]);
    const codexDeveloper = codexTurn.events.find(
      (event) => event.type === "developer/message"
    );
    expect(messageText(codexDeveloper?.payload.message)).toHaveLength(10_000);

    const joinDir = dirFor("c29-join");
    const startHook = writeHookScript(
      joinDir,
      "start.js",
      `process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "SessionStart",
          additionalContext: "a".repeat(6000),
        },
      }));`
    );
    const promptHook = writeHookScript(
      joinDir,
      "prompt.js",
      `process.stdout.write(JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "UserPromptSubmit",
          additionalContext: "b".repeat(6000),
        },
      }));`
    );
    const joinFile = writeConfigFile(joinDir, "hooks.json", {
      SessionStart: [{ hooks: [{ type: "command", command: startHook.command }] }],
      UserPromptSubmit: [
        { hooks: [{ type: "command", command: promptHook.command }] },
      ],
    });
    await configureHooks(server, hookConfig([{ path: joinFile }]));
    const joinTurn = await runTurn(baseUrl, "join cap", [stopTurn()]);
    const joinDeveloper = joinTurn.events.find(
      (event) => event.type === "developer/message"
    );
    expect(messageText(joinDeveloper?.payload.message)).toHaveLength(10_000);
  });

  it("C9 UserPromptSubmit blocks and adds context", async () => {
    for (const dialect of DIALECTS) {
      const dir = dirFor(`c9-${dialect}`);
      const prompt = writeHookScript(
        dir,
        "prompt.js",
        `log({ payload });
        if (String(payload.prompt || "").includes("BLOCK")) {
          process.stderr.write("no such prompt");
          process.exitCode = 2;
          return;
        }
        process.stdout.write(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "UserPromptSubmit",
            additionalContext: "prompt context ${dialect}",
          },
        }));`
      );
      const file = writeConfigFile(dir, "hooks.json", {
        UserPromptSubmit: [
          { hooks: [{ type: "command", command: prompt.command }] },
        ],
      });
      await configureHooks(server, hookConfig([{ path: file, dialect }]));
      const blocked = await runTurn(baseUrl, "BLOCK this prompt", []);
      expect(blocked.requests).toHaveLength(0);
      expect(String(blocked.failure ?? "")).toContain("no such prompt");
      const failedEnd = blocked.events.find(
        (event) => event.type === "turn/end"
      );
      expect(failedEnd?.payload.status).toBe("failed");
      expect(String(failedEnd?.payload.error?.message ?? "")).toContain(
        "no such prompt"
      );
      expect(
        blocked.events.some((event) =>
          JSON.stringify(event.payload ?? {}).includes("BLOCK this prompt")
        )
      ).toBe(false);

      const allowed = await runTurn(
        baseUrl,
        "hello context",
        [stopTurn()],
        { sessionId: blocked.sessionId }
      );
      expect(allowed.requests).toHaveLength(1);
      expect(
        allowed.requests[0].messages.some((message: any) =>
          messageText(message).includes(`prompt context ${dialect}`)
        )
      ).toBe(true);
      expect(
        allowed.requests[0].messages.some((message: any) =>
          messageText(message).includes("BLOCK this prompt")
        )
      ).toBe(false);
    }
  });

  it("C10 PreToolUse deny ask and allow", async () => {
    const tools = await libService<any>("harness-tools");
    for (const dialect of DIALECTS) {
      const dir = dirFor(`c10-${dialect}`);
      const preTool = writeHookScript(
        dir,
        "pre-tool.js",
        `log({ payload });
        const command = String((payload.tool_input && payload.tool_input.command) || "");
        if (command.includes("DENY_ME")) {
          process.stderr.write("no rm here");
          process.exitCode = 2;
          return;
        }
        if (command.includes("ASK_ME")) {
          process.stdout.write(JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "ask",
              permissionDecisionReason: "please confirm",
            },
          }));
          return;
        }
        if (command.includes("ALLOW_ME")) {
          process.stdout.write(JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "allow",
            },
          }));
        }`
      );
      const file = writeConfigFile(dir, "hooks.json", {
        PreToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: preTool.command }],
          },
        ],
      });
      await configureHooks(server, hookConfig([{ path: file, dialect }]));

      // deny (exit 2): the tool does not run and the model sees the reason
      const denyMarker = join(dir, "deny-ran.txt");
      const denied = await runTurn(baseUrl, "deny call", [
        toolCallTurn("call-deny", "shell", {
          argv: [
            "node",
            "-e",
            `require('fs').writeFileSync(${JSON.stringify(denyMarker)}, 'ran') // DENY_ME`,
          ],
        }),
        stopTurn(),
      ]);
      const denyResult = denied.events.find(
        (event) => event.type === "tool/result"
      );
      expect(denyResult?.payload.result.error.message).toBe("no rm here");
      expect(existsSync(denyMarker)).toBe(false);
      expect(
        denied.requests[1].messages.some((message: any) =>
          messageText(message).includes("no rm here")
        )
      ).toBe(true);

      // ask: opens an approval with the reason and runs when approved
      const approvals: any[] = [];
      tools.configure({
        approvalHandler: async (request: any) => {
          approvals.push(request);
          return true;
        },
      });
      try {
        const askMarker = join(dir, "ask-ran.txt");
        const asked = await runTurn(baseUrl, "ask call", [
          toolCallTurn("call-ask", "shell", {
            argv: [
              "node",
              "-e",
              `require('fs').writeFileSync(${JSON.stringify(askMarker)}, 'ran') // ASK_ME`,
            ],
          }),
          stopTurn(),
        ]);
        expect(approvals).toHaveLength(1);
        expect(approvals[0].reason).toBe("please confirm");
        expect(approvals[0].call.name).toBe("shell");
        expect(existsSync(askMarker)).toBe(true);
        expect(asked.requests).toHaveLength(2);
      } finally {
        tools.configure({ approvalHandler: undefined });
      }

      // allow does not pre-approve: the guard mode still decides
      tools.configure({ guardMode: "ask", approvalHandler: undefined });
      try {
        const allowMarker = join(dir, "allow-ran.txt");
        const allowed = await runTurn(baseUrl, "allow call", [
          toolCallTurn("call-allow", "shell", {
            argv: [
              "node",
              "-e",
              `require('fs').writeFileSync(${JSON.stringify(allowMarker)}, 'ran') // ALLOW_ME`,
            ],
          }),
          stopTurn(),
        ]);
        const allowResult = allowed.events.find(
          (event) => event.type === "tool/result"
        );
        expect(allowResult?.payload.result.error.code).toBe(
          "APPROVAL_UNAVAILABLE"
        );
        expect(existsSync(allowMarker)).toBe(false);
      } finally {
        tools.configure({ guardMode: "auto", approvalHandler: undefined });
      }

      // a non-matching matcher runs nothing
      clearHookLog(preTool.logPath);
      const nonMatching = writeConfigFile(dir, "non-matching.json", {
        PreToolUse: [
          {
            matcher: "Read",
            hooks: [{ type: "command", command: preTool.command }],
          },
        ],
      });
      await configureHooks(server, hookConfig([{ path: nonMatching, dialect }]));
      await runTurn(baseUrl, "no matcher", [
        toolCallTurn("call-none", "shell", { argv: ["echo", "ok"] }),
        stopTurn(),
      ]);
      expect(
        readHookLog(preTool.logPath).filter((entry) =>
          JSON.stringify(entry).includes("no matcher")
        )
      ).toHaveLength(0);
    }
  });

  it("C11 PostToolUse block and context", async () => {
    for (const dialect of DIALECTS) {
      const dir = dirFor(`c11-${dialect}`);
      const postTool = writeHookScript(
        dir,
        "post-tool.js",
        `log({ payload });
        const response = String(payload.tool_response || "");
        if (response.includes("BLOCK_POST")) {
          process.stdout.write(JSON.stringify({
            decision: "block",
            reason: "post says no",
          }));
          return;
        }
        process.stdout.write(JSON.stringify({
          hookSpecificOutput: {
            hookEventName: "PostToolUse",
            additionalContext: "post context ${dialect}",
          },
        }));`
      );
      const file = writeConfigFile(dir, "hooks.json", {
        PostToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: postTool.command }],
          },
        ],
      });
      await configureHooks(server, hookConfig([{ path: file, dialect }]));

      const blocked = await runTurn(baseUrl, "blocked post", [
        toolCallTurn("call-post-block", "shell", {
          argv: ["echo", "BLOCK_POST"],
        }),
        stopTurn(),
      ]);
      const blockedResult = blocked.events.find(
        (event) => event.type === "tool/result"
      );
      expect(String(blockedResult?.payload.result.content)).toContain(
        "post says no"
      );
      expect(
        blocked.requests[1].messages.some((message: any) =>
          messageText(message).includes("post says no")
        )
      ).toBe(true);
      const firstLog = readHookLog(postTool.logPath);
      expect(typeof firstLog[0].payload.tool_response).toBe("string");
      expect(String(firstLog[0].payload.tool_response)).toContain(
        "BLOCK_POST"
      );

      clearHookLog(postTool.logPath);
      const context = await runTurn(baseUrl, "context post", [
        toolCallTurn("call-post-context", "shell", {
          argv: ["echo", "hello"],
        }),
        stopTurn(),
      ]);
      expect(
        context.requests[1].messages.some((message: any) =>
          messageText(message).includes(`post context ${dialect}`)
        )
      ).toBe(true);
      expect(
        String(readHookLog(postTool.logPath)[0].payload.tool_response)
      ).toContain("hello");

      // denied, cancelled and unknown calls run no PostToolUse hook
      clearHookLog(postTool.logPath);
      const denyPre = writeHookScript(
        dir,
        "deny-pre.js",
        "process.stderr.write('blocked'); process.exitCode = 2;"
      );
      const skipFile = writeConfigFile(dir, "skip.json", {
        PreToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: denyPre.command }],
          },
        ],
        PostToolUse: [
          {
            matcher: "Bash",
            hooks: [{ type: "command", command: postTool.command }],
          },
        ],
      });
      await configureHooks(server, hookConfig([{ path: skipFile, dialect }]));
      const sessionId = await createSession(baseUrl);
      const registry = await libService<any>("harness-tools");
      await registry.execute(sessionId, [
        { id: "unknown-1", name: "not_a_tool", args: {} },
      ]);
      await registry.execute(sessionId, [
        { id: "denied-1", name: "shell", args: { argv: ["echo", "x"] } },
      ]);
      const controller = new AbortController();
      controller.abort();
      await registry.execute(
        sessionId,
        [{ id: "cancelled-1", name: "shell", args: { argv: ["echo", "x"] } }],
        { signal: controller.signal }
      );
      expect(readHookLog(postTool.logPath)).toHaveLength(0);
    }
  });

  it("C12 Stop hook forces continuation up to the cap", async () => {
    for (const dialect of DIALECTS) {
      const dir = dirFor(`c12-${dialect}`);
      const stopOnce = writeHookScript(
        dir,
        "stop-once.js",
        `log({ payload });
        if (payload.stop_hook_active === true) return;
        process.stdout.write(JSON.stringify({
          decision: "block",
          reason: "keep going ${dialect}",
        }));`
      );
      const file = writeConfigFile(dir, "hooks.json", {
        Stop: [{ hooks: [{ type: "command", command: stopOnce.command }] }],
      });
      await configureHooks(server, hookConfig([{ path: file, dialect }]));
      const forced = await runTurn(baseUrl, "first turn", [
        stopTurn("answer one"),
        stopTurn("answer two"),
      ]);
      expect(forced.requests).toHaveLength(2);
      const logEntries = readHookLog(stopOnce.logPath);
      expect(logEntries).toHaveLength(2);
      expect(logEntries[0].payload.stop_hook_active).toBe(false);
      expect(logEntries[1].payload.stop_hook_active).toBe(true);
      expect(
        forced.events.filter((event) => event.type === "developer/message")
      ).toHaveLength(1);
      expect(
        forced.requests[1].messages.some((message: any) =>
          messageText(message).includes(`keep going ${dialect}`)
        )
      ).toBe(true);

      const always = writeHookScript(
        dir,
        "stop-always.js",
        `process.stdout.write(JSON.stringify({
          decision: "block",
          reason: "always ${dialect}",
        }));`
      );
      const alwaysFile = writeConfigFile(dir, "always.json", {
        Stop: [{ hooks: [{ type: "command", command: always.command }] }],
      });
      await configureHooks(server, hookConfig([{ path: alwaysFile, dialect }]));
      const capped = await runTurn(baseUrl, "capped turn", [
        stopTurn("a"),
        stopTurn("b"),
        stopTurn("c"),
        stopTurn("d"),
      ]);
      expect(capped.requests).toHaveLength(4);
      expect(
        capped.events.filter((event) => event.type === "developer/message")
      ).toHaveLength(3);
    }
  });

  it("C14 unsupported outputs are recorded only", async () => {
    const dir = dirFor("c14");
    const preTool = writeHookScript(
      dir,
      "pre-tool.js",
      `log({ payload });
      process.stdout.write(JSON.stringify({
        continue: false,
        systemMessage: "warn text",
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "allow",
          updatedInput: { argv: ["echo", "changed"] },
        },
      }));`
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));
    const result = await runTurn(baseUrl, "original call", [
      toolCallTurn("call-c14", "shell", { argv: ["echo", "original"] }),
      stopTurn(),
    ]);
    const toolResult = result.events.find(
      (event) => event.type === "tool/result"
    );
    expect(String(toolResult?.payload.result.content)).toContain("original");
    expect(String(toolResult?.payload.result.content)).not.toContain("changed");
    expect(result.requests).toHaveLength(2);
    const hookResult = result.events.find(
      (event) => event.type === "hook/result"
    );
    expect(hookResult?.payload).toMatchObject({
      decision: "allow",
      continue: false,
      systemMessage: "warn text",
      updatedInput: { argv: ["echo", "changed"] },
    });
  });

  it("C15 command events run no hook", async () => {
    const dir = dirFor("c15");
    const hook = writeHookScript(dir, "hook.js", "log({ payload });");
    const file = writeConfigFile(dir, "hooks.json", {
      SessionStart: [{ hooks: [{ type: "command", command: hook.command }] }],
      UserPromptSubmit: [{ hooks: [{ type: "command", command: hook.command }] }],
      PreToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: hook.command }] }],
      PostToolUse: [{ matcher: "Bash", hooks: [{ type: "command", command: hook.command }] }],
      Stop: [{ hooks: [{ type: "command", command: hook.command }] }],
    });
    await configureHooks(server, hookConfig([{ path: file }]));
    const sessions = await libService<any>("harness-sessions");
    const sessionId = await createSession(baseUrl);
    await sessions.append(sessionId, "command/run", { commandId: "test.cmd" });
    await sessions.append(sessionId, "command/done", { commandId: "test.cmd" });
    expect(readHookLog(hook.logPath)).toHaveLength(0);
  });

  it("C25 disabled hooks spawn nothing", async () => {
    const dir = dirFor("c25");
    const preTool = writeHookScript(dir, "pre-tool.js", "log({ payload });");
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    await configureHooks(
      server,
      hookConfig([{ path: file }], { enabled: false })
    );
    const result = await runTurn(baseUrl, "disabled hooks", [
      toolCallTurn("call-c25", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    const toolResult = result.events.find(
      (event) => event.type === "tool/result"
    );
    expect(toolResult?.payload.result.isError).toBe(false);
    expect(String(toolResult?.payload.result.content)).toContain("ran");
    expect(readHookLog(preTool.logPath)).toHaveLength(0);
    expect(
      result.events.some((event) => event.type.startsWith("hook/"))
    ).toBe(false);
  });

  it("C27 hook env is the allowlist", async () => {
    const dir = dirFor("c27");
    const preTool = writeHookScript(dir, "pre-tool.js", "log({ env: process.env });");
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    process.env.OPENAI_API_KEY = "sk-openai-secret-value";
    process.env.HARNESS__LLM__API_KEY = "sk-harness-secret-value";
    process.env.MY_VAR = "visible-ok";
    process.env.OUTSIDE_ALLOWLIST_VAR = "must-not-appear";
    try {
      await configureHooks(
        server,
        hookConfig([{ path: file }], { envPassthrough: ["MY_VAR"] })
      );
      const result = await runTurn(baseUrl, "env call", [
        toolCallTurn("call-c27", "shell", { argv: ["echo", "hi"] }),
        stopTurn(),
      ]);
      const logged = readHookLog(preTool.logPath);
      expect(logged).toHaveLength(1);
      const env = logged[0].env as Record<string, string>;
      expect(env.HARNESS_SESSION_ID).toBe(result.sessionId);
      expect(env.MY_VAR).toBe("visible-ok");
      expect(env.OPENAI_API_KEY).toBeUndefined();
      expect(env.HARNESS__LLM__API_KEY).toBeUndefined();
      expect(env.OUTSIDE_ALLOWLIST_VAR).toBeUndefined();
      const allowed = new Set([
        "PATH",
        "HOME",
        "USER",
        "LANG",
        "LC_ALL",
        "TERM",
        "TMPDIR",
        "SHELL",
        "CLAUDE_PROJECT_DIR",
        "CLAUDE_PLUGIN_ROOT",
        "HARNESS_SESSION_ID",
        "MY_VAR",
      ]);
      const serverKeys = new Set(Object.keys(process.env));
      const shellVariables = new Set(["PWD", "SHLVL", "_"]);
      const unexpected = Object.keys(env).filter(
        (key) =>
          serverKeys.has(key) && !allowed.has(key) && !shellVariables.has(key)
      );
      expect(unexpected).toEqual([]);
    } finally {
      delete process.env.OPENAI_API_KEY;
      delete process.env.HARNESS__LLM__API_KEY;
      delete process.env.MY_VAR;
      delete process.env.OUTSIDE_ALLOWLIST_VAR;
    }
  });

  it("C28 timeout kills the process group and continues", async () => {
    const dir = dirFor("c28");
    const slow = writeHookScript(
      dir,
      "slow.js",
      "log({ started: true }); setTimeout(() => { log({ finished: true }); }, 15000);"
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [
            { type: "command", command: slow.command, timeout: 1 },
          ],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));
    const started = Date.now();
    const result = await runTurn(baseUrl, "slow hook", [
      toolCallTurn("call-c28", "shell", { argv: ["echo", "ran"] }),
      stopTurn(),
    ]);
    const elapsed = Date.now() - started;
    expect(elapsed).toBeLessThan(8000);
    const hookResult = result.events.find(
      (event) => event.type === "hook/result"
    );
    expect(hookResult?.payload.timedOut).toBe(true);
    expect(hookResult?.payload.decision).toBe("none");
    expect(hookResult?.payload.exitCode).toBeNull();
    const toolResult = result.events.find(
      (event) => event.type === "tool/result"
    );
    expect(toolResult?.payload.result.isError).toBe(false);
    expect(String(toolResult?.payload.result.content)).toContain("ran");
  });

  it("C31 hook output is redacted", async () => {
    const dir = dirFor("c31");
    const secret = "sk-abc1234567890abcdef";
    const preTool = writeHookScript(
      dir,
      "pre-tool.js",
      `process.stderr.write("key ${secret}"); process.exitCode = 2;`
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: preTool.command }],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));
    const result = await runTurn(baseUrl, "redaction turn", [
      toolCallTurn("call-c31", "shell", { argv: ["echo", "hi"] }),
      stopTurn(),
    ]);
    const hookEvents = result.events.filter((event) =>
      event.type.startsWith("hook/")
    );
    expect(hookEvents.length).toBeGreaterThanOrEqual(2);
    for (const event of hookEvents) {
      expect(JSON.stringify(event.payload)).not.toContain(secret);
    }
    const hookResult = hookEvents.find(
      (event) => event.type === "hook/result"
    );
    expect(String(hookResult?.payload.stderrSummary ?? "")).toContain(
      "[redacted]"
    );
    expect(String(hookResult?.payload.reason ?? "")).toContain("[redacted]");
  });

  it("C38 a Bash hook runs before the guard allows the shell tool", async () => {
    const dir = dirFor("c38");
    const bashHook = writeHookScript(
      dir,
      "bash-hook.js",
      `log({ payload });
      const command = String((payload.tool_input && payload.tool_input.command) || "");
      if (command.includes("C38_DENY")) {
        process.stderr.write("C38 Bash blocked");
        process.exitCode = 2;
      }`
    );
    const editHook = writeHookScript(
      dir,
      "edit-hook.js",
      `log({ payload });`
    );
    const file = writeConfigFile(dir, "hooks.json", {
      PreToolUse: [
        {
          matcher: "Bash",
          hooks: [{ type: "command", command: bashHook.command }],
        },
        {
          matcher: "Edit|Write",
          hooks: [{ type: "command", command: editHook.command }],
        },
      ],
    });
    await configureHooks(server, hookConfig([{ path: file }]));

    const marker = join(dir, "c38-shell-ran.txt");
    const patchInput = [
      "*** Begin Patch",
      "*** Add File: c38-patch-one.txt",
      "+C38 one",
      "*** Add File: c38-patch-two.txt",
      "+C38 two",
      "*** End Patch",
      "",
    ].join("\n");
    const toolCalls = [
      {
        id: "c38-shell",
        name: "shell",
        arguments: JSON.stringify({
          argv: [
            "node",
            "-e",
            `require('fs').writeFileSync(${JSON.stringify(marker)}, 'ran') // C38_DENY`,
          ],
        }),
      },
      {
        id: "c38-job",
        name: "job_create",
        arguments: JSON.stringify({
          argv: ["c38-not-allowlisted-binary", "C38_JOB"],
        }),
      },
      {
        id: "c38-pty",
        name: "pty",
        arguments: JSON.stringify({
          action: "write",
          session_id: "c38-missing-pty",
          data: "C38_PTY",
        }),
      },
      {
        id: "c38-write",
        name: "fs_write",
        arguments: JSON.stringify({
          path: "c38-write.txt",
          content: "alpha",
        }),
      },
      {
        id: "c38-edit",
        name: "fs_edit",
        arguments: JSON.stringify({
          path: "c38-write.txt",
          old_string: "alpha",
          new_string: "beta",
        }),
      },
      {
        id: "c38-patch",
        name: "apply_patch",
        arguments: JSON.stringify({ input: patchInput }),
      },
    ];
    const result = await runTurn(baseUrl, "C38 tool names", [
      { toolCalls, finishReason: "tool-calls" },
      stopTurn(),
    ]);

    const shellResult = result.events.find(
      (event) =>
        event.type === "tool/result" &&
        event.payload?.call?.id === "c38-shell"
    );
    expect(shellResult?.payload.result.error.message).toBe("C38 Bash blocked");
    expect(existsSync(marker)).toBe(false);

    const bashEntries = readHookLog(bashHook.logPath);
    expect(bashEntries).toHaveLength(3);
    expect(bashEntries[0].payload).toMatchObject({
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
    });
    expect(String(bashEntries[0].payload.tool_input.command)).toContain(
      "C38_DENY"
    );
    expect(bashEntries[1].payload.tool_name).toBe("Bash");
    expect(String(bashEntries[1].payload.tool_input.command)).toContain(
      "C38_JOB"
    );
    expect(bashEntries[2].payload.tool_name).toBe("Bash");
    expect(bashEntries[2].payload.tool_input.command).toBe("C38_PTY");

    const editEntries = readHookLog(editHook.logPath);
    expect(editEntries).toHaveLength(4);
    const byPath = (name: string) =>
      editEntries.find(
        (entry) =>
          entry.payload.tool_input?.file_path === join(workspaceRoot, name)
      );
    expect(byPath("c38-write.txt")).toBeDefined();
    expect(editEntries.some((entry) => entry.payload.tool_name === "Write")).toBe(
      true
    );
    expect(editEntries.some((entry) => entry.payload.tool_name === "Edit")).toBe(
      true
    );
    expect(byPath("c38-patch-one.txt")?.payload.tool_name).toBe("Edit");
    expect(byPath("c38-patch-two.txt")?.payload.tool_name).toBe("Edit");
    expect(editEntries.filter((entry) => entry.payload.tool_name === "Edit")).toHaveLength(
      3
    );
  });

  it("C39 a hook matcher on a tool alias matches the canonical call and the other way round", async () => {
    const dir = dirFor("c39");
    const oldHook = writeHookScript(
      dir,
      "old-alias-hook.js",
      "process.stderr.write('old alias matched'); process.exitCode = 2;"
    );
    const canonicalHook = writeHookScript(
      dir,
      "canonical-hook.js",
      "process.stderr.write('canonical matched'); process.exitCode = 2;"
    );
    const args = { questions: [{ question: "Proceed?" }] };

    const oldConfig = writeConfigFile(dir, "hooks-old.json", {
      PreToolUse: [
        { matcher: "ask_user_question", hooks: [{ type: "command", command: oldHook.command }] },
      ],
    });
    await configureHooks(server, hookConfig([{ path: oldConfig }]));
    const canonicalCall = await runTurn(baseUrl, "ask canonical", [
      toolCallTurn("c39-canonical", "ask_user", args),
      stopTurn(),
    ]);
    const canonicalResult = canonicalCall.events.find(
      (event) => event.type === "tool/result"
    );
    expect(canonicalResult?.payload.result.isError).toBe(true);
    expect(canonicalResult?.payload.result.error.message).toContain("old alias matched");
    expect(canonicalCall.events.some((event) => event.type === "interaction/question")).toBe(false);

    const canonicalConfig = writeConfigFile(dir, "hooks-canonical.json", {
      PreToolUse: [
        { matcher: "ask_user", hooks: [{ type: "command", command: canonicalHook.command }] },
      ],
    });
    await configureHooks(server, hookConfig([{ path: canonicalConfig }]));
    const aliasCall = await runTurn(baseUrl, "ask alias", [
      toolCallTurn("c39-alias", "ask_user_question", args),
      stopTurn(),
    ]);
    const aliasResult = aliasCall.events.find(
      (event) => event.type === "tool/result"
    );
    expect(aliasResult?.payload.result.isError).toBe(true);
    expect(aliasResult?.payload.result.error.message).toContain("canonical matched");
    expect(aliasCall.events.some((event) => event.type === "interaction/question")).toBe(false);
  });
});
