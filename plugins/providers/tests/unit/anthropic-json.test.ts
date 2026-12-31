import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAnthropic } from "@ai-sdk/anthropic";
import * as core from "../../../../src/backend/core/llm/public";
import { createSdkAdapter } from "../../src/backend/adapters";
import { answerText, FormatServer } from "./formats-server";

const KEY = "key-of-the-row";
const MODEL = "claude-sonnet-4-5";
const messages = [{ id: "u", role: "user" as const, content: "hi" }];

describe("Anthropic JSON mode", () => {
  let server: FormatServer;

  beforeEach(async () => {
    server = await new FormatServer("anthropic-messages").start();
  });

  afterEach(async () => {
    await server.stop();
  });

  it("[C6] probes that the installed SDK ignores a responseFormat with no schema", async () => {
    const model = createAnthropic({
      baseURL: `${server.url}/api/anthropic`,
      apiKey: KEY,
    })(MODEL);

    await model.doStream({
      prompt: [{ role: "user", content: [{ type: "text", text: "hi" }] }],
      responseFormat: { type: "json" },
    });

    const body = server.requests[0].body;
    expect(body.output_config?.format).toBeUndefined();
    expect(body.tools ?? []).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ name: "json" })])
    );
    expect(body.tool_choice).not.toEqual(expect.objectContaining({ type: "tool", name: "json" }));
  });

  it("[C6] asks Anthropic for JSON output with the adapter's open-object schema and returns the JSON answer", async () => {
    server.replies.push({
      frames: answerText("anthropic-messages", '{"ok":true}'),
    });
    const Adapter = createSdkAdapter(core, "anthropic-messages") as new () => any;
    const service = new Adapter();
    await service.boot({
      provider: "row",
      baseUrl: `${server.url}/api/anthropic`,
      model: MODEL,
      apiKey: KEY,
    });

    let output = "";
    await service.stream(
      { messages, responseFormat: "json" },
      (chunk: any) => {
        if (chunk.type === "text-delta") output += chunk.text;
      }
    );

    const body = server.requests[0].body;
    const jsonTool = (body.tools ?? []).some(
      (tool: any) => tool.type === "custom" || tool.name === "json"
    );
    const jsonDirective =
      body.output_config?.format?.type === "json_schema" ||
      (jsonTool &&
        (body.tool_choice?.type === "any" ||
          (body.tool_choice?.type === "tool" && body.tool_choice?.name === "json")));
    expect(jsonDirective).toBe(true);
    expect(output).toBe('{"ok":true}');
  });
});
