import { buildHookEnv } from "../../../../plugins/hooks/src/backend/runner/env";
import { describe, it, expect } from "vitest";

describe("hooks runner env", () => {
  it("forwards only the door 5 allowlist and refuses denied passthrough names even when listed", () => {
    const env = buildHookEnv({
      sessionId: "sess-1",
      passthrough: [
        "MY_VAR",
        "OPENAI_API_KEY",
        "HARNESS__LLM__API_KEY",
        "DB_PASSWORD",
        "ACCESS_TOKEN",
        "lower",
      ],
      projectDir: "/work",
      pluginRoot: "/plug",
      baseEnv: {
        PATH: "/bin",
        HOME: "/home/u",
        MY_VAR: "visible",
        OPENAI_API_KEY: "sk-secret",
        HARNESS__LLM__API_KEY: "sk-harness",
        DB_PASSWORD: "pw",
        ACCESS_TOKEN: "tok",
        lower: "no",
        UNRELATED: "hidden",
      },
    });
    expect(env.PATH).toBe("/bin");
    expect(env.HOME).toBe("/home/u");
    expect(env.MY_VAR).toBe("visible");
    expect(env.HARNESS_SESSION_ID).toBe("sess-1");
    expect(env.CLAUDE_PROJECT_DIR).toBe("/work");
    expect(env.CLAUDE_PLUGIN_ROOT).toBe("/plug");
    expect(env.OPENAI_API_KEY).toBeUndefined();
    expect(env.HARNESS__LLM__API_KEY).toBeUndefined();
    expect(env.DB_PASSWORD).toBeUndefined();
    expect(env.ACCESS_TOKEN).toBeUndefined();
    expect(env.lower).toBeUndefined();
    expect(env.UNRELATED).toBeUndefined();
    // Every disallowed name present in the base environment is explicitly
    // cleared so ProcessManager's `{ ...process.env, ...env }` merge drops it.
    expect(Object.prototype.hasOwnProperty.call(env, "UNRELATED")).toBe(true);
  });
});
