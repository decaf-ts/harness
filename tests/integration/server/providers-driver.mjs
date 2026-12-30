/**
 * One life of the built server with its built plugins, in a process of its own: nothing survives
 * between two lives except the data root, and `NODE_EXTRA_CA_CERTS` is read at the start. Sends
 * `{ url }` when it listens and answers `{ failureOf }`, `{ rename }` and `{ close }` messages.
 */
import "reflect-metadata";
import process from "node:process";
import { Service } from "@decaf-ts/core";
import { resolveBootstrapOptions } from "../../../lib/esm/backend/cli/runtime.js";
import { bootstrapHarnessServer } from "../../../lib/esm/backend/server/bootstrap.js";
import { SessionsApiService } from "../../../lib/esm/backend/server/services/SessionsApiService.js";

// No request leaves the machine: one that tries is reported, and refused.
const realFetch = globalThis.fetch;
const outbound = [];
globalThis.fetch = (input, init) => {
  const { hostname } = new URL(String(input?.url ?? input));
  if (hostname === "127.0.0.1") return realFetch(input, init);
  outbound.push(hostname);
  return Promise.reject(new Error(`outbound request to ${hostname}`));
};

const server = await bootstrapHarnessServer({
  ...resolveBootstrapOptions({ profile: "base", port: 0, host: "127.0.0.1" }),
  patchPath: false,
});
await server.listen();

const answers = {
  failureOf: async ({ sessionId }) => server.app.get(SessionsApiService).failureOf(sessionId),
  // What a session of an earlier version holds: a provider nobody registered.
  storeSelection: async ({ sessionId, ...selection }) => {
    await Service.get("harness-sessions").updateSession(sessionId, selection);
  },
  events: async ({ sessionId }) => Service.get("harness-sessions").history(sessionId),
  outbound: async () => outbound,
  close: async () => {
    await server.close();
    setTimeout(() => process.exit(0));
  },
};
process.on("message", ({ id, ask, ...rest }) => {
  answers[ask](rest).then(
    (value) => process.send({ id, value }),
    (error) => process.send({ id, error: String(error?.stack ?? error) })
  );
});
process.send({ url: `http://127.0.0.1:${server.app.getHttpServer().address().port}` });
