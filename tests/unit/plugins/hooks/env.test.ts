import {
  childEnvironment,
  isolatedEnvironment,
} from "../../../../src/backend/core/tools/childEnvironment";
import { buildHookEnv } from "../../../../plugins/hooks/src/backend/runner/env";
import { describe, it, expect } from "vitest";

describe("hooks runner env", () => {
  it("gives the hook every server variable except filtered and internal names, with tombstones for the rest", () => {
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
      childEnvironment,
      isolatedEnvironment,
      baseEnv: {
        PATH: "/bin",
        HOME: "/home/u",
        MY_VAR: "visible",
        SSH_AUTH_SOCK: "/run/user/1/ssh-agent.sock",
        HTTPS_PROXY: "http://proxy.test:3128",
        AIRFLOW__CORE__DAGS_FOLDER: "/dags",
        OPENAI_API_KEY: "sk-secret",
        HARNESS__LLM__API_KEY: "sk-harness",
        DB_PASSWORD: "pw",
        ACCESS_TOKEN: "tok",
        lower: "no",
        UNRELATED: "visible-by-rule",
      },
    });
    expect(env).toMatchObject({
      PATH: "/bin",
      HOME: "/home/u",
      MY_VAR: "visible",
      SSH_AUTH_SOCK: "/run/user/1/ssh-agent.sock",
      HTTPS_PROXY: "http://proxy.test:3128",
      AIRFLOW__CORE__DAGS_FOLDER: "/dags",
      UNRELATED: "visible-by-rule",
      HARNESS_SESSION_ID: "sess-1",
      CLAUDE_PROJECT_DIR: "/work",
      CLAUDE_PLUGIN_ROOT: "/plug",
    });
    // The runner spreads this map over process.env, so every hidden name must
    // be present as undefined to drop the server value.
    for (const name of [
      "OPENAI_API_KEY",
      "HARNESS__LLM__API_KEY",
      "DB_PASSWORD",
      "ACCESS_TOKEN",
    ]) {
      expect(Object.prototype.hasOwnProperty.call(env, name), name).toBe(true);
      expect(env[name]).toBeUndefined();
    }
  });

  it("keeps only the explicit entries, with tombstones, without the host builders", () => {
    const env = buildHookEnv({
      sessionId: "sess-2",
      baseEnv: { PATH: "/bin", UNRELATED: "hidden" },
    });
    expect(env).toEqual({
      PATH: undefined,
      UNRELATED: undefined,
      HARNESS_SESSION_ID: "sess-2",
    });
  });
});
