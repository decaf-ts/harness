import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { fakeProvider, startServer, type FakeProvider, type ServerLife } from "./providers-driver-support";
import { postJson, request } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

/**
 * A price saved through the real route of the built server prices the calls, also after a restart.
 * The fake provider answers 100 input and 1 output tokens.
 */
describe("the price of a registered model in the built server", () => {
  let fake: FakeProvider;
  let root: string;
  let server: ServerLife;

  const start = async (): Promise<void> => {
    server = await startServer(root, {
      NODE_EXTRA_CA_CERTS: fake.certificate!,
      HARNESS__PROVIDERS__ALLOWED_HOSTS: "127.0.0.1",
    });
  };
  // `deepseek-chat` of a provider `deepseek` has a built-in price: 0.27 and 1.1.
  const provider = (price: Record<string, unknown>) => ({
    id: "deepseek",
    label: "Paid",
    baseUrl: fake.url,
    apiKey: "key",
    models: [{ id: "deepseek-chat", ...price }, { id: "unpriced" }],
  });
  const put = (body: unknown) =>
    request(`${server.url}/providers/deepseek`, {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  const call = async (model: string): Promise<any> => {
    const { sessionId } = (await postJson<{ sessionId: string }>(`${server.url}/sessions`, {})).body;
    const message = { content: "hello", provider: "deepseek", model };
    expect((await postJson(`${server.url}/sessions/${sessionId}/messages`, message)).status).toBe(201);
    const rows = await waitFor(
      async () =>
        (await request<any[]>(`${server.url}/ai/cost`)).body.filter(
          (row) => row.sessionId === sessionId && row.model === model
        ),
      (found) => found.length > 0,
      20000
    );
    return rows[0];
  };

  beforeAll(async () => {
    fake = await fakeProvider();
    root = mkdtempSync(join(tmpdir(), "harness-model-price-"));
    mkdirSync(join(root, "home"));
    await start();
  });

  afterAll(async () => {
    await server.close();
    fake.close();
    await removeDir(root);
  });

  it("prices a call with the saved price, keeps it across a restart and falls back when cleared", async () => {
    const created = await postJson(`${server.url}/providers`, provider({ inputPerMillion: 2, outputPerMillion: 8 }));
    expect(created.status).toBe(201);
    const typed = { inputCost: 0.0002, outputCost: 0.000008, currency: "USD", priceKnown: true };
    expect(await call("deepseek-chat")).toMatchObject(typed);

    await server.close();
    await start();
    expect(await call("deepseek-chat")).toMatchObject(typed);
    expect(await call("unpriced")).toMatchObject({ totalCost: 0, priceKnown: false });

    expect((await put({ models: provider({ inputPerMillion: 2 }).models })).status).toBe(400);
    expect(await call("deepseek-chat")).toMatchObject(typed);

    expect((await put({ models: provider({ inputPerMillion: 0, outputPerMillion: 0 }).models })).status).toBe(200);
    expect(await call("deepseek-chat")).toMatchObject({ totalCost: 0, priceKnown: true });

    expect((await put({ models: provider({}).models })).status).toBe(200);
    const builtIn = await call("deepseek-chat");
    expect(builtIn.priceKnown).toBe(true);
    expect(builtIn.inputCost).toBeCloseTo(0.000027, 12);
  });
});
