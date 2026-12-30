import "reflect-metadata";
import { createHash } from "node:crypto";
import {
  REQUEST_SNAPSHOT_MAX_BYTES,
  REQUEST_SNAPSHOT_MAX_STRING_CHARS,
  buildRequestHeaderPayload,
} from "../../../../src/backend/core/agent/requestSnapshot";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import { describe, it, expect, vi } from "vitest";

function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function baseRequest(overrides: Partial<LlmRequest> = {}): LlmRequest {
  return {
    model: "pdm",
    messages: [
      { id: "u-1", role: "user", content: "hello" },
      { id: "a-1", role: "assistant", content: "hi" },
    ] as any,
    tools: [
      {
        name: "echo",
        description: "Echo text back",
        parameters: { type: "object", properties: { text: { type: "string" } } },
      },
    ],
    ...overrides,
  };
}

function inputFor(request: LlmRequest, overrides: Record<string, any> = {}) {
  return {
    turnId: "turn-1",
    step: 2,
    stepId: "turn-1:2",
    agentId: "agent-1",
    sessionId: "session-1",
    provider: "custom",
    model: "pdm",
    request,
    committedSystem: "committed system prompt",
    ...overrides,
  };
}

function snapshotBytes(messages: Array<{ id: string; role: string; content: string }>): number {
  return Buffer.byteLength(
    JSON.stringify({ model: "pdm", messages, toolNames: [] }),
    "utf8"
  );
}

/** Fill messages with chars so the plain snapshot JSON is exactly targetBytes. */
function messagesAtSnapshotBytes(
  targetBytes: number,
  char: string,
  count = 10
): Array<{ id: string; role: string; content: string }> {
  const messages = Array.from({ length: count }, (_, index) => ({
    id: `m-${index}`,
    role: "user",
    content: "",
  }));
  let remaining = targetBytes - snapshotBytes(messages);
  const unit = Buffer.byteLength(char, "utf8");
  for (const message of messages) {
    if (remaining <= 0) break;
    const chars = Math.min(4096, Math.floor(remaining / unit));
    if (chars <= 0) break;
    message.content = char.repeat(chars);
    remaining -= chars * unit;
  }
  if (remaining > 0) {
    const last = messages[messages.length - 1];
    if (last.content.length + remaining <= 4096) {
      last.content += "a".repeat(remaining);
      remaining = 0;
    }
  }
  expect(remaining).toBe(0);
  expect(snapshotBytes(messages)).toBe(targetBytes);
  return messages;
}

