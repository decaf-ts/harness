/**
 * One server life of the onboarding path suite, in a process of its own, so that nothing survives a
 * restart except the data root. Run as
 * `node path-driver.mjs <path|home|step2|step2-after> <root> <workspaceDir> <providerUrl> <key>`
 * with the persistence folder under `<root>`; prints one JSON line prefixed `RESULT `.
 */
import "reflect-metadata";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import process from "node:process";

const [phase, root, workspaceFolder, providerUrl, key] = process.argv.slice(2);
const dataRoot = join(root, "data");
const alias = "onboarding-path";
process.env.HARNESS__HOME = join(root, "home");
process.env.PERSISTENCE__ROOT = dataRoot;
process.env.PERSISTENCE_ALIAS = alias;
process.env.PERSISTENCE__ALIAS = alias;
process.env.PERSISTENCE__ADAPTER = "fs";
process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = "127.0.0.1";
process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
process.env.HARNESS__LLM__PROVIDER = "mock";
delete process.env.HARNESS__AUTH__TOKEN;
mkdirSync(process.env.HARNESS__HOME, { recursive: true });
mkdirSync(workspaceFolder, { recursive: true });

const { bootstrapHarnessServer } = await import("../../../../lib/esm/backend/server/bootstrap.js");
const server = await bootstrapHarnessServer({
  persistence: { adapter: "fs", alias, root: dataRoot },
  port: 0,
  host: "127.0.0.1",
  patchPath: false,
});
await server.listen();
const port = server.app.getHttpServer().address().port;
const base = `http://127.0.0.1:${port}`;

async function call(path, method = "GET", body) {
  const response = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status: response.status, body: json };
}

const out = {};
const calls = [];
const put = async (path, body) => {
  calls.push(`PUT ${path} ${Object.keys(body).join(",")}`);
  return call(path, "PUT", body);
};
const post = async (path, body) => {
  calls.push(`POST ${path}`);
  return call(path, "POST", body);
};
const get = async (path) => {
  calls.push(`GET ${path}`);
  return call(path);
};

try {
  if (phase === "path") {
    out.initial = (await get("/general-settings")).body?.onboarding;
    const opening = await put("/general-settings", { onboarding: "providers.onboarding" });
    out.opening = { status: opening.status, value: opening.body?.onboarding };
    const listing = await post("/providers/models", {
      baseUrl: providerUrl,
      protocol: "openai-completions",
      apiKey: key,
    });
    out.listing = { status: listing.status, models: (listing.body?.models ?? []).map((m) => m.id) };
    // The model answers before anything is stored: a refused model stores nothing.
    const asked = await post("/providers/test-model", {
      model: "good-model",
      baseUrl: providerUrl,
      protocol: "openai-completions",
      apiKey: key,
      apiKeyOrigin: providerUrl,
    });
    out.asked = { status: asked.status, ok: asked.body?.ok };
    const created = await post("/providers", {
      label: "Onboarding Test",
      protocol: "openai-completions",
      baseUrl: providerUrl,
      models: [
        { id: "good-model", enabled: true },
        { id: "bad-model", enabled: false },
      ],
      enabled: false,
      apiKey: key,
      apiKeyOrigin: providerUrl,
    });
    out.created = { status: created.status, enabled: created.body?.enabled };
    out.providerId = created.body?.id;
    const enabled = await call(`/providers/${encodeURIComponent(out.providerId)}`, "PUT", { enabled: true });
    calls.push("PUT /providers/:id {enabled}");
    out.enabled = enabled.status;
    const chosen = await put("/providers/default", { provider: out.providerId, model: "good-model" });
    out.chosen = { status: chosen.status, provider: chosen.body?.provider, model: chosen.body?.model };
    out.toPlugins = (await put("/general-settings", { onboarding: "core.onboarding" })).body?.onboarding;
    const statuses = await get("/plugins");
    out.statuses = statuses.status;
    const ticked = (statuses.body ?? []).filter(
      (plugin) => plugin.onboarding?.optional === true && plugin.onboarding.selected === true
    );
    out.ticked = ticked.map((plugin) => plugin.name);
    for (const plugin of ticked.filter((entry) => !entry.enabled)) {
      const answer = await call(`/plugins/${encodeURIComponent(plugin.name)}/enable`, "POST", {});
      calls.push(`POST /plugins/:name/enable`);
      out[`enable:${plugin.name}`] = answer.status;
    }
    out.toWorkspace = (await put("/general-settings", { onboarding: "workspaces.onboarding" })).body?.onboarding;
    out.mode = (await put("/general-settings", { sessionPermission: "edits" })).status;
    const workspace = await post("/workspaces", { path: workspaceFolder, title: "demo" });
    out.workspaceStatus = workspace.status;
    out.workspaceId = workspace.body?.workspace?.workspaceId ?? workspace.body?.workspaceId ?? "";
    const done = await put("/general-settings", { onboarding: "done" });
    out.done = { status: done.status, value: done.body?.onboarding };
  } else if (phase === "home") {
    out.onboarding = (await get("/general-settings")).body?.onboarding;
    out.default = (await get("/providers/default")).body;
    out.providers = ((await get("/ai/providers")).body ?? []).map((entry) => entry.id);
    out.workspaces = ((await get("/workspaces")).body ?? []).map((entry) => entry.workspaceId);
  } else if (phase === "step2") {
    out.initial = (await get("/general-settings")).body?.onboarding;
    out.first = (await put("/general-settings", { onboarding: "providers.onboarding" })).status;
    out.second = (await put("/general-settings", { onboarding: "core.onboarding" })).status;
  } else if (phase === "step2-after") {
    out.onboarding = (await get("/general-settings")).body?.onboarding;
  }
  out.calls = calls;
  console.log("RESULT " + JSON.stringify(out));
} catch (error) {
  console.log("RESULT " + JSON.stringify({ error: String(error?.stack ?? error) }));
} finally {
  await server.close();
  process.exit(0);
}
