import { afterEach, describe, expect } from "vitest";
import "reflect-metadata";
import { ACCOUNT_VARIABLES, MODEL_VARIABLES } from "../../../src/cli/backend/claude/environment";
import { openBench, type CliBench } from "./support";

/** The value every inherited variable that must not pass has. */
const LEAK = "leaked-value";

describe("the environment of the program", () => {
  let bench: CliBench;
  afterEach(() => bench.close());

  it("C5 cleans the environment of the program", async () => {
    expect([ACCOUNT_VARIABLES.length, MODEL_VARIABLES.length]).toEqual([12, 8]);
    const dropped = [
      "HARNESS__X",
      "HARNESS__LLM__API_KEY",
      "PLUGINS__ENABLED__0",
      "HARNESS_WEB_TOKEN",
      "ENCRYPTION_KEY",
      "DEEPSEEK_API_KEY",
      "ACME_CLOUD_API_KEY",
      ...ACCOUNT_VARIABLES,
      ...MODEL_VARIABLES,
      "CLAUDECODE",
      "CLAUDE_AGENT_SDK_MCP_NO_PREFIX",
    ];
    bench = await openBench(undefined, {
      ...Object.fromEntries(dropped.map((name) => [name, LEAK])),
      SAME_KEY_OTHER_NAME: LEAK,
      GITHUB_TOKEN: "token-of-the-user",
    });
    bench.llm.registerProvider({ kind: "llm-provider", id: "acme-cloud", models: ["m"] } as never);
    const fake = bench.install();
    await bench.service.get("claude");
    const env = fake.calls()[0].env;
    expect(dropped.filter((name) => name in env)).toEqual([]);
    expect(Object.values(env)).not.toContain(LEAK);
    expect(env.GITHUB_TOKEN).toBe("token-of-the-user");
    // The login of this computer: the program finds it by itself.
    expect(env).not.toHaveProperty("CLAUDE_CONFIG_DIR");

    fake.forget();
    await bench.service.update("claude", {
      environment: [
        { name: "ANTHROPIC_BASE_URL", value: "https://proxy.example.test" },
        { name: "ANTHROPIC_API_KEY", value: "key-of-the-user", secret: true },
      ],
    });
    expect(fake.calls()[0].env).toMatchObject({
      ANTHROPIC_BASE_URL: "https://proxy.example.test",
      ANTHROPIC_API_KEY: "key-of-the-user",
    });
  });
});