describe("request/header snapshot builder", () => {
  it("buildRequestHeaderPayload shapes header and request with only the allowed fields", () => {
    const request = baseRequest({
      toolChoice: "auto",
      temperature: 0.2,
      topP: 0.9,
      maxTokens: 1024,
      stop: ["END"],
      reasoning: { effort: "high" },
      prefix: true,
      logprobs: true,
      topLogprobs: 3,
      includeReasoningContent: true,
      fim: { prompt: "p", suffix: "s", maxTokens: 12 },
      extra: { trace: "abc" },
    });
    const payload = buildRequestHeaderPayload(inputFor(request));

    expect(payload.turnId).toBe("turn-1");
    expect(payload.step).toBe(2);
    expect(payload.stepId).toBe("turn-1:2");
    expect(payload.agentId).toBe("agent-1");
    expect(payload.sessionId).toBe("session-1");
    expect(payload.header).toEqual({
      provider: "custom",
      model: "pdm",
      system: "committed system prompt",
      tools: request.tools,
      prefix: true,
    });
    expect(payload.request).toEqual({
      model: "pdm",
      system: "committed system prompt",
      messages: request.messages,
      toolNames: ["echo"],
      toolChoice: "auto",
      temperature: 0.2,
      topP: 0.9,
      maxTokens: 1024,
      stop: ["END"],
      reasoning: { effort: "high" },
      prefix: true,
      logprobs: true,
      topLogprobs: 3,
      includeReasoningContent: true,
      fim: { prompt: "p", suffix: "s", maxTokens: 12 },
      extra: { trace: "abc" },
    });
    expect(payload.request).not.toHaveProperty("truncated");

    const minimal = buildRequestHeaderPayload(
      inputFor({
        model: "pdm",
        system: "provider system",
        messages: [{ id: "u-2", role: "user", content: "only" }] as any,
      }, { committedSystem: undefined })
    );
    expect(minimal.header).toEqual({
      provider: "custom",
      model: "pdm",
      system: "provider system",
    });
    expect(minimal.header).not.toHaveProperty("prefix");
    expect(minimal.request).toEqual({
      model: "pdm",
      system: "provider system",
      messages: [{ id: "u-2", role: "user", content: "only" }],
      toolNames: [],
    });
  });

  it("request snapshot excludes signal, sessionId and credentialScope", () => {
    const controller = new AbortController();
    const request = baseRequest({
      sessionId: "routing-session",
      signal: controller.signal,
      credentialScope: { organizationId: "org-1", projectId: "project-1" },
    } as Partial<LlmRequest>);
    const payload = buildRequestHeaderPayload(inputFor(request));

    expect(payload.request).not.toHaveProperty("signal");
    expect(payload.request).not.toHaveProperty("sessionId");
    expect(payload.request).not.toHaveProperty("credentialScope");
    expect(payload.request).not.toHaveProperty("tools");
    const serialized = JSON.stringify(payload.request);
    expect(serialized).not.toContain("routing-session");
    expect(serialized).not.toContain("credentialScope");
    expect(serialized).not.toContain("organizationId");
  });

  it("request snapshot scrubs secret patterns and secret-named fields while keeping maxTokens", () => {
    const secretText =
      "Authorization: Bearer abc.def.ghi api_key=super-secret sk-proj-abcdef123456 https://user:pass@api.example.com/v1?token=secret#frag";
    const request = baseRequest({
      system: "system Bearer sys.secret.token",
      messages: [
        { id: "u-1", role: "user", content: secretText },
      ] as any,
      tools: [
        {
          name: "echo",
          description: "Tool with Bearer tool.secret.token",
          parameters: {
            type: "object",
            properties: { apiKey: { type: "string", default: "tool-secret" } },
          },
        },
      ],
      maxTokens: 2048,
      extra: {
        apiKey: "secret-api-key",
        api_key: "secret-snake-api-key",
        Authorization: "Bearer extra.secret.token",
        Cookie: "session=cookie-secret",
        "set-cookie": "set-cookie-secret",
        token: "token-secret",
        secret: "field-secret",
        password: "password-secret",
        passwd: "passwd-secret",
        credential: "credential-secret",
        maxTokens: 512,
        headers: { "x-api-key": "nested-api-key-secret" },
        nested: { note: "keep me" },
      },
    });
    const payload = buildRequestHeaderPayload(inputFor(request));
    const serialized = JSON.stringify(payload);

    for (const forbidden of [
      "abc.def.ghi",
      "super-secret",
      "sk-proj-abcdef123456",
      "user:pass",
      "token=secret",
      "#frag",
      "sys.secret.token",
      "tool.secret.token",
      "secret-api-key",
      "secret-snake-api-key",
      "extra.secret.token",
      "cookie-secret",
      "set-cookie-secret",
      "token-secret",
      "field-secret",
      "password-secret",
      "passwd-secret",
      "credential-secret",
      "nested-api-key-secret",
      "tool-secret",
    ]) {
      expect(serialized).not.toContain(forbidden);
    }
    expect(payload.request.messages?.[0].content).toContain("Bearer [redacted]");
    expect(payload.request.messages?.[0].content).toContain(
      "https://api.example.com/v1"
    );
    expect(payload.header.system).toContain("Bearer [redacted]");
    expect(payload.header.tools?.[0].description).toContain("Bearer [redacted]");
    expect(
      ((payload.header.tools?.[0].parameters as any)?.properties?.apiKey)
    ).toBe("[redacted]");
    expect((payload.request.extra as any).apiKey).toBe("[redacted]");
    expect((payload.request.extra as any).api_key).toBe("[redacted]");
    expect((payload.request.extra as any).Authorization).toBe("[redacted]");
    expect((payload.request.extra as any).Cookie).toBe("[redacted]");
    expect((payload.request.extra as any)["set-cookie"]).toBe("[redacted]");
    expect((payload.request.extra as any).token).toBe("[redacted]");
    expect((payload.request.extra as any).secret).toBe("[redacted]");
    expect((payload.request.extra as any).password).toBe("[redacted]");
    expect((payload.request.extra as any).passwd).toBe("[redacted]");
    expect((payload.request.extra as any).credential).toBe("[redacted]");
    expect((payload.request.extra as any).headers["x-api-key"]).toBe("[redacted]");
    expect((payload.request.extra as any).maxTokens).toBe(512);
    expect((payload.request.extra as any).nested).toEqual({ note: "keep me" });
    expect(payload.request.maxTokens).toBe(2048);
    expect(payload.header.tools).toHaveLength(1);
  });

  it("request snapshot scrubs prefixed env-style and camelCase secret names", () => {
    const fakeEnvSecret = "not-a-real-secret-1234567890";
    const request = baseRequest({
      messages: [
        {
          id: "u-1",
          role: "user",
          content: `HARNESS__LLM__API_KEY=${fakeEnvSecret}`,
        },
      ] as any,
      extra: {
        client_secret: "x",
        access_token: "y",
        refreshToken: "z",
        authToken: "q",
        maxTokens: 99,
        nested: { HARNESS__LLM__API_KEY: "w" },
      },
    });
    const payload = buildRequestHeaderPayload(inputFor(request));
    const serialized = JSON.stringify(payload);

    expect(serialized).not.toContain(fakeEnvSecret);
    expect(serialized).not.toContain('"client_secret":"x"');
    expect(serialized).not.toContain('"access_token":"y"');
    expect(serialized).not.toContain('"refreshToken":"z"');
    expect(serialized).not.toContain('"authToken":"q"');
    expect(serialized).not.toContain('"HARNESS__LLM__API_KEY":"w"');
    expect(payload.request.messages?.[0].content).toContain(
      "HARNESS__LLM__API_KEY=[redacted]"
    );
    const extra = payload.request.extra as any;
    expect(extra.client_secret).toBe("[redacted]");
    expect(extra.access_token).toBe("[redacted]");
    expect(extra.refreshToken).toBe("[redacted]");
    expect(extra.authToken).toBe("[redacted]");
    expect(extra.maxTokens).toBe(99);
    expect(extra.nested.HARNESS__LLM__API_KEY).toBe("[redacted]");
  });

  it("request snapshot caps long strings with a sha256 marker", () => {
    const content = "a".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS + 904);
    const longSystem = "s".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS + 10);
    const request = baseRequest({
      system: longSystem,
      messages: [{ id: "u-1", role: "user", content }] as any,
    });
    const payload = buildRequestHeaderPayload(inputFor(request));

    const capped = payload.request.messages?.[0].content as string;
    expect(capped.slice(0, REQUEST_SNAPSHOT_MAX_STRING_CHARS)).toBe(
      "a".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS)
    );
    expect(capped.endsWith(`…[truncated 904 chars; sha256 ${sha256(content)}]`)).toBe(
      true
    );
    const cappedSystem = payload.request.system as string;
    expect(cappedSystem.endsWith(`…[truncated 10 chars; sha256 ${sha256(longSystem)}]`)).toBe(
      true
    );
    expect(payload.request.truncated).toBe(true);
  });

  it("request snapshot caps serialized bytes by omitting oldest message content", () => {
    const messages = Array.from({ length: 8 }, (_, index) => ({
      id: `m-${index}`,
      role: "user",
      content: String(index).repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS),
    }));
    const firstContent = messages[0].content;
    const secondContent = messages[1].content;
    const request = baseRequest({ messages: messages as any });
    const payload = buildRequestHeaderPayload(inputFor(request));
    const serialized = JSON.stringify(payload.request);

    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThanOrEqual(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(payload.request.truncated).toBe(true);
    const omitted = payload.request.messages?.[0].content as string;
    expect(omitted).toBe(
      `[omitted: ${firstContent.length} chars; sha256 ${sha256(firstContent)}]`
    );
    expect(payload.request.messages).toHaveLength(messages.length);
    expect(payload.request.messages?.[1].content).toBe(secondContent);
    expect(payload.request.messages?.[messages.length - 1].id).toBe("m-7");
  });

  it("request snapshot drops oldest messages when hashed contents still overflow", () => {
    const messages = Array.from({ length: 8 }, (_, index) => ({
      id: `m-${index}`,
      role: "user",
      content: String(index).repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS),
    }));
    const extra: Record<string, string> = {};
    for (let index = 0; index < 8; index += 1) {
      extra[`blob${index}`] = "e".repeat(4000);
    }
    const request = baseRequest({ messages: messages as any, extra });
    const payload = buildRequestHeaderPayload(inputFor(request));
    const serialized = JSON.stringify(payload.request);

    expect(Buffer.byteLength(serialized, "utf8")).toBeLessThanOrEqual(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(payload.request.truncated).toBe(true);
    expect(payload.request.omittedMessages).toBeGreaterThan(0);
    const omitted = payload.request.omittedMessages as number;
    expect(payload.request.messages).toHaveLength(messages.length - omitted);
    expect(payload.request.messages?.[0].id).toBe(`m-${omitted}`);
  });

  it("request snapshot bounds non-message fields when extra alone overflows", () => {
    const extra: Record<string, string> = {};
    for (let index = 0; index < 10; index += 1) {
      extra[`blob${index}`] = "e".repeat(4000);
    }
    for (const messages of [
      [],
      [{ id: "u-1", role: "user", content: "hello" }],
    ]) {
      const request = baseRequest({ messages: messages as any, extra });
      const payload = buildRequestHeaderPayload(inputFor(request));
      const bytes = Buffer.byteLength(JSON.stringify(payload.request), "utf8");

      expect(bytes).toBeLessThanOrEqual(REQUEST_SNAPSHOT_MAX_BYTES);
      expect(payload.request.truncated).toBe(true);
      expect(payload.request).not.toHaveProperty("extra");
    }
  });

  it("buildRequestHeaderPayload does not mutate its input", () => {
    const controller = new AbortController();
    const content = `${"z".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS)} api_key=super-secret`;
    const request = baseRequest({
      system: "system api_key=sys-secret",
      messages: [{ id: "u-1", role: "user", content }] as any,
      tools: [
        {
          name: "echo",
          description: "Bearer tool-secret",
          parameters: { type: "object", properties: { apiKey: { default: "x" } } },
        },
      ],
      extra: { apiKey: "extra-secret", nested: { token: "nested-token" } },
      signal: controller.signal,
      sessionId: "session-raw",
      credentialScope: { organizationId: "org-raw" },
    } as Partial<LlmRequest>);
    const requestSnapshotBefore = JSON.stringify({
      system: request.system,
      messages: request.messages,
      tools: request.tools,
      extra: request.extra,
      maxTokens: request.maxTokens,
    });
    const before = inputFor(request);
    const payload = buildRequestHeaderPayload(before);

    expect(
      JSON.stringify({
        system: request.system,
        messages: request.messages,
        tools: request.tools,
        extra: request.extra,
        maxTokens: request.maxTokens,
      })
    ).toBe(requestSnapshotBefore);
    expect(request.signal).toBe(controller.signal);
    expect(request.sessionId).toBe("session-raw");
    expect(payload.request.messages?.[0].content).not.toBe(content);
  });

  it("does not re-serialize the whole snapshot for every truncated message", () => {
    const count = 300;
    const messages = Array.from({ length: count }, (_, index) => ({
      id: `m-${index}`,
      role: "user",
      content: `${index}:${"a".repeat(800)}`,
    }));
    const request = baseRequest({ messages: messages as any });
    const original = JSON.stringify;
    let stringifiedChars = 0;
    const spy = vi.spyOn(JSON, "stringify").mockImplementation(
      (value: any, replacer?: any, space?: any) => {
        const encoded = original(value, replacer, space);
        if (typeof encoded === "string") stringifiedChars += encoded.length;
        return encoded;
      }
    );
    let payload: ReturnType<typeof buildRequestHeaderPayload>;
    try {
      payload = buildRequestHeaderPayload(inputFor(request));
    } finally {
      spy.mockRestore();
    }
    const modelChars = count * (800 + 100);
    expect(payload.request.messages?.length).toBeGreaterThan(0);
    expect(stringifiedChars).toBeLessThan(modelChars * 10);
  });

  it("keeps a snapshot exactly at the byte limit and truncates one byte over it", () => {
    const limitInput = (messages: Array<{ id: string; role: string; content: string }>) =>
      buildRequestHeaderPayload(
        inputFor({ model: "pdm", messages: messages as any, tools: [] }, { committedSystem: undefined })
      );

    const exact = messagesAtSnapshotBytes(REQUEST_SNAPSHOT_MAX_BYTES, "a");
    const atLimit = limitInput(exact);
    expect(atLimit.request).not.toHaveProperty("truncated");
    expect(atLimit.request.messages).toEqual(exact);
    expect(Buffer.byteLength(JSON.stringify(atLimit.request), "utf8")).toBe(
      REQUEST_SNAPSHOT_MAX_BYTES
    );

    const over = messagesAtSnapshotBytes(REQUEST_SNAPSHOT_MAX_BYTES + 1, "a");
    const truncated = limitInput(over);
    expect(Buffer.byteLength(JSON.stringify(truncated.request), "utf8")).toBeLessThanOrEqual(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(truncated.request.truncated).toBe(true);
  });

  it("counts UTF-8 bytes, not characters, at the byte limit", () => {
    const messages = messagesAtSnapshotBytes(REQUEST_SNAPSHOT_MAX_BYTES + 1, "界");
    const payload = buildRequestHeaderPayload(
      inputFor({ model: "pdm", messages: messages as any, tools: [] }, { committedSystem: undefined })
    );
    expect(Buffer.byteLength(JSON.stringify(payload.request), "utf8")).toBeLessThanOrEqual(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(payload.request.truncated).toBe(true);
  });

  it("keeps a smaller optional field when a larger one is dropped", () => {
    const extra: Record<string, string> = {};
    for (let index = 0; index < 10; index += 1) {
      extra[`blob${index}`] = "e".repeat(4000);
    }
    const payload = buildRequestHeaderPayload(
      inputFor(
        baseRequest({ messages: [], extra, temperature: 0.5, tools: [] }),
        { committedSystem: undefined }
      )
    );
    expect(Buffer.byteLength(JSON.stringify(payload.request), "utf8")).toBeLessThanOrEqual(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(payload.request).not.toHaveProperty("extra");
    expect(payload.request.temperature).toBe(0.5);
  });

  it("fits the byte limit when omittedMessages has two digits", () => {
    const messages = Array.from({ length: 15 }, (_, index) => ({
      id: `m-${index}`,
      role: "user",
      content: "x".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS),
    }));
    const extra: Record<string, string> = {};
    for (let index = 0; index < 7; index += 1) {
      extra[`b${index}`] = "e".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS);
    }
    let sawTwoDigits = false;
    for (let length = 3000; length <= 3600; length += 1) {
      const payload = buildRequestHeaderPayload(
        inputFor(
          baseRequest({
            messages: messages as any,
            extra: { ...extra, v: "v".repeat(length) },
            tools: [],
          }),
          { committedSystem: undefined }
        )
      );
      const bytes = Buffer.byteLength(JSON.stringify(payload.request), "utf8");
      expect(bytes).toBeLessThanOrEqual(REQUEST_SNAPSHOT_MAX_BYTES);
      if ((payload.request.omittedMessages ?? 0) >= 10) sawTwoDigits = true;
    }
    expect(sawTwoDigits).toBe(true);
  });

  it("fits the byte limit when dropping one of two messages removes the comma", () => {
    const extra: Record<string, string> = {};
    for (let index = 0; index < 7; index += 1) {
      extra[`b${index}`] = "e".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS);
    }
    extra.v = "e".repeat(3809);
    const messages = [
      { id: "m-0", role: "user", content: "x".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS) },
      { id: "m-1", role: "user", content: "y".repeat(REQUEST_SNAPSHOT_MAX_STRING_CHARS) },
    ];
    const payload = buildRequestHeaderPayload(
      inputFor(
        { model: "pdm", messages: messages as any, tools: [], extra },
        { committedSystem: undefined }
      )
    );
    expect(Buffer.byteLength(JSON.stringify(payload.request), "utf8")).toBe(
      REQUEST_SNAPSHOT_MAX_BYTES
    );
    expect(payload.request.messages).toHaveLength(1);
    expect(payload.request.messages?.[0].id).toBe("m-1");
    expect(payload.request.omittedMessages).toBe(1);
  });

});
