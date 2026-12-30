/**
 * @module harness/tests/unit/server/remote/entry.test
 * @summary The remote entry: Host/Origin, funnel, the door decides and not the headers, SSE comments,
 * page and API in one address, and the adapter over the socket address.
 */
import "reflect-metadata";
import { request as httpRequest } from "node:http";
import { connect } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { isRemoteEntryRequest, remoteVisitorOf } from "@decaf-ts/harness-plugin-sdk/shared";
import { decideRemoteMethodAccess } from "../../../../src/backend/server/auth/remote-method.guard";
import { injectRemoteApi } from "../../../../src/backend/server/remote/client";
import { HOST, VISITOR, call, openEntry, removeDirs } from "./entry-support";

afterEach(removeDirs);

describe("RemoteEntry", () => {
  it("C05 Host of another name and a write or upgrade without the right Origin are 403", async () => {
    const { handle } = await openEntry({});
    try {
      const wrongHost = await call(handle.port, { path: "/api/settings", host: "evil.example" });
      expect(wrongHost.status).toBe(403);
      const missingOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes" },
        body: {},
      });
      expect(missingOrigin.status).toBe(403);
      const otherOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: "https://other.example" },
        body: {},
      });
      expect(otherOrigin.status).toBe(403);
      const insecureOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: `http://${HOST}` },
        body: {},
      });
      expect(insecureOrigin.status).toBe(403);
      const sameOrigin = await call(handle.port, {
        method: "POST",
        path: "/api/sessions",
        headers: { "x-test-visitor": "yes", origin: `https://${HOST}` },
        body: {},
      });
      expect(sameOrigin.status).toBe(200);
    } finally {
      await handle.close();
    }
  });

  it("C06 the door decides, not the headers; a visitor follows a spread copy and never comes from the network", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const forged = await call(handle.port, {
        path: "/api/sessions",
        headers: {
          "x-test-visitor": "yes",
          "x-forwarded-for": "127.0.0.1",
          "decaf.harness.remote-visitor": "device-1",
          "x-harness-desktop-secret": "device-1",
        },
      });
      expect(forged.status).toBe(200);
      expect(seen.at(-1)?.visitor).toEqual(VISITOR);
      expect(seen.at(-1)?.remoteAddress).toBe("remote");
      expect(remoteVisitorOf({ headers: seen.at(-1)!.headers })).toEqual(VISITOR);
      const copy = { ...(seen.at(-1)!.headers as Record<string, unknown>) };
      expect(remoteVisitorOf({ headers: copy })).toEqual(VISITOR);

      const notAdmitted = await call(handle.port, {
        path: "/api/sessions",
        headers: {
          "x-forwarded-for": "127.0.0.1",
          "decaf.harness.remote-visitor": "device-1",
          "x-test-entry": "yes",
        },
      });
      expect(notAdmitted.status).toBe(401);
      // On the main port, the same headers never make a visitor: a symbol cannot come over the network.
      expect(remoteVisitorOf({ headers: { "x-forwarded-for": "127.0.0.1", host: "localhost", "decaf.harness.remote-visitor": "device-1" } })).toBeUndefined();
      expect(isRemoteEntryRequest({ headers: { "x-forwarded-for": "127.0.0.1" } })).toBe(false);
      const main = decideRemoteMethodAccess({ authorization: undefined, remoteAddress: "127.0.0.1" }, "");
      expect(main.allowed).toBe(true);
    } finally {
      await handle.close();
    }
  });

  it("C21 a request with Tailscale-Funnel-Request is 403, with a visitor too", async () => {
    const { handle } = await openEntry({});
    try {
      const anonymous = await call(handle.port, { path: "/api/sessions", headers: { "tailscale-funnel-request": "1" } });
      expect(anonymous.status).toBe(403);
      const withVisitor = await call(handle.port, {
        path: "/api/sessions",
        headers: { "tailscale-funnel-request": "1", "x-test-visitor": "yes", host: HOST },
      });
      expect(withVisitor.status).toBe(403);
    } finally {
      await handle.close();
    }
  });

  it("C26 after silence the entry adds one SSE comment between whole events", async () => {
    const { handle, streams } = await openEntry({ sseCommentMs: 40 });
    try {
      const response = await new Promise<{ res: any; chunks: string[] }>((resolve, reject) => {
        const req = httpRequest(
          { host: "127.0.0.1", port: handle.port, path: "/api/sse", headers: { host: HOST, "x-test-visitor": "yes" } },
          (res) => {
            const chunks: string[] = [];
            res.on("data", (chunk) => chunks.push(chunk.toString("utf8")));
            resolve({ res, chunks });
          }
        );
        req.on("error", reject);
        req.end();
      });
      await new Promise((resolve) => setTimeout(resolve, 120));
      const text = response.chunks.join("");
      expect(text).toContain("data: one\n\n: keep-alive\n\n");
      expect(text.indexOf(": keep-alive")).toBeGreaterThan(text.indexOf("data: one\n\n"));
      // A half-written event gets no comment inside it.
      const before = response.chunks.join("").length;
      streams[0]?.();
      await new Promise((resolve) => setTimeout(resolve, 120));
      const afterHalf = response.chunks.join("").slice(before);
      // A comment written just before the half event may still arrive here; none may follow it.
      expect(afterHalf).toContain("data: later");
      expect(afterHalf.slice(afterHalf.indexOf("data: later"))).not.toContain(": keep-alive");
      response.res.destroy();
    } finally {
      await handle.close();
    }
  });

  it("C27 page and API in one address, without a device only the sign-in page and its routes", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const page = await call(handle.port, { path: "/home", headers: { "x-test-visitor": "yes" } });
      expect(page.status).toBe(200);
      expect(page.text).toContain('location.origin + "/api"');
      expect(page.text).toContain('HARNESS_API_TOKEN = ""');
      const asset = await call(handle.port, { path: "/app.js", headers: { "x-test-visitor": "yes" } });
      expect(asset.status).toBe(200);
      expect(asset.text).toContain("console.log");
      const api = await call(handle.port, { path: "/api/settings", headers: { "x-test-visitor": "yes" } });
      expect(api.status).toBe(200);
      expect(seen.at(-1)?.url).toBe("/settings");
      const root = await call(handle.port, { path: "/api", headers: { "x-test-visitor": "yes" } });
      expect(root.status).toBe(200);
      expect(seen.at(-1)?.url).toBe("/");

      const signIn = await call(handle.port, { path: "/sign-in" });
      expect(signIn.status).toBe(200);
      expect(signIn.text).toContain("sign in");
      const ask = await call(handle.port, {
        path: "/sign-in/ask",
        method: "POST",
        headers: { origin: `https://${HOST}` },
        body: { label: "Phone" },
      });
      expect(ask.status).toBe(202);
      expect(ask.body).toEqual({ id: "req-1" });
      const apiWithoutDevice = await call(handle.port, { path: "/api/sessions" });
      expect(apiWithoutDevice.status).toBe(401);
      expect(apiWithoutDevice.headers["content-type"]).toContain("application/json");
      const navigation = await call(handle.port, { path: "/home" });
      expect(navigation.status).toBe(401);
      expect(navigation.headers["content-type"]).toContain("text/html");
    } finally {
      await handle.close();
    }
  });


  it("S3 every answer leaves with private or an already safe cache directive", async () => {
    const app = {
      request: (req: any, res: any) => {
        if (req.url === "/image.png") {
          res.writeHead(200, { "content-type": "image/png", "cache-control": "public, max-age=3600" });
          res.end("img");
          return;
        }
        if (req.url === "/preview") {
          res.writeHead(200, { "content-type": "image/jpeg" });
          res.end("jpg");
          return;
        }
        if (req.url === "/nothing") {
          res.statusCode = 304;
          res.end();
          return;
        }
        if (req.url === "/private") {
          res.writeHead(200, { "cache-control": "private, max-age=60" });
          res.end("p");
          return;
        }
        if (req.url === "/store") {
          res.writeHead(200, { "cache-control": "no-store" });
          res.end("s");
          return;
        }
        res.setHeader("cache-control", "no-cache");
        res.end("x");
      },
      upgrade: () => undefined,
    };
    const { handle } = await openEntry({ app, files: { "photo.png": "png" } });
    try {
      const image = await call(handle.port, { path: "/api/image.png", headers: { "x-test-visitor": "yes" } });
      expect(image.status).toBe(200);
      expect(image.headers["cache-control"]).toBe("private, max-age=3600");
      const preview = await call(handle.port, { path: "/api/preview", headers: { "x-test-visitor": "yes" } });
      expect(preview.status).toBe(200);
      expect(preview.headers["cache-control"]).toBe("private, no-cache");
      const notModified = await call(handle.port, { path: "/api/nothing", headers: { "x-test-visitor": "yes" } });
      expect(notModified.status).toBe(304);
      expect(notModified.headers["cache-control"]).toBe("private, no-cache");
      const page = await call(handle.port, { path: "/home", headers: { "x-test-visitor": "yes" } });
      expect(page.status).toBe(200);
      expect(String(page.headers["cache-control"])).not.toContain("public");
      expect(String(page.headers["cache-control"])).toMatch(/no-cache|private/);
      const asset = await call(handle.port, { path: "/photo.png", headers: { "x-test-visitor": "yes" } });
      expect(asset.status).toBe(200);
      expect(String(asset.headers["cache-control"])).not.toContain("public");
      expect(String(asset.headers["cache-control"])).toMatch(/no-cache|private/);
      const kept = await call(handle.port, { path: "/api/private", headers: { "x-test-visitor": "yes" } });
      expect(kept.headers["cache-control"]).toBe("private, max-age=60");
      const stored = await call(handle.port, { path: "/api/store", headers: { "x-test-visitor": "yes" } });
      expect(stored.headers["cache-control"]).toBe("no-store");
    } finally {
      await handle.close();
    }
  });


  it("S3 note: plain http on a public address only redirects to https, and https carries HSTS", async () => {
    const { handle } = await openEntry({});
    try {
      const plain = await call(handle.port, {
        path: "/sign-in?x=1",
        headers: { "cf-visitor": JSON.stringify({ scheme: "http" }) },
      });
      expect(plain.status).toBe(308);
      expect(plain.headers.location).toBe(`https://${HOST}/sign-in?x=1`);
      expect(plain.headers["strict-transport-security"]).toBeUndefined();
      const forwarded = await call(handle.port, { path: "/api/settings", headers: { "x-forwarded-proto": "http" } });
      expect(forwarded.status).toBe(308);
      const secure = await call(handle.port, { path: "/sign-in", headers: { "x-forwarded-proto": "https" } });
      expect(secure.status).toBe(200);
      expect(String(secure.headers["strict-transport-security"])).toContain("max-age=31536000");
    } finally {
      await handle.close();
    }
  });

  it("S4 the page global for the connection is written only for a known forced type", () => {
    expect(injectRemoteApi("<html><head></head></html>")).not.toContain("HARNESS_CONNECTION_TYPE");
    const page = injectRemoteApi("<html><head></head></html>", { connection: "websocket" });
    expect(page).toContain('globalThis.HARNESS_CONNECTION_TYPE = "websocket";');
    const invalid = injectRemoteApi("<html><head></head></html>", {
      connection: "bad<script>" as never,
    });
    expect(invalid).not.toContain("HARNESS_CONNECTION_TYPE");
  });

  it("S2 note: every answer forbids another site framing it, and own previews still load", async () => {
    const app = {
      request: (req: any, res: any) => {
        if (req.url === "/preview") {
          res.writeHead(200, {
            "content-type": "text/html",
            "content-security-policy": "default-src 'self'; sandbox",
          });
          res.end("<html>own preview</html>");
          return;
        }
        if (req.url === "/refresh") {
          res.writeHead(304, {
            "content-security-policy": "default-src 'none'; frame-ancestors *",
          });
          res.end();
          return;
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: true }));
      },
      upgrade: () => undefined,
    };
    const { handle } = await openEntry({ app });
    try {
      for (const path of ["/sign-in", "/api/settings", "/api/preview", "/api/refresh"]) {
        const answer = await call(handle.port, { path, headers: { "x-test-visitor": "yes" } });
        expect(answer.headers["x-frame-options"], path).toBe("SAMEORIGIN");
        const policy = String(answer.headers["content-security-policy"] ?? "");
        expect(policy, path).toContain("frame-ancestors 'self'");
        expect(policy, path).not.toContain("frame-ancestors *");
      }
      const preview = await call(handle.port, { path: "/api/preview", headers: { "x-test-visitor": "yes" } });
      expect(preview.status).toBe(200);
      expect(preview.text).toContain("own preview");
      expect(String(preview.headers["content-security-policy"])).toContain("default-src 'self'");
      expect(String(preview.headers["content-security-policy"])).toContain("sandbox");
      const refresh = await call(handle.port, { path: "/api/refresh", headers: { "x-test-visitor": "yes" } });
      expect(refresh.status).toBe(304);
    } finally {
      await handle.close();
    }
  });

  it("refuses an upgrade without a visitor with 401 and lets an admitted one into the updates door", async () => {
    const { handle, seen } = await openEntry({});
    try {
      const refused = await upgrade(handle.port, { "x-test-visitor": "no" });
      expect(refused.text).toContain("401");
      const accepted = await upgrade(handle.port, { "x-test-visitor": "yes" });
      expect(accepted.text).toContain("101");
      expect(seen.at(-1)?.visitor).toEqual(VISITOR);
      accepted.socket.destroy();
    } finally {
      await handle.close();
    }
  });

  it("disconnect ends the open streams of one visitor and close ends the listener", async () => {
    const { handle } = await openEntry({ sseCommentMs: 10_000 });
    const stream = await openRaw(handle.port, "/api/hold", { "x-test-visitor": "yes" });
    await new Promise((resolve) => setTimeout(resolve, 30));
    handle.disconnect(VISITOR.id);
    await stream.closed;
    await handle.close();
    const after = call(handle.port, { path: "/sign-in" }).then(
      () => "answered",
      () => "refused"
    );
    expect(await after).toBe("refused");
  });
});

