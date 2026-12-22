import { join } from "node:path";
import type { HarnessServer } from "../../../src/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { bootBrowser, browserHome, libService, pretendHost } from "./browser-plugin-support";
import { boundPort, postJson, serverUrl } from "./server-support";

const home = browserHome();

jest.setTimeout(90_000);

interface ReceivedEvent {
  event: string;
  data: Record<string, any>;
}

/** Reads the events of a view stream until it is closed. */
async function openStream(url: string) {
  const abort = new AbortController();
  const response = await fetch(url, { signal: abort.signal });
  const events: ReceivedEvent[] = [];
  let ended = false;
  void (async () => {
    let buffer = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop()!;
      for (const block of blocks) {
        const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(block)?.[1];
        if (field("event")) events.push({ event: field("event")!, data: JSON.parse(field("data")!) });
      }
    }
    ended = true;
  })().catch(() => (ended = true));
  const until = async (name: string): Promise<Record<string, any>> => {
    const deadline = Date.now() + 5000;
    for (;;) {
      const found = events.find((entry) => entry.event === name);
      if (found) return found.data;
      if (Date.now() > deadline)
        throw new Error(`No "${name}" event among: ${events.map((entry) => entry.event).join()}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  return { response, events, until, close: () => abort.abort(), ended: () => ended };
}

/** A manager whose pages are pretended: enough of a browser for the transport to be exercised. */
function pretendedManager() {
  let counter = 0;
  const createSession = () => {
    const handlers = new Map<string, ((payload: unknown) => void)[]>();
    return {
      on: (event: string, handler: (payload: unknown) => void) =>
        handlers.set(event, [...(handlers.get(event) ?? []), handler]),
      off: () => undefined,
      detach: async () => undefined,
      send: async (method: string) => {
        if (method === "Page.getFrameTree") return { frameTree: { frame: { id: "main" } } };
        if (method === "Page.captureScreenshot") return { data: "/9j/still" };
        if (method === "Page.getNavigationHistory") return { currentIndex: 0, entries: [{}] };
        return {};
      },
    };
  };
  const tabs = new Map<string, any>();
  return {
    newTab: async () => {
      let url = "about:blank";
      const id = `tab${counter++}`;
      const page = {
        url: () => url,
        title: async () => "Pretended page",
        goto: async (next: string) => void (url = next),
        mainFrame: () => page,
        on: () => undefined,
        off: () => undefined,
      };
      const tab = { id, page, cdpSession: createSession() };
      tabs.set(id, tab);
      return tab;
    },
    closeTab: async (id: string) => void tabs.delete(id),
    cleanup: async () => tabs.clear(),
  };
}

describe("harness server integration: browser views", () => {
  let server: HarnessServer;
  let base = "";

  beforeAll(async () => {
    server = await bootBrowser({ alias: "browser-views" });
    base = `${serverUrl(server)}/browser/view`;
    await pretendHost(join(home, "externals"), ["/usr/bin/google-chrome"]);
    const views = await libService("harness-browser-views");
    views.registry.options.createManager = pretendedManager;
  });
  afterAll(async () => {
    await server?.close();
    await removeDir(home);
  });

  const open = (viewId: string, url = "http://127.0.0.1:9/") =>
    postJson(`${base}/${viewId}/open`, { t: "open", url, w: 800, h: 600, dpr: 1 });

  it("[C29] streams the events of a view, registered before its first command", async () => {
    const stream = await openStream(`${base}/v1/stream`);
    try {
      expect(stream.response.status).toBe(200);
      expect(stream.response.headers.get("content-type")).toContain("text/event-stream");
      const answer = await open("v1");
      expect([answer.status, answer.body]).toEqual([200, { ok: true }]);
      expect(await stream.until("state")).toMatchObject({
        t: "state",
        title: "Pretended page",
        loading: false,
        canBack: false,
      });
      expect(await stream.until("tabs")).toEqual({ t: "tabs", tabs: [] });
      expect(await stream.until("frame")).toEqual({ t: "frame", seq: 1, w: 800, h: 600, jpeg: "/9j/still" });
      expect(stream.events.every(({ event, data }) => data["t"] === event)).toBe(true);
    } finally {
      stream.close();
    }
  });

  it("[C34] answers 404 without a stream, 422 on a malformed body and 409 for the fifth page", async () => {
    expect((await postJson(`${base}/nobody/back`, { t: "back" })).status).toBe(404);
    const streams = [];
    try {
      for (const id of ["a", "b", "c", "d", "e"]) streams.push(await openStream(`${base}/${id}/stream`));
      expect((await postJson(`${base}/a/open`, { t: "open" })).status).toBe(422);
      expect((await postJson(`${base}/a/explode`, { t: "explode" })).status).toBe(422);
      const statuses = [];
      // The page of the previous test is still kept for its viewer, and it counts.
      await (await libService("harness-browser-views")).close("v1");
      for (const id of ["a", "b", "c", "d", "e"]) statuses.push((await open(id)).status);
      expect(statuses).toEqual([200, 200, 200, 200, 409]);
      const last = streams[4]!;
      expect(await last.until("error")).toMatchObject({ code: "too-many" });
      expect(await last.until("close")).toEqual({ t: "close", code: 1013, reason: "too-many" });
      const deadline = Date.now() + 2000;
      while (!last.ended() && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 10));
      expect(last.ended()).toBe(true);
    } finally {
      for (const stream of streams) stream.close();
    }
  });

  it("[C33] keeps the harness itself out of reach of a view", async () => {
    const views = await libService("harness-browser-views");
    for (const { viewId } of views.snapshot()) await views.close(viewId);
    const stream = await openStream(`${base}/v2/stream`);
    try {
      await open("v2");
      const url = `http://localhost:${boundPort(server)}/browser/settings`;
      const { status, body } = await postJson(`${base}/v2/nav`, { t: "nav", url });
      expect([status, body.reason]).toEqual([423, "harness"]);
      expect(await stream.until("error")).toMatchObject({ code: "url-blocked", message: "harness" });
    } finally {
      stream.close();
    }
  });
});
