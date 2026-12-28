import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, putJson, request } from "./server-support";
import { answerCall, FormatServer } from "../../../plugins/providers/tests/unit/formats-server";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import {
  cleanEnvironment,
  fakeProvider,
  startServer,
  type FakeProvider,
  type ServerLife,
} from "./providers-driver-support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

/** Every file under a folder, with its content. */
function contents(folder: string): Record<string, string> {
  return Object.assign(
    {},
    ...readdirSync(folder).map((name) => {
      const path = join(folder, name);
      return statSync(path).isDirectory()
        ? contents(path)
        : { [path]: readFileSync(path, "utf8") };
    })
  );
}

describe("the built server runs only the providers the user registered", () => {
  let fake: FakeProvider;
  let plain: FakeProvider;
  let root: string;
  let server: ServerLife | undefined;
  let life: Record<string, string>;

  beforeAll(async () => {
    [fake, plain] = await Promise.all([fakeProvider(), fakeProvider(true)]);
  });
  afterAll(() => {
    fake.close();
    plain.close();
  });

  const fresh = (): void => {
    root = mkdtempSync(join(tmpdir(), "harness-registered-"));
    mkdirSync(join(root, "home"));
  };
  const start = async (overrides: Record<string, string> = {}): Promise<void> => {
    life = {
      NODE_EXTRA_CA_CERTS: fake.certificate!,
      HARNESS__PROVIDERS__ALLOWED_HOSTS: "127.0.0.1",
      ...overrides,
    };
    server = await startServer(root, life);
  };
  const stop = async (): Promise<void> => {
    await server?.close();
    server = undefined;
  };
  const restart = async (): Promise<void> => {
    await stop();
    await start(life);
  };
  const listed = async () =>
    (await request<Array<{ id: string; models: string[] }>>(`${server!.url}/ai/providers`)).body;
  const newSession = async () =>
    (await postJson<{ sessionId: string }>(`${server!.url}/sessions`, {})).body.sessionId;
  const send = (id: string, body: Record<string, unknown> = {}) =>
    postJson<{ message?: string }>(`${server!.url}/sessions/${id}/messages`, {
      content: "hello",
      ...body,
    });
  const turns = () => fake.seen.filter((entry) => entry.url.endsWith("/chat/completions"));
  /** Sends a message and returns the request the provider received for it. */
  const turn = async (body: Record<string, unknown> = {}, session?: string) => {
    const before = turns().length;
    const answer = await send(session ?? (await newSession()), body);
    expect(answer.status).toBe(201);
    return (await waitFor(async () => turns(), (list) => list.length > before, 20000))[before];
  };
  /** Sends a message whose turn fails, and returns why. */
  const failedTurn = async (body: Record<string, unknown> = {}): Promise<string> => {
    const id = await newSession();
    expect((await send(id, body)).status).toBe(201);
    return waitFor(() => server!.ask<string>("failureOf", { sessionId: id }), Boolean, 20000);
  };
  const toggle = (action: "enable" | "disable") =>
    postJson(`${server!.url}/plugins/${encodeURIComponent("@decaf-ts/harness-providers")}/${action}`, {});
  const row = (id: string, more: Record<string, unknown> = {}) => ({
    id,
    label: id,
    baseUrl: fake.url,
    models: ["alpha", { id: "beta", name: "Beta", contextWindow: 32000 }],
    apiKey: `key-of-${id}`,
    ...more,
  });

  describe("with rows", () => {
    beforeAll(async () => {
      fresh();
      await start({ DEEPSEEK_API_KEY: "vendor-key", OPENAI_API_KEY: "vendor-key" });
    });
    afterAll(async () => {
      await stop();
      await removeDir(root);
    });

    it("[C2] lists nothing with only the vendor key variables, and requests nothing", async () => {
      expect(await listed()).toEqual([]);
      expect((await send(await newSession())).status).toBe(400);
      expect(await server!.ask("outbound")).toEqual([]);
      expect(fake.seen).toEqual([]);
    });

    it("[C5] creates providers with the ids the built-in ones had", async () => {
      for (const body of [row("openai"), row("deepseek", { enabled: false })]) {
        expect((await postJson(`${server!.url}/providers`, body)).status).toBe(201);
      }
    });

    it("[C36-save] refuses a key with white space inside", async () => {
      const apiKey = "sk-a b";
      const answers = await Promise.all([
        postJson(`${server!.url}/providers`, row("acme", { apiKey })),
        putJson(`${server!.url}/providers/openai`, { apiKey }),
      ]);
      expect(answers.map((answer) => answer.status)).toEqual([400, 400]);
    });

    it("[C37-server] cuts a pasted endpoint to its base", async () => {
      const pasted = row("pasted", {
        baseUrl: `${fake.url}/chat/completions/`,
        enabled: false,
      });
      const saved = await postJson<{ baseUrl: string }>(`${server!.url}/providers`, pasted);
      expect([saved.status, saved.body.baseUrl]).toEqual([201, fake.url]);
    });

    it("[C37-http] stores a plain-http address in two parts, and offers it after a restart", async () => {
      const created = await postJson(`${server!.url}/providers`, row("plain", { baseUrl: plain.url }));
      expect(created.status).toBe(201);
      const stored = Object.entries(contents(join(root, "data"))).find(([path]) =>
        path.endsWith("harness_provider_settings/plain.json")
      )?.[1];
      expect(stored).toContain('"scheme":"http"');
      expect(stored).not.toContain("http://");

      await restart();
      expect((await request<any>(`${server!.url}/providers/plain`)).body.baseUrl).toBe(plain.url);
      expect((await listed()).map((entry) => entry.id)).toContain("plain");
      const before = plain.seen.length;
      expect((await send(await newSession(), { provider: "plain", model: "alpha" })).status).toBe(201);
      await waitFor(async () => plain.seen.length, (count) => count > before, 20000);
      expect(plain.seen.at(-1)).toMatchObject({ auth: "Bearer key-of-plain" });
      await request(`${server!.url}/providers/plain`, { method: "DELETE" });
      plain.seen.length = 0;
    });

    it("[C3] lists an enabled row with exactly its models, and no disabled one", async () => {
      expect((await listed()).map(({ id, models }) => [id, models])).toEqual([
        ["openai", ["alpha", "beta"]],
      ]);
    });

    const list = (body: Record<string, unknown>) =>
      postJson<Record<string, any>>(`${server!.url}/providers/models`, {
        baseUrl: fake.url,
        ...body,
      });

    it("[C13-200] lists the models of an address that is not saved", async () => {
      fake.models = [{ id: "gamma", context_length: 32000 }, { id: "delta" }];
      const answer = await list({ apiKey: "typed-key" });
      expect([answer.status, answer.body]).toEqual([
        200,
        {
          supported: true,
          status: 200,
          models: [{ id: "gamma", contextWindow: 32000 }, { id: "delta" }],
        },
      ]);
      expect(fake.seen.at(-1)).toMatchObject({ url: "/v1/models", auth: "Bearer typed-key" });
    });

    it("[C13-403] refuses a link-local address", async () => {
      expect((await list({ baseUrl: "http://169.254.0.8/v1" })).status).toBe(403);
    });

    it("[C15] sends the stored key only to the address the row was saved with", async () => {
      fake.seen.length = 0;
      await list({ id: "openai" });
      await list({ id: "openai", baseUrl: `${fake.url}/other` });
      await list({ id: "unknown" });
      expect(fake.seen.map((entry) => entry.auth)).toEqual(["Bearer key-of-openai", "", ""]);
      const { credentialRef } = (await request<any>(`${server!.url}/providers/openai`)).body;
      for (const field of ["credentialRef", "apiKey"]) {
        const answer = await list({
          id: "openai",
          baseUrl: `${fake.url}/other`,
          [field]: credentialRef,
        });
        expect(answer.status).toBe(400);
      }
      expect(fake.seen).toHaveLength(3);
    });

    const REFUSED = [
      "smoke-signals",
    ];
    it("[C27-create] refuses a protocol without a client", async () => {
      for (const protocol of REFUSED) {
        const answer = await postJson(`${server!.url}/providers`, row("other", { protocol }));
        expect([protocol, answer.status]).toEqual([protocol, 400]);
      }
      expect((await request(`${server!.url}/providers/other`)).status).toBe(404);
    });

    it("[C27-update] refuses to change a row to one", async () => {
      for (const protocol of REFUSED) {
        const answer = await putJson(`${server!.url}/providers/openai`, { protocol });
        expect([protocol, answer.status]).toEqual([protocol, 400]);
      }
      expect((await request<any>(`${server!.url}/providers/openai`)).body.protocol).toBe(
        "openai-completions"
      );
    });

    it("[C27-listing] refuses to list with one", async () => {
      for (const protocol of REFUSED) {
        expect([protocol, (await list({ protocol })).status]).toEqual([protocol, 400]);
      }
    });

    it("[C27-generated-route] has no generated route around the service", async () => {
      for (const path of [
        "harness-provider-settings",
        "harness-provider-settings/openai",
        "custom-provider/openai",
        "harness-provider-defaults/default",
      ]) {
        expect([path, (await request(`${server!.url}/${path}`)).status]).toEqual([path, 404]);
      }
    });

    it("[C28] stores only the reference of a typed key, and shows it in no view", async () => {
      const views = await Promise.all(
        ["providers", "providers/openai", "ai/providers", "plugins/ui-contributions"].map(
          async (path) => (await request(`${server!.url}/${path}`)).text
        )
      );
      expect(views.join()).not.toContain("key-of-");
      const stored = contents(join(root, "data"));
      expect(Object.values(stored).join()).not.toContain("key-of-");
      const saved = Object.entries(stored).find(([path]) =>
        path.endsWith("harness_provider_settings/openai.json")
      );
      expect(saved?.[1]).toContain('"credentialRef":"${credential:');
      expect(saved?.[1]).not.toContain("apiKey");
    });

    it("[C10] runs a turn on a saved row with its key, after a restart", async () => {
      await restart();
      const session = await newSession();
      expect(await turn({ provider: "openai", model: "beta" }, session)).toMatchObject({
        auth: "Bearer key-of-openai",
        body: { model: "beta" },
      });
      const events = await waitFor(
        () => server!.ask<Array<Record<string, any>>>("events", { sessionId: session }),
        (list) => list.some((event) => event.type === "turn/end"),
        20000
      );
      expect(events.find((event) => event.type === "request/context")?.payload).toMatchObject({
        contextWindow: 32000,
      });
      expect(await server!.ask("outbound")).toEqual([]);
    });

    it("sends what the stored model declares, and publishes it by model", async () => {
      const models = [
        { id: "off", enabled: false },
        {
          id: "think",
          maxTokens: 700,
          vision: true,
          reasoningEfforts: ["light", "deep"],
          reasoningParameters: { deep: { thinking: { budget: 9 } } },
        },
      ];
      const created = await postJson(`${server!.url}/providers`, {
        label: "Thinking Models",
        baseUrl: fake.url,
        models,
        apiKey: "key-of-thinking",
      });
      expect([created.status, (created.body as any).id]).toEqual([201, "thinking-models"]);
      await restart();
      expect((await listed()).find((entry) => entry.id === "thinking-models")).toMatchObject({
        models: ["think"],
        modelCapabilities: { think: { efforts: ["light", "deep"], vision: true } },
      });
      const picked = { provider: "thinking-models", model: "think" };
      const deep = await turn({ ...picked, reasoningEffort: "deep" });
      expect(deep.body).toMatchObject({ model: "think", max_tokens: 700, thinking: { budget: 9 } });
      expect(deep.body).not.toHaveProperty("reasoning_effort");
      expect((await turn({ ...picked, reasoningEffort: "light" })).body).toMatchObject({
        reasoning_effort: "light",
      });
      expect((await send(await newSession(), { ...picked, reasoningEffort: "high" })).status).toBe(400);
      const tested = await postJson(`${server!.url}/providers/thinking-models/test-model`, {
        model: "off",
      });
      expect([tested.status, (tested.body as any).ok]).toEqual([200, true]);
      expect(fake.seen.at(-1)).toMatchObject({
        auth: "Bearer key-of-thinking",
        body: { model: "off", max_tokens: 1 },
      });
      await request(`${server!.url}/providers/thinking-models`, { method: "DELETE" });
    });

    it.each([
      ["openai-responses", "gpt-test", "/v1", "/v1/responses", "authorization", "Bearer "],
      ["anthropic-messages", "claude-sonnet-4-5", "/api/anthropic", "/api/anthropic/v1/messages", "x-api-key", ""],
      ["google-generative-ai", "gemini-3-flash", "/v1beta", "/v1beta/models/gemini-3-flash:streamGenerateContent?alt=sse", "x-goog-api-key", ""],
    ] as const)(
      "registers a %s provider, offers it and answers a message",
      async (protocol, model, typed, path, header, scheme) => {
        const api = await new FormatServer(protocol).start();
        const id = `sdk-${protocol}`;
        try {
          api.replies.push({ status: 404 }, { frames: answerCall(protocol) });
          const created = await postJson(
            `${server!.url}/providers`,
            row(id, { protocol, baseUrl: `${api.url}${typed}`, models: [model] })
          );
          expect(created.status).toBe(201);
          expect((await listed()).find((entry) => entry.id === id)).toMatchObject({ models: [model] });
          const session = await newSession();
          expect((await send(session, { provider: id, model })).status).toBe(201);
          const answered = async () =>
            JSON.stringify((await request(`${server!.url}/sessions/${session}/history`)).body);
          await waitFor(answered, (history) => history.includes('"text":"ok"'), 20000);
          const sent = api.requests.filter((entry) => entry.method === "POST");
          // the tool call and its result: the server adds its own context between the two
          expect(sent.map((entry) => entry.url)).toEqual([path, path]);
          expect(JSON.stringify(sent[1].body)).toMatch(/SIGNED-|ENCRYPTED-REASONING/);
          expect(await answered()).not.toMatch(/SIGNED-|ENCRYPTED-REASONING/);
          expect(sent[0].headers[header]).toBe(`${scheme}key-of-${id}`);
          expect(JSON.stringify(api.requests)).not.toContain("vendor-key");
        } finally {
          await request(`${server!.url}/providers/${id}`, { method: "DELETE" });
          await api.stop();
        }
      }
    );

    it.each(["openai-completions", "anthropic-messages"] as const)(
      "%s: the message after a save carries the new key, also to the new address",
      async (protocol) => {
        const open = async () => {
          if (protocol === "openai-completions") {
            const api = await fakeProvider(true);
            return { url: api.url, keys: () => api.seen.filter((e) => e.url.endsWith("/chat/completions")).map((e) => e.auth), close: () => api.close() };
          }
          const api = await new FormatServer(protocol).start();
          return {
            url: api.url,
            keys: () => api.requests.filter((e) => e.method === "POST").map((e) => String(e.headers["x-api-key"])),
            close: () => api.stop(),
          };
        };
        const bearer = protocol === "openai-completions" ? "Bearer " : "";
        const first = await open();
        const second = await open();
        const id = `rotated-${protocol}`;
        const model = "claude-sonnet-4-5";
        const message = async (at: { keys(): string[] }): Promise<string> => {
          const before = at.keys().length;
          expect((await send(await newSession(), { provider: id, model })).status).toBe(201);
          return (await waitFor(async () => at.keys(), (keys) => keys.length > before, 20000))[before];
        };
        try {
          const body = row(id, { protocol, baseUrl: first.url, models: [model], apiKey: "key-A" });
          expect((await postJson(`${server!.url}/providers`, body)).status).toBe(201);
          expect(await message(first)).toBe(`${bearer}key-A`);

          // the same address, another key
          expect((await putJson(`${server!.url}/providers/${id}`, { apiKey: "key-B" })).status).toBe(200);
          expect(await message(first)).toBe(`${bearer}key-B`);

          // another address and another key in one save
          const moved = { baseUrl: second.url, apiKey: "key-C" };
          expect((await putJson(`${server!.url}/providers/${id}`, moved)).status).toBe(200);
          expect(await message(second)).toBe(`${bearer}key-C`);
          expect(first.keys()).not.toContain(`${bearer}key-C`);
        } finally {
          await request(`${server!.url}/providers/${id}`, { method: "DELETE" });
          await first.close();
          await second.close();
        }
      }
    );

    it("[C11] is on by default; off, its routes answer 404 and no row is listed", async () => {
      expect((await request(`${server!.url}/providers`)).status).toBe(200);
      expect((await toggle("disable")).status).toBeLessThan(300);
      expect((await request(`${server!.url}/providers`)).status).toBe(404);
      expect(await listed()).toEqual([]);
    });

    it("[C13-404] lists no models while the plugin is off", async () => {
      expect((await list({})).status).toBe(404);
      await toggle("enable");
      expect((await listed()).map((provider) => provider.id)).toEqual(["openai"]);
    });
  });

  describe("with the provider of the environment", () => {
    const operator = () => ({
      HARNESS__LLM__PROVIDER: "acme",
      HARNESS__LLM__BASE_URL: fake.url,
      HARNESS__LLM__MODEL: "alpha",
      HARNESS__LLM__API_KEY: "operator-key",
    });
    beforeEach(fresh);
    afterEach(async () => {
      await stop();
      await removeDir(root);
    });

    it("[one-source] lists one provider for the address of the environment one", async () => {
      await start(operator());
      const kept = await newSession();
      await turn({ provider: "acme", model: "alpha" }, kept);
      await putJson(`${server!.url}/providers/default`, { provider: "acme", model: "alpha" });
      expect((await listed()).map((entry) => entry.id)).toEqual(["acme"]);

      expect((await postJson(`${server!.url}/providers`, row("pdm"))).status).toBe(201);
      await restart();
      expect((await listed()).map((entry) => entry.id)).toEqual(["pdm"]);
      expect((await request<any>(`${server!.url}/providers/default`)).body).toMatchObject({
        provider: "pdm",
        model: "alpha",
      });
      expect((await request<any>(`${server!.url}/sessions/${kept}`)).body.provider).toBe("pdm");
      expect(await turn({}, kept)).toMatchObject({ auth: "Bearer key-of-pdm" });

      await putJson(`${server!.url}/providers/pdm`, { enabled: false });
      expect(await listed()).toEqual([]);
      await request(`${server!.url}/providers/pdm`, { method: "DELETE" });
      expect((await listed()).map((entry) => entry.id)).toEqual(["acme"]);
    });

    it("[C9] boots without the plugin, and the turn names it", async () => {
      await start({ ...operator(), PLUGINS__DISABLED__0: "@decaf-ts/harness-providers" });
      expect(await failedTurn()).toContain("@decaf-ts/harness-providers");
    });

    it("[C25] fails while the plugin is off and runs once it is on, with no restart", async () => {
      await start(operator());
      expect(await turn()).toMatchObject({ auth: "Bearer operator-key" });
      await toggle("disable");
      expect(await failedTurn()).toContain("@decaf-ts/harness-providers");
      await toggle("enable");
      expect(await turn()).toMatchObject({ auth: "Bearer operator-key" });
    });

    it("[C8] streams a command line run through the plugin's adapter", async () => {
      const run = spawn(
        process.execPath,
        ["bin/harness.cjs", "run", "hi", "--json", "--persistence", "ram"],
        {
          cwd: process.cwd(),
          env: cleanEnvironment(root, {
            ...operator(),
            HARNESS__LLM__BASE_URL: plain.url,
          }),
        }
      );
      let output = "";
      run.stdout.on("data", (chunk) => (output += chunk));
      run.stderr.on("data", (chunk) => (output += chunk));
      const code = await new Promise((resolve) => run.once("close", resolve));
      expect([code, output]).toEqual([0, expect.stringContaining('"ok"')]);
      expect(plain.seen).toEqual([
        expect.objectContaining({
          url: "/v1/chat/completions",
          auth: "Bearer operator-key",
        }),
      ]);
    });
  });

  it("[C23] leaves a saved default and a session of a provider nobody registered", async () => {
    fresh();
    try {
      await start();
      const id = await newSession();
      await server!.ask("storeSelection", { sessionId: id, provider: "openai", model: "gpt-5" });
      await stop();
      const data = join(root, "data");
      const folder = join(data, "providers", "harness_provider_defaults");
      mkdirSync(folder, { recursive: true });
      writeFileSync(
        join(folder, "default.json"),
        JSON.stringify({
          id: { type: "string", value: "default" },
          record: { id: "default", provider: "openai", model: "gpt-5", updatedAt: 1 },
        })
      );
      const saved = () =>
        Object.entries(contents(data)).filter(
          ([path, text]) => path.includes("provider_defaults/default") || text.includes("gpt-5")
        );
      const before = saved();
      expect(before.length).toBeGreaterThan(1);

      await start();
      const answer = await send(id, { provider: "openai", model: "gpt-5" });
      expect(answer.status).toBe(400);
      expect(JSON.stringify(answer.body)).toContain("is not configured");
      await stop();
      expect(saved()).toEqual(before);
    } finally {
      await stop();
      await removeDir(root);
    }
  });
});
