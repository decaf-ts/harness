// usage: node probe.mjs <pluginRoot> <port>
const [,, pluginRoot, portArg] = process.argv;
const R = "/home/demerson/development/pdm/harness";
process.env.HARNESS__HOME = process.env.HARNESS__HOME || process.cwd() + "/home";
process.env.HARNESS__LLM__PROVIDER = "mock";
const { bootstrapHarnessServer } = await import(R + "/lib/esm/server/bootstrap.js");
const server = await bootstrapHarnessServer({
  persistence: { adapter: "ram", alias: "bug29-probe" },
  port: Number(portArg),
  host: "127.0.0.1",
  patchPath: false,
  pluginRoots: [pluginRoot],
  enabledPlugins: ["@decaf-ts/harness-genui"],
});
const started = await server.listen();
const base = `http://127.0.0.1:${started.port ?? portArg}`;
for (const file of ["echarts.js", "mermaid.js", "three.js", "maplibre.js"]) {
  const res = await fetch(`${base}/genui/assets/${file}`);
  const body = await res.text();
  console.log(file, res.status, res.headers.get("content-type"), body.slice(0, 60).replace(/\n/g, " "));
}
console.log("plugins", JSON.stringify((await (await fetch(`${base}/plugins`)).json()).plugins?.map?.((p) => ({ id: p.id, status: p.status }))));
await server.close();
process.exit(0);
