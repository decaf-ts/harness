import {
  CODEX_HOOK_EVENTS,
  CLAUDE_CODE_HOOK_EVENTS,
  MAX_ADDITIONAL_CONTEXT_CHARS,
  MAX_HOOK_OUTPUT_BYTES,
  capAdditionalContext,
  decodeHookOutput,
  evaluateMatcher,
  evaluateTargetMatcher,
  mergeHookOutputs,
  parseHookConfig,
  resolveHookToolTargets,
  substituteCommand,
  truncateHookOutputBytes,
  type HookOutput,
} from "../../../../plugins/hooks/src/shared/index";
import { describe, it, expect } from "vitest";

function output(partial: Partial<HookOutput>): HookOutput {
  return {
    decision: "none",
    exitCode: 0,
    stderr: "",
    stdout: "",
    ...partial,
  };
}

describe("hooks shared protocol", () => {
  it("C1 parseHookConfig accepts both shapes and skips non-command handlers", () => {
    const groups = [
      {
        matcher: "Bash",
        hooks: [{ type: "command", command: "echo hi" }],
      },
    ];
    const wrapped = parseHookConfig(
      { hooks: { PreToolUse: groups } },
      "claude-code"
    );
    const bare = parseHookConfig({ PreToolUse: groups }, "claude-code");
    expect(wrapped.events).toEqual(bare.events);
    expect(wrapped.events.PreToolUse).toEqual([
      { matcher: "Bash", hooks: [{ command: "echo hi" }] },
    ]);
    expect(wrapped.skipped).toBe(0);

    const unknown = parseHookConfig(
      { Notification: groups, SessionEnd: groups },
      "claude-code"
    );
    expect(unknown.events).toEqual({});
    expect(unknown.skipped).toBe(0);

    const skipped = parseHookConfig(
      {
        PreToolUse: [
          {
            hooks: [
              { type: "http", command: "x" },
              { type: "mcp_tool", command: "x" },
              { type: "prompt", command: "x" },
              { type: "agent", command: "x" },
              { type: "command", command: "echo run" },
            ],
          },
        ],
      },
      "claude-code"
    );
    expect(skipped.skipped).toBe(4);
    expect(skipped.events.PreToolUse).toEqual([
      { hooks: [{ command: "echo run" }] },
    ]);
    expect(CLAUDE_CODE_HOOK_EVENTS).toContain("SubagentStart");
    expect(CODEX_HOOK_EVENTS).not.toContain("SubagentStart");
  });

  it("C2 matcher modes and invalid regex", () => {
    expect(evaluateMatcher("Edit|Write", "Write", "claude-code").matched).toBe(
      true
    );
    expect(
      evaluateMatcher("Edit|Write", "WriteFile", "claude-code").matched
    ).toBe(false);
    expect(evaluateMatcher("mcp__.*", "mcp__x__y", "claude-code").matched).toBe(
      true
    );
    for (const sentinel of [undefined, "", "*"]) {
      expect(evaluateMatcher(sentinel, "anything", "claude-code").matched).toBe(
        true
      );
      expect(evaluateMatcher(sentinel, "anything", "codex").matched).toBe(true);
    }
    // Codex treats every pattern as an unanchored regex.
    expect(evaluateMatcher("Bash", "myBashTool", "codex").matched).toBe(true);
    expect(evaluateMatcher("Bash", "myBashTool", "claude-code").matched).toBe(
      false
    );
    const invalid = evaluateMatcher("[", "anything", "claude-code");
    expect(invalid.matched).toBe(false);
    expect(invalid.warning).toEqual(expect.stringContaining("invalid"));
    const parsed = parseHookConfig(
      { PreToolUse: [{ matcher: "[", hooks: [{ command: "echo x" }] }] },
      "codex"
    );
    expect(parsed.events.PreToolUse).toHaveLength(1);
    expect(parsed.warnings.some((line) => line.includes("invalid"))).toBe(true);
  });

  it("C3 decodeHookOutput exit codes and JSON fields", () => {
    const blocked = decodeHookOutput(2, "", "  no rm here \n");
    expect(blocked.decision).toBe("block");
    expect(blocked.reason).toBe("no rm here");

    const permission = decodeHookOutput(
      0,
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: "deny",
          permissionDecisionReason: "no writes",
          additionalContext: "extra",
          updatedInput: { path: "x" },
        },
      }),
      "",
      { expectedEventName: "PreToolUse" }
    );
    expect(permission.decision).toBe("deny");
    expect(permission.reason).toBe("no writes");
    expect(permission.additionalContext).toBe("extra");
    expect(permission.updatedInput).toEqual({ path: "x" });

    const mismatch = decodeHookOutput(
      0,
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          permissionDecision: "deny",
          additionalContext: "nope",
        },
      }),
      "",
      { expectedEventName: "PreToolUse" }
    );
    expect(mismatch.decision).toBe("none");
    expect(mismatch.hookEventName).toBe("PostToolUse");
    expect(mismatch.additionalContext).toBeUndefined();

    const legacy = decodeHookOutput(
      0,
      JSON.stringify({
        decision: "block",
        reason: "stop here",
        continue: false,
        stopReason: "halt",
        systemMessage: "a warning",
      }),
      ""
    );
    expect(legacy.decision).toBe("block");
    expect(legacy.reason).toBe("stop here");
    expect(legacy.continue).toBe(false);
    expect(legacy.stopReason).toBe("halt");
    expect(legacy.systemMessage).toBe("a warning");

    expect(decodeHookOutput(0, "plain stdout", "").decision).toBe("none");
    const exit1 = decodeHookOutput(1, "", "bad");
    expect(exit1.decision).toBe("none");
    expect(exit1.warning).toEqual(expect.any(String));
    const spawn = decodeHookOutput(null, "", "spawn ENOENT");
    expect(spawn.decision).toBe("none");
    expect(spawn.warning).toEqual(expect.any(String));
    const timedOut = decodeHookOutput(null, "", "", { timedOut: true });
    expect(timedOut.decision).toBe("none");
    expect(timedOut.timedOut).toBe(true);
    expect(timedOut.warning).toEqual(expect.any(String));
  });

  it("C4 mergeHookOutputs precedence and order", () => {
    const allow = output({ decision: "allow", reason: "allow it" });
    const ask = output({ decision: "ask", reason: "ask it" });
    const deny = output({ decision: "deny", reason: "deny it" });
    expect(mergeHookOutputs([allow, ask, deny]).decision).toBe("deny");
    expect(mergeHookOutputs([allow, ask, deny]).reason).toBe("deny it");
    expect(mergeHookOutputs([allow, ask]).decision).toBe("ask");
    expect(mergeHookOutputs([ask, deny]).decision).toBe("deny");
    expect(mergeHookOutputs([output({ decision: "block" })]).decision).toBe(
      "deny"
    );
    expect(mergeHookOutputs([]).decision).toBe("none");

    const merged = mergeHookOutputs([
      output({
        decision: "none",
        continue: false,
        stopReason: "first stop",
        additionalContext: "one",
      }),
      output({
        decision: "none",
        continue: false,
        stopReason: "second stop",
        additionalContext: "two",
      }),
    ]);
    expect(merged.stop).toBe(true);
    expect(merged.stopReason).toBe("first stop");
    expect(merged.additionalContext).toBe("one\ntwo");
  });

  it("C6 substituteCommand quotes substituted paths", () => {
    const command = "run ${CLAUDE_PROJECT_DIR}/x && echo ${CLAUDE_PLUGIN_ROOT}";
    const substituted = substituteCommand(command, {
      projectDir: "/tmp/a'b c",
      pluginRoot: "/opt/plug in",
    });
    expect(substituted).toBe(
      "run '/tmp/a'\\''b c'/x && echo '/opt/plug in'"
    );
    expect(substituteCommand("plain ${CLAUDE_PROJECT_DIR}", {})).toBe(
      "plain ${CLAUDE_PROJECT_DIR}"
    );
  });

  it("C29 output and context caps", () => {
    const big = "a".repeat(2 * 1024 * 1024);
    const cut = truncateHookOutputBytes(big);
    expect(Buffer.byteLength(cut, "utf8")).toBe(MAX_HOOK_OUTPUT_BYTES);
    expect(cut.length).toBe(MAX_HOOK_OUTPUT_BYTES);

    const multibyte = "é".repeat(1024 * 1024);
    const cutMultibyte = truncateHookOutputBytes(multibyte, 1024 * 1024 + 1);
    expect(Buffer.byteLength(cutMultibyte, "utf8")).toBeLessThanOrEqual(
      1024 * 1024 + 1
    );
    expect(cutMultibyte.endsWith("é")).toBe(true);

    const longContext = "c".repeat(MAX_ADDITIONAL_CONTEXT_CHARS + 50);
    const decoded = decodeHookOutput(
      0,
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: longContext,
        },
      }),
      "",
      { expectedEventName: "PostToolUse" }
    );
    expect(decoded.additionalContext).toHaveLength(MAX_ADDITIONAL_CONTEXT_CHARS);
    expect(capAdditionalContext(longContext)).toHaveLength(
      MAX_ADDITIONAL_CONTEXT_CHARS
    );
  });

  it("C29 merged context stays capped after the join", () => {
    const merged = mergeHookOutputs([
      output({ additionalContext: "a".repeat(6_000) }),
      output({ additionalContext: "b".repeat(6_000) }),
    ]);
    expect(merged.additionalContext).toHaveLength(MAX_ADDITIONAL_CONTEXT_CHARS);
    expect(merged.additionalContext.startsWith("a".repeat(6_000))).toBe(true);
  });

  it("C38 Claude tool names map to the harness tools", () => {
    const root = "/work/space";
    const shell = resolveHookToolTargets(
      "shell",
      { argv: ["bash", "-c", "rm -rf ~", "safe"] },
      root
    )[0];
    expect(shell.claudeName).toBe("Bash");
    expect(shell.toolInput.command).toBe("bash -c 'rm -rf ~' safe");

    const job = resolveHookToolTargets(
      "job_create",
      { argv: ["npm", "test"] },
      root
    )[0];
    expect(job.claudeName).toBe("Bash");
    expect(job.toolInput.command).toBe("npm test");

    const bashPersistent = resolveHookToolTargets(
      "bash_persistent",
      { command: "ls -la" },
      root
    )[0];
    expect(bashPersistent.claudeName).toBe("Bash");
    expect(bashPersistent.toolInput.command).toBe("ls -la");

    const ptyWrite = resolveHookToolTargets(
      "pty",
      { action: "write", data: "echo hi\n" },
      root
    )[0];
    expect(ptyWrite.claudeName).toBe("Bash");
    expect(ptyWrite.toolInput.command).toBe("echo hi\n");
    const ptyRead = resolveHookToolTargets("pty", { action: "read" }, root)[0];
    expect(ptyRead.claudeName).toBe("pty");

    expect(resolveHookToolTargets("fs_write", { path: "a.txt" }, root)[0]).toMatchObject({
      claudeName: "Write",
      toolInput: { path: "a.txt", file_path: "/work/space/a.txt" },
    });
    expect(resolveHookToolTargets("fs_edit", { path: "a.txt" }, root)[0].claudeName).toBe(
      "Edit"
    );
    expect(resolveHookToolTargets("str_replace", { path: "/x/y.txt" }, root)[0]).toMatchObject({
      claudeName: "Edit",
      toolInput: { file_path: "/x/y.txt" },
    });
    expect(resolveHookToolTargets("fs_read", { path: "a.txt" }, root)[0].claudeName).toBe(
      "Read"
    );
    expect(resolveHookToolTargets("glob", { pattern: "*", path: "src" }, root)[0].claudeName).toBe(
      "Glob"
    );
    expect(resolveHookToolTargets("grep", { pattern: "x" }, root)[0].claudeName).toBe("Grep");
    expect(resolveHookToolTargets("web_fetch", {}, root)[0].claudeName).toBe(
      "WebFetch"
    );
    expect(resolveHookToolTargets("web_search", {}, root)[0].claudeName).toBe(
      "WebSearch"
    );

    const patch = [
      "*** Begin Patch",
      "*** Update File: src/a.ts",
      "@@",
      "-a",
      "+b",
      "*** Add File: src/b.ts",
      "+new",
      "*** End Patch",
    ].join("\n");
    const patchTargets = resolveHookToolTargets(
      "apply_patch",
      { input: patch },
      root
    );
    expect(patchTargets).toHaveLength(2);
    expect(patchTargets.map((target) => target.claudeName)).toEqual([
      "Edit",
      "Edit",
    ]);
    expect(patchTargets.map((target) => target.toolInput.file_path)).toEqual([
      "/work/space/src/a.ts",
      "/work/space/src/b.ts",
    ]);
    expect(patchTargets[0].toolInput.input).toBe(patch);

    expect(evaluateTargetMatcher("Bash", shell, "claude-code").matched).toBe(
      true
    );
    expect(evaluateTargetMatcher("Bash", ptyWrite, "claude-code").matched).toBe(
      true
    );
    expect(evaluateTargetMatcher("Edit|Write", job, "claude-code").matched).toBe(
      false
    );
    expect(
      evaluateTargetMatcher("Edit|Write", patchTargets[0], "claude-code").matched
    ).toBe(true);
  });

  it("C39 a hook matcher matches hidden tool aliases in both directions", () => {
    const canonical = resolveHookToolTargets(
      "ask_user",
      { questions: [{ question: "Which?" }] },
      "/work/space",
      ["ask_user_question"]
    )[0];
    expect(canonical.aliases).toEqual(["ask_user_question"]);
    expect(evaluateTargetMatcher("ask_user_question", canonical, "claude-code").matched).toBe(true);
    expect(evaluateTargetMatcher("ask_user", canonical, "claude-code").matched).toBe(true);
    expect(evaluateTargetMatcher("ask_user|ask_user_question", canonical, "codex").matched).toBe(true);
  });
});
