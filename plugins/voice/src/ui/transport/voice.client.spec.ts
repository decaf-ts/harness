import { describe, expect, it, vi } from "vitest";
import {
  VoiceClient,
  VoiceControlError,
  type VoiceControlResolution,
} from "./voice.client";

function response(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn(async () => body),
  } as unknown as Response;
}

function fakeFetch(...answers: Array<Response | Error>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  let index = 0;
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const answer = answers[Math.min(index++, answers.length - 1)];
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { fetchImpl, calls };
}

function client(fetchImpl: ReturnType<typeof fakeFetch>["fetchImpl"], token?: string) {
  return new VoiceClient({
    baseUrl: "http://127.0.0.1:8110/",
    ...(token ? { token } : {}),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
}

const resolution: VoiceControlResolution = {
  surface: "ui",
  op: "ui.form.fill",
  args: { form: "form-1", values: { name: "Ada" } },
  channel: "voice",
};

describe("VoiceClient control transport", () => {
  it("posts resolveControl to /control/v1/voice/resolve and normalizes the resolution", async () => {
    const { fetchImpl, calls } = fakeFetch(
      response({
        ok: true,
        v: "dcp-1",
        result: {
          surface: "ui",
          op: "ui.targets",
          args: { kinds: ["forms"] },
          channel: "voice",
          policyRev: "pv_1",
        },
      })
    );
    const voice = client(fetchImpl, "secret-token");

    const result = await voice.resolveControl("show me the forms", { session: "session-1" });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://127.0.0.1:8110/control/v1/voice/resolve");
    expect(calls[0].init).toMatchObject({
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        Authorization: "Bearer secret-token",
      },
    });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      utterance: "show me the forms",
      session: "session-1",
    });
    expect(result).toEqual({
      surface: "ui",
      op: "ui.targets",
      args: { kinds: ["forms"] },
      channel: "voice",
      policyRev: "pv_1",
    });
  });

  it("returns null for unmatched, malformed and null resolve results", async () => {
    const { fetchImpl, calls } = fakeFetch(
      response({ ok: true, result: { surface: "ui", op: "ui.targets" } }),
      response({ ok: true, result: null }),
      response({ ok: true, result: { surface: "ui" } }),
      response({ ok: true, result: { surface: "ui", op: "ui.targets", args: ["bad"] } }),
      response({ ok: true, result: "not-an-object" }),
      response({ ok: true, result: { surface: 1, op: "ui.targets" } })
    );
    const voice = client(fetchImpl);

    const normalized = await voice.resolveControl("show forms");
    expect(normalized).toEqual({ surface: "ui", op: "ui.targets", args: {} });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ utterance: "show forms" });
    expect(calls[0].init.headers).not.toHaveProperty("Authorization");

    await expect(voice.resolveControl("hello")).resolves.toBeNull();
    await expect(voice.resolveControl("hello")).resolves.toBeNull();
    await expect(voice.resolveControl("hello")).resolves.toEqual({
      surface: "ui",
      op: "ui.targets",
      args: {},
    });
    await expect(voice.resolveControl("hello")).resolves.toBeNull();
    await expect(voice.resolveControl("hello")).resolves.toBeNull();
  });

  it("posts executeControl with the voice channel and returns the result envelope value", async () => {
    const { fetchImpl, calls } = fakeFetch(
      response({
        ok: true,
        v: "dcp-1",
        result: { form: "form-1", filled: ["name"], valid: true },
      })
    );
    const voice = client(fetchImpl, "secret-token");

    const result = await voice.executeControl(resolution, { session: "session-1" });

    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("http://127.0.0.1:8110/control/v1/execute");
    expect(calls[0].init).toMatchObject({
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        Authorization: "Bearer secret-token",
      },
    });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      v: "dcp-1",
      kind: "execute",
      surface: "ui",
      op: "ui.form.fill",
      args: { form: "form-1", values: { name: "Ada" } },
      channel: "voice",
      session: "session-1",
    });
    expect(result).toEqual({ form: "form-1", filled: ["name"], valid: true });
  });

  it("defaults missing execute args and omits an absent session", async () => {
    const { fetchImpl, calls } = fakeFetch(response({ ok: true, result: { attached: true } }));
    const voice = client(fetchImpl);
    await expect(
      voice.executeControl({ surface: "ui", op: "ui.targets" } as VoiceControlResolution)
    ).resolves.toEqual({ attached: true });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({
      v: "dcp-1",
      kind: "execute",
      surface: "ui",
      op: "ui.targets",
      args: {},
      channel: "voice",
    });
  });

  it("propagates control error codes, messages, details and HTTP status", async () => {
    const { fetchImpl } = fakeFetch(
      response(
        {
          ok: false,
          v: "dcp-1",
          error: {
            code: "APPROVAL_REQUIRED",
            message: "human approval is required",
            details: { surface: "ui", op: "ui.form.submit" },
          },
        },
        403
      )
    );
    const voice = client(fetchImpl);

    const error = await voice.executeControl(resolution).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(VoiceControlError);
    expect(error).toMatchObject({
      name: "VoiceControlError",
      controlCode: "APPROVAL_REQUIRED",
      message: "human approval is required",
      details: { surface: "ui", op: "ui.form.submit" },
      status: 403,
    });
  });

  it("treats an ok:false envelope on HTTP 200 as an error and fills missing error fields", async () => {
    const { fetchImpl } = fakeFetch(
      response({ ok: false, error: { code: "POLICY_DENIED", message: "denied" } }, 200),
      response({ ok: false }, 500)
    );
    const voice = client(fetchImpl);

    await expect(voice.resolveControl("delete everything")).rejects.toMatchObject({
      controlCode: "POLICY_DENIED",
      message: "denied",
      status: 200,
    });
    await expect(voice.executeControl(resolution)).rejects.toMatchObject({
      controlCode: "INTERNAL",
      message: "The control execute failed (500)",
      status: 500,
    });
  });

  it("turns a failed fetch into CAPABILITY_UNAVAILABLE", async () => {
    const { fetchImpl } = fakeFetch(new Error("offline"));
    const voice = client(fetchImpl);
    await expect(voice.resolveControl("hello")).rejects.toMatchObject({
      name: "VoiceControlError",
      controlCode: "CAPABILITY_UNAVAILABLE",
      message: expect.stringContaining("offline"),
      status: 503,
    });
  });

  it("forwards the abort signal and tolerates missing or invalid JSON", async () => {
    const invalidJson = {
      ok: true,
      status: 200,
      json: vi.fn(async () => {
        throw new Error("invalid json");
      }),
    } as unknown as Response;
    const { fetchImpl, calls } = fakeFetch(invalidJson, invalidJson);
    const voice = client(fetchImpl);
    const controller = new AbortController();

    await expect(
      voice.resolveControl("hello", { signal: controller.signal })
    ).resolves.toBeNull();
    await expect(
      voice.executeControl(resolution, { signal: controller.signal })
    ).resolves.toBeUndefined();
    expect(calls[0].init.signal).toBe(controller.signal);
    expect(calls[1].init.signal).toBe(controller.signal);
  });
});