interface UpgradeResult {
  text: string;
  socket: ReturnType<typeof connect>;
}

function upgrade(port: number, headers: Record<string, string>): Promise<UpgradeResult> {
  return new Promise((resolve) => {
    const socket = connect(port, "127.0.0.1", () => {
      const lines = [
        "GET /api/updates HTTP/1.1",
        `Host: ${HOST}`,
        "Connection: Upgrade",
        "Upgrade: websocket",
        "Sec-WebSocket-Version: 13",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        `Origin: https://${HOST}`,
        ...Object.entries(headers).map(([key, value]) => `${key}: ${value}`),
        "",
        "",
      ];
      socket.write(lines.join("\r\n"));
    });
    let text = "";
    socket.on("data", (chunk) => {
      text += chunk.toString("utf8");
      resolve({ text, socket });
    });
    socket.on("close", () => resolve({ text, socket }));
    socket.on("error", () => resolve({ text, socket }));
  });
}

function openRaw(port: number, path: string, headers: Record<string, string>): Promise<{ status: number; closed: Promise<void> }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      { host: "127.0.0.1", port, path, headers: { host: HOST, ...headers } },
      (res) => {
        const closed = new Promise<void>((done) => res.on("close", () => done()));
        res.on("data", () => undefined);
        resolve({ status: res.statusCode ?? 0, closed });
      }
    );
    req.on("error", reject);
    req.end();
  });
}
