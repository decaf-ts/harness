import "reflect-metadata";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib } from "./terminal-server-support";
import {
  request,
  serverUrl,
  waitForSseFrame,
  type SseFrame,
} from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-changes-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-changes-"));
const outsideRoot = mkdtempSync(join(tmpdir(), "harness-ws-changes-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-changes-home-"));

mkdirSync(join(workspaceRoot, "src"), { recursive: true });
symlinkSync(outsideRoot, join(workspaceRoot, "escape-link"), "dir");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface LocalStream {
  response: Response;
  frames: SseFrame[];
  close(): Promise<void>;
}

async function openStream(url: string, token?: string): Promise<LocalStream> {
  const controller = new AbortController();
  const response = await fetch(url, {
    headers: {
      accept: "text/event-stream",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    signal: controller.signal,
  });
  const frames: SseFrame[] = [];
  if (!response.body) {
    return { response, frames, close: async () => controller.abort() };
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const pump = (async () => {
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        buffer = buffer.replace(/\r\n/g, "\n");
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const raw = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          let event = "";
          const dataLines: string[] = [];
          for (const line of raw.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          if (event || dataLines.length) {
            let data: unknown;
            try {
              data = dataLines.length
                ? JSON.parse(dataLines.join("\n"))
                : undefined;
            } catch {
              data = dataLines.join("\n");
            }
            frames.push({ event, data });
          }
          boundary = buffer.indexOf("\n\n");
        }
      }
    } catch {
      // aborted
    }
  })();
  return {
    response,
    frames,
    async close(): Promise<void> {
      controller.abort();
      await pump;
    },
  };
}

describe("harness server integration: workspace files changes stream", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  let capWorkspaceId = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };

  async function createWorkspace(path: string, title: string): Promise<string> {
    const created = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: jsonBearer,
      body: JSON.stringify({ path, title }),
    });
    expect(created.status).toBe(201);
    const id = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    expect(typeof id).toBe("string");
    return id as string;
  }

  function changesUrl(id: string, query: string): string {
    return `${baseUrl}/workspaces/${encodeURIComponent(id)}/files/changes${query}`;
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-changes" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
    workspaceId = await createWorkspace(workspaceRoot, "Changes workspace");
    capWorkspaceId = await createWorkspace(workspaceRoot, "Cap workspace");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outsideRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("C20 changes stream sends ready and change frames and answers 400 401 403 404 429", async () => {
    const stream = await openStream(
      changesUrl(workspaceId, "?dir=.&dir=src"),
      TOKEN
    );
    try {
      expect(stream.response.status).toBe(200);
      await waitForSseFrame(stream.frames, (frame) => frame.event === "ready");
      writeFileSync(join(workspaceRoot, "fresh.txt"), "fresh", "utf8");
      const rootChange = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "change" &&
          Array.isArray(frame.data?.dirs) &&
          frame.data.dirs.includes(".")
      );
      expect(rootChange.data).toEqual({ dirs: ["."] });

      writeFileSync(join(workspaceRoot, "src", "inside.ts"), "1", "utf8");
      const srcChange = await waitForSseFrame(
        stream.frames,
        (frame) =>
          frame.event === "change" &&
          Array.isArray(frame.data?.dirs) &&
          frame.data.dirs.includes("src")
      );
      expect(srcChange.data).toEqual({ dirs: ["src"] });
    } finally {
      await stream.close();
    }

    const invalid = [
      "",
      "?dir=/etc",
      "?dir=..%2Fx",
      "?dir=a%00b",
      `?${Array.from({ length: 65 }, (_, i) => `dir=d${i}`).join("&")}`,
    ];
    for (const query of invalid) {
      const rejected = await request(changesUrl(workspaceId, query), {
        headers: bearer,
      });
      expect(rejected.status).toBe(400);
    }

    const escape = await request(changesUrl(workspaceId, "?dir=escape-link"), {
      headers: bearer,
    });
    expect(escape.status).toBe(403);

    const unknown = await request(
      changesUrl("missing-workspace", "?dir=."),
      { headers: bearer }
    );
    expect(unknown.status).toBe(404);

    const unauthorized = await request(changesUrl(workspaceId, "?dir=."), {
      headers: { accept: "text/event-stream" },
    });
    expect(unauthorized.status).toBe(401);

    const streams: LocalStream[] = [];
    try {
      for (let index = 0; index < 64; index += 1) {
        const opened = await openStream(
          changesUrl(capWorkspaceId, "?dir=src"),
          TOKEN
        );
        expect(opened.response.status).toBe(200);
        streams.push(opened);
      }
      const sixtyFifth = await request(changesUrl(capWorkspaceId, "?dir=src"), {
        headers: bearer,
      });
      expect(sixtyFifth.status).toBe(429);
    } finally {
      for (const opened of streams) await opened.close();
      // Let the server observe the disconnects and release the shared watchers.
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  });
});
