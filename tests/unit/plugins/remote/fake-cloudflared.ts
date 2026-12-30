/**
 * @module harness/tests/unit/plugins/remote/fake-cloudflared
 * @summary A small program in a temporary folder that stands in for `cloudflared`.
 * Nothing here touches the network: it logs its arguments and the names of its
 * `TUNNEL_*` variables, never their values, and prints what the test asked.
 */
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FAKE_CLOUDFLARED_SOURCE = `#!/usr/bin/env node
const fs = require("node:fs");
// A test worker killed before stop() would adopt this child; exit once our parent is gone.
const originalParent = process.ppid;
setInterval(function () {
  let parent = process.ppid;
  try {
    const stat = fs.readFileSync("/proc/self/stat", "utf8");
    parent = Number(stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\\s+/)[1]);
  } catch {}
  if (parent !== originalParent) process.exit(0);
}, 200).unref();
const args = process.argv.slice(2);
const tunnelVars = Object.keys(process.env)
  .filter((name) => name.startsWith("TUNNEL_"))
  .sort();
const log = process.env.FAKE_CLOUDFLARED_LOG || process.env.FAKE_LOG;
if (log) fs.appendFileSync(log, JSON.stringify({ pid: process.pid, args, tunnelVars, at: Date.now() }) + "\\n");
const mode = process.env.FAKE_CLOUDFLARED || "ready";
function say(text) { process.stdout.write(text + "\\n"); }
function err(text) {
  process.stderr.write(text.replace(/__TOKEN__/g, process.env.TUNNEL_TOKEN || "") + "\\n");
}
if (mode === "silent") {
  setInterval(() => {}, 1000);
  return;
}
if (mode === "exit") {
  err(process.env.FAKE_EXIT_MESSAGE || "ERR failed to register tunnel");
  process.exit(Number(process.env.FAKE_EXIT_CODE || 1));
}
const quick = args.includes("--url");
if (!quick && !process.env.TUNNEL_TOKEN) {
  err("ERR missing tunnel token");
  process.exit(1);
}
if (quick) {
  const address = process.env.FAKE_QUICK_ADDRESS || "https://quiet-words.trycloudflare.com";
  say("2026-12-27T00:00:00Z INF +--------------------------------------------------------------------------------------------+");
  say("2026-12-27T00:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |");
  say("2026-12-27T00:00:00Z INF |  " + address + "  |");
  say("2026-12-27T00:00:00Z INF +--------------------------------------------------------------------------------------------+");
  if (process.env.FAKE_QUICK_NO_REGISTERED === "1") {
    setInterval(() => {}, 1000);
    return;
  }
}
say("INF Starting tunnel tunnelID=test");
say(process.env.FAKE_READY_LINE || "INF Registered tunnel connection connIndex=0");
if (mode === "exit-after-ready") {
  setTimeout(() => {
    err(process.env.FAKE_EXIT_MESSAGE || "ERR connection lost");
    process.exit(Number(process.env.FAKE_EXIT_CODE || 3));
  }, 150);
  return;
}
setInterval(() => {}, 1000);
`;

/** Writes the fake program into a new folder and returns its path. */
export function makeFakeCloudflared(root: string): { dir: string; binary: string; log: string } {
  const dir = join(root, "bin");
  mkdirSync(dir, { recursive: true });
  const binary = join(dir, "cloudflared");
  writeFileSync(binary, FAKE_CLOUDFLARED_SOURCE, "utf8");
  chmodSync(binary, 0o755);
  return { dir, binary, log: join(root, "cloudflared.log") };
}
