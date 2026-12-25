/**
 * @module harness/tests/integration/server/live-door-legacy-probe
 * @summary Run by `live-door.test.ts` under a Node without `shouldUpgradeCallback`: the door must
 * attach nothing, and a program that offers `h2c` must get normal REST answers, bodies included.
 */
import assert from "node:assert/strict";
import { createServer, request, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { LiveDoor } from "../../../src/backend/server/live/LiveDoor";

function plain(
  port: number,
  method: string,
  path: string,
  body = ""
): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const asked = request({
      host: "127.0.0.1",
      port,
      method,
      path,
      headers: {
        Connection: "Upgrade, HTTP2-Settings",
        Upgrade: "h2c",
        "HTTP2-Settings": "AAMAAABkAAQAAP__",
        ...(body ? { "Content-Type": "application/json", "Content-Length": String(Buffer.byteLength(body)) } : {}),
      },
    });
    asked.on("upgrade", (response: IncomingMessage, socket) => {
      socket.destroy();
      resolve({ status: response.statusCode!, body: "" });
    });
    asked.on("response", (response) => {
      let text = "";
      response.on("data", (part) => (text += String(part)));
      response.on("end", () => resolve({ status: response.statusCode!, body: text }));
    });
    asked.on("error", reject);
    asked.end(body);
  });
}

async function main(): Promise<void> {
  const server = createServer((asked, response) => {
    const parts: Buffer[] = [];
    asked.on("data", (part: Buffer) => parts.push(part));
    asked.on("end", () => response.end(`${asked.method}:${Buffer.concat(parts).toString()}`));
  });
  const carrier = server as { shouldUpgradeCallback?: unknown };
  assert.equal(carrier.shouldUpgradeCallback, undefined, "this Node has the upgrade callback");
  const door = new LiveDoor({
    live: {} as never,
    hostAllowed: () => true,
    originAllowed: () => true,
    tokenAllowed: () => true,
  });
  door.attach(server);
  assert.equal(server.listenerCount("upgrade"), 0, "the door listened to upgrades");
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const port = (server.address() as AddressInfo).port;
    assert.deepEqual(await plain(port, "GET", "/plugins"), { status: 200, body: "GET:" });
    assert.deepEqual(await plain(port, "POST", "/sessions", '{"title":"x"}'), {
      status: 200,
      body: 'POST:{"title":"x"}',
    });
  } finally {
    door.close();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  process.stdout.write("ok\n");
}

void main().catch((error) => {
  process.stderr.write(`${(error as Error).stack ?? String(error)}\n`);
  process.exit(1);
});
