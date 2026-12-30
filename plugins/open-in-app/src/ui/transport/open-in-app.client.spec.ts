import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenInAppClient } from "./open-in-app.client";

function response(
  body: unknown,
  init: { status?: number; contentType?: string; bytes?: Uint8Array; raw?: string } = {}
): Response {
  const status = init.status ?? 200;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get: (name: string) =>
        name.toLowerCase() === "content-type" ? (init.contentType ?? "application/json") : null,
    },
    json: async () =>
      init.raw === undefined ? body : JSON.parse(init.raw || "null"),
    arrayBuffer: async () => (init.bytes ?? new Uint8Array()).buffer,
  } as unknown as Response;
}

describe("OpenInAppClient", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("trims the error prefix, reads the message and falls back to HTTP status", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({ message: "[OpenInAppLaunchError][400] unknown application" }, { status: 400 })
      )
      .mockResolvedValueOnce(response(undefined, { status: 500, raw: "<html>boom</html>" }));
    const client = new OpenInAppClient("http://127.0.0.1:3080/", { token: "tok", fetchImpl: fetchMock });

    await expect(client.launch("ws", "code.desktop")).resolves.toBe("unknown application");
    await expect(client.launch("ws", "code.desktop")).resolves.toBe("HTTP 500");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:3080/open-in-app/launch");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "content-type": "application/json", authorization: "Bearer tok" });
    expect(JSON.parse(init.body)).toEqual({ workspaceId: "ws", appId: "code.desktop" });
  });

  it("keeps only valid applications and asks nothing for an application with no icon", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      response({
        apps: [
          { id: "code.desktop", name: "Code", kind: "editor", icon: "/open-in-app/apps/code.desktop/icon" },
          { id: "", name: "Broken", kind: "editor", icon: null },
          { id: "tv.desktop", name: "TV", kind: "media", icon: null },
        ],
      })
    );
    const client = new OpenInAppClient("http://127.0.0.1:3080", { fetchImpl: fetchMock });
    const apps = await client.apps();
    expect(apps).toEqual([
      { id: "code.desktop", name: "Code", kind: "editor", icon: "/open-in-app/apps/code.desktop/icon" },
    ]);
    await expect(client.icon({ ...apps![0], icon: null })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives nothing when the catalog refuses, and rejects when the network fails", async () => {
    const client = new OpenInAppClient("http://127.0.0.1:3080", {
      fetchImpl: vi.fn().mockResolvedValue(response({ error: "off" }, { status: 404 })),
    });
    await expect(client.apps()).resolves.toBeUndefined();

    const failing = new OpenInAppClient("http://127.0.0.1:3080", {
      fetchImpl: vi.fn().mockRejectedValue(new Error("network down")),
    });
    await expect(failing.apps()).rejects.toThrow("network down");
  });

  it("turns icon bytes into a data URL with the served content type, and nothing for empty bytes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(response(null, { contentType: "image/svg+xml", bytes: new Uint8Array([1, 2, 3]) }))
      .mockResolvedValueOnce(response(null, { contentType: "image/png", bytes: new Uint8Array() }));
    const client = new OpenInAppClient("http://127.0.0.1:3080", { fetchImpl: fetchMock });
    const app = { id: "zed.desktop", name: "Zed", kind: "editor" as const, icon: "/open-in-app/apps/zed.desktop/icon" };
    await expect(client.icon(app)).resolves.toBe("data:image/svg+xml;base64,AQID");
    await expect(client.icon(app)).resolves.toBeUndefined();
    expect(fetchMock.mock.calls[0][0]).toBe("http://127.0.0.1:3080/open-in-app/apps/zed.desktop/icon");
  });
});
