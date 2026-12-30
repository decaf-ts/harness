import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { createServer, request as httpRequest, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../core/tools/support";
import { request, serverUrl } from "../../integration/server/server-support";
import { bootHarnessFromLib } from "../../integration/server/terminal-server-support";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";

const TOKEN = "voice-raw-body-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-voice-raw-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

/** 600 seconds of 16 kHz mono PCM16. */
const MOST = 19_200_000;

describe("harness server: the raw body of a recording", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let endpoint: Server;
  let received = 0;
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const RAW = "application/octet-stream";

  const post = (body: Buffer | string, type = RAW, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; body: any }>((resolve, reject) => {
      const sent = httpRequest(
        `${baseUrl}/voice/transcriptions`,
        {
          method: "POST",
          headers: { ...bearer, "content-type": type, "content-length": String(Buffer.byteLength(body)), ...headers },
        },
        (answer) => {
          let text = "";
          answer.on("data", (chunk) => (text += chunk));
          answer.on("end", () => resolve({ status: answer.statusCode!, body: JSON.parse(text || "null") }));
        }
      );
      // A refusal may close the socket while the body is still being written.
      sent.on("error", (error: NodeJS.ErrnoException) => error.code === "EPIPE" || reject(error));
      sent.end(body);
    });

  beforeAll(async () => {
    endpoint = createServer((incoming, response) => {
      received = 0;
      incoming.on("data", (chunk: Buffer) => (received += chunk.length));
      incoming.on("end", () => response.end(JSON.stringify({ text: "from the endpoint" })));
    });
    await new Promise<void>((resolve) => endpoint.listen(0, "127.0.0.1", resolve));
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "voice-raw-body" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-voice"],
    });
    baseUrl = serverUrl(server);
    const saved = await request(`${baseUrl}/voice/settings`, {
      method: "PUT",
      headers: { ...bearer, "content-type": "application/json" },
      body: JSON.stringify({
        backend: "remote",
        endpoint: `http://127.0.0.1:${(endpoint.address() as AddressInfo).port}`,
      }),
    });
    expect(saved.status).toBe(200);
  });

  afterAll(async () => {
    await server?.close();
    await new Promise((resolve) => endpoint.close(resolve));
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("N6 takes the raw recording", async () => {
    // Over the 2 MB the server takes of JSON.
    const long = await post(Buffer.alloc(MOST));
    expect([long.status, long.body]).toEqual([200, { text: "from the endpoint", engine: "remote", device: null }]);
    expect(received).toBeGreaterThan(MOST);

    expect((await post(JSON.stringify({ pcm: "AAAA" }), "application/json")).status).toBe(415);
    expect((await post(Buffer.alloc(MOST + 2))).status).toBe(413);
    expect((await post(Buffer.alloc(0))).status).toBe(400);
    expect((await post(Buffer.alloc(3201))).status).toBe(400);

    // The guard still answers first.
    expect((await post(Buffer.alloc(2), RAW, { origin: "http://elsewhere.test" })).status).toBe(403);
    expect((await post(Buffer.alloc(2), RAW, { authorization: "" })).status).toBe(401);
    expect((await post("x", "text/plain")).status).toBe(415);
  });
});
