/**
 * The creator installs a scaffold under a data folder outside the repository, turns it on and calls it.
 * Plain Node, as the server runs: the test runner does not follow the `node_modules` link to the packages of the harness.
 * Arguments: the data folder and the scenario. `console` (default) runs the console requests; `break` installs and
 * then fails a `harness_plugins` update; `restarted`, a second process on the same folder, calls the plugin. Each
 * prints one JSON line.
 */
/* global process */
const [home, scenario = "console"] = process.argv.slice(2);
const token = "scaffold-approval-token-000000";
Object.assign(process.env, { HARNESS__HOME: home, HARNESS__LLM__PROVIDER: "mock", HARNESS__APPROVAL__TOKEN: token });

const { lstat } = await import("node:fs/promises");
const repository = process.cwd();
const { bootstrapHarnessServer } = await import(`${repository}/lib/esm/backend/server/bootstrap.js`);
const server = await (
  await bootstrapHarnessServer({
    persistence: { adapter: "fs", alias: "creator-outside" },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginDirs: [`${repository}/plugins/creator`, `${repository}/plugins/workspaces`],
    enabledPlugins: ["@decaf-ts/harness-creator", ...(scenario === "restarted" ? ["harness-outside"] : [])],
  })
).listen();
const base = `http://127.0.0.1:${server.app.getHttpServer().address().port}`;

async function call(path, method = "GET", body, approval) {
  const headers = { "content-type": "application/json", ...(approval ? { "x-harness-approval-token": approval } : {}) };
  const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text) };
  } catch {
    return { status: response.status, body: text };
  }
}
const human = async () => (await call("/approvals/session", "POST", {}, token)).body.token;

/** A console request up to its apply. */
async function apply(prompt, action, files) {
  const { id } = (await call("/creator/requests", "POST", { prompt, action, files, target: "harness-outside" })).body;
  const summary = (await call(`/creator/requests/${id}/plan`, "POST", {})).body.plan?.summary;
  await call(`/creator/requests/${id}/build`, "POST", {});
  await call(`/creator/requests/${id}/approve`, "POST", { approved: true }, await human());
  const { body } = await call(`/creator/requests/${id}/apply`, "POST", {}, await human());
  return { id, summary, status: body.status === "applied" ? "applied" : (body.error ?? body) };
}
const rollback = async (id) => (await call(`/creator/requests/${id}/rollback`, "POST", {}, await human())).body.status;

const linkedAt = (name) => lstat(`${home}/plugins/${name}/node_modules`).then(() => true, () => false);
const ping_ = async () => {
  const { status, body } = await call("/harness-outside/ping");
  return status === 200 ? body : status;
};
const installScaffold = () => apply("create a plugin called harness-outside with settings, a tool and a screen", "install");

async function print(result) {
  await server.close();
  process.stdout.write(`\nRESULT ${JSON.stringify(result)}\n`);
  process.exit(0);
}

if (scenario === "restarted") await print({ ping: await ping_(), linked: await linkedAt("harness-outside") });
if (scenario === "break") {
  await installScaffold();
  await call("/plugins/harness-outside/enable", "POST", {});
  await call("/harness-outside/settings", "PUT", { reply: "hi" });
  const { Service } = await import(`${repository}/node_modules/@decaf-ts/core/lib/esm/index.js`);
  const error = await Service.get("harness-plugins").update("harness-outside").then(() => "", (e) => e.message);
  // The creator links again when the catalogue changes, which the restore does without waiting for it.
  for (let i = 0; i < 50 && !(await linkedAt("harness-outside")); i++) await new Promise((done) => setTimeout(done, 100));
  await print({ error, ping: await ping_(), linked: await linkedAt("harness-outside") });
}

const { id, summary, status: applied } = await installScaffold();
const enabled = (await call("/plugins/harness-outside/enable", "POST", {})).body.enabled;
await call("/harness-outside/settings", "PUT", { reply: "hi" });
const ping = (await call("/harness-outside/ping")).body;
const listed = (await call("/plugins/ui-contributions")).body.settings.map((item) => item.id);
// An update of an authored package whose entry does not load: the console restores the scaffold, linked again.
const broken = [
  {
    path: "package.json",
    content: JSON.stringify({
      name: "harness-outside",
      version: "0.0.2",
      type: "module",
      decaf: { plugin: { apiVersion: 2, id: "harness-outside", capabilities: [], entry: "./index.js" } },
    }),
  },
  { path: "index.js", content: "throw new Error(\"broken\");" },
];
const failed = await apply("update the harness-outside plugin", "update", broken);
const restored = [failed.status === "applied", await linkedAt("harness-outside"), await ping_()];
const update = await apply("update the harness-outside plugin with a tool", "update");
const updated = [update.status, await ping_(), await rollback(update.id), await ping_()];
const removal = await apply("remove the harness-outside plugin", "remove");
const removed = [removal.status, await ping_(), await rollback(removal.id), await ping_()];
await rollback(id);
const after = (await call("/harness-outside/ping")).status;

// The workspaces plugin is off here, and its names still count: `workspace` gives its class and table.
const { id: clash } = (await call("/creator/requests", "POST", { prompt: "create a plugin", target: "workspace" })).body;
const taken = (await call(`/creator/requests/${clash}/plan`, "POST", {})).body.error;

// An authored package that claims to be a scaffold.
const files = [
  {
    path: "package.json",
    content: JSON.stringify({
      name: "harness-claims",
      version: "0.0.1",
      type: "module",
      creator: {},
      decaf: { plugin: { apiVersion: 2, id: "claims", capabilities: [], entry: "./index.js" } },
    }),
  },
  { path: "index.js", content: "export default { name: \"claims\", register() {} };" },
];
const { id: claim } = (await call("/creator/requests", "POST", { prompt: "create it", target: "harness-claims", files })).body;
await call(`/creator/requests/${claim}/plan`, "POST", {});
await call(`/creator/requests/${claim}/build`, "POST", {});
await call(`/creator/requests/${claim}/approve`, "POST", { approved: true }, await human());
const claimed = (await call(`/creator/requests/${claim}/apply`, "POST", {}, await human())).body;
const linked = await linkedAt("harness-claims");
const proposal = [claimed.status === "applied" ? "applied" : (claimed.error ?? claimed), linked];

await print({ summary, applied, enabled, ping, listed, updated, removed, after, taken, proposal, restored });
