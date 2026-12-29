/**
 * @module harness/tests/unit/plugins/remote/fake-tailscale
 * @summary A small program in a temporary folder that stands in for `tailscale` and `cloudflared`.
 * Nothing here touches the network: it writes its arguments to a log and prints what the test asked.
 */
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FAKE_TAILSCALE_SOURCE = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const log = process.env.FAKE_LOG;
if (log) fs.appendFileSync(log, JSON.stringify({ pid: process.pid, args }) + "\\n");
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
const mode = process.env.FAKE_SERVE || "ready";
function say(text) { process.stdout.write(text + "\\n"); }
function err(text) { process.stderr.write(text + "\\n"); }
if (args[0] === "whois") {
  const address = args[args.length - 1];
  const trace = process.env.FAKE_WHOIS_TRACE;
  const record = (event, extra) => {
    if (trace) fs.appendFileSync(trace, JSON.stringify({ event, pid: process.pid, at: Date.now(), ...extra }) + "\\n");
  };
  record("start", { address });
  const finish = () => {
    record("end", { address });
    if (process.env.FAKE_WHOIS === "fail") { err("unknown peer"); process.exit(1); }
    const raw = process.env.FAKE_WHOIS_ECHO === "1"
      ? JSON.stringify({ Node: { Addresses: [address] } })
      : (process.env.FAKE_WHOIS || "{}");
    say(raw);
    process.exit(0);
  };
  const delay = Number(process.env.FAKE_WHOIS_DELAY || "0");
  if (delay > 0) { setTimeout(finish, delay); return; }
  finish();
  return;
}
if (args[0] === "status" && args[1] === "--json") {
  if (process.env.FAKE_STATUS === "fail") { err("tailscale status failed"); process.exit(1); }
  say(process.env.FAKE_STATUS || JSON.stringify({ BackendState: "Running", Self: { DNSName: "box.tail1234.ts.net." } }));
  process.exit(0);
}
if (args[0] === "debug" && args[1] === "prefs") {
  const operator = process.env.FAKE_OPERATOR === "missing" ? "" : (process.env.FAKE_OPERATOR_USER || "ana");
  say(JSON.stringify({ OperatorUser: operator }));
  process.exit(0);
}
if (args[0] === "serve" && args[1] === "status") {
  say(process.env.FAKE_SERVE_STATUS || "{}");
  process.exit(0);
}
if (args[0] === "up") {
  if (process.env.FAKE_OPERATOR === "missing") {
    err("Access denied: must be run as root or set an operator");
    process.exit(1);
  }
  if (process.env.FAKE_UP === "fail") { err("up failed"); process.exit(1); }
  const url = process.env.FAKE_UP_URL || "https://login.tailscale.com/a/fake-login";
  err("To authenticate, visit: " + url);
  if (process.env.FAKE_UP_HOLD === "1") { setInterval(() => {}, 1000); return; }
  process.exit(0);
}
if (args[0] === "serve" && args.some((a) => a === "off")) {
  process.exit(0);
}
if (args[0] === "serve") {
  if (mode === "permission") { err("access denied: must be run as root or set an operator for serve"); process.exit(1); }
  if (mode === "consent") { say("To enable HTTPS, visit " + (process.env.FAKE_CONSENT_URL || "https://login.tailscale.com/a/consent123")); process.exit(0); }
  if (mode === "exit") { err(process.env.FAKE_EXIT_MESSAGE || "boom: cannot serve"); process.exit(Number(process.env.FAKE_EXIT_CODE || 1)); }
  if (mode === "silent") { setInterval(() => {}, 1000); return; }
  say("Available within your tailnet:");
  say(process.env.FAKE_READY_LINE || "https://box.tail1234.ts.net/");
  say("|-- / proxy " + (args[2] || "http://127.0.0.1:3085"));
  say("Press Ctrl+C to exit.");
  if (mode === "exit-after-ready") {
    setTimeout(() => { err(process.env.FAKE_EXIT_MESSAGE || "connection to the tailnet was lost"); process.exit(Number(process.env.FAKE_EXIT_CODE || 3)); }, 150);
    return;
  }
  setInterval(() => {}, 1000);
  return;
}
process.exit(0);
`;

/** Writes the fake program into a new folder and returns its path. */
export function makeFakeTailscale(root: string): { dir: string; binary: string; log: string } {
  const dir = join(root, "bin");
  mkdirSync(dir, { recursive: true });
  const binary = join(dir, "tailscale");
  writeFileSync(binary, FAKE_TAILSCALE_SOURCE, "utf8");
  chmodSync(binary, 0o755);
  return { dir, binary, log: join(root, "tailscale.log") };
}

/** Ends every child recorded in the given fake logs; used when a test fails before stop(). */
export function stopFakeChildren(...logs: Array<string | undefined>): void {
  for (const log of logs) {
    if (!log) continue;
    let text: string;
    try {
      text = readFileSync(log, "utf8");
    } catch {
      continue;
    }
    for (const line of text.split("\n")) {
      if (!line.trim()) continue;
      try {
        const pid = (JSON.parse(line) as { pid?: number }).pid;
        if (typeof pid === "number" && pid > 0 && pid !== process.pid) process.kill(pid, "SIGKILL");
      } catch {
        // already gone or not a pid line
      }
    }
  }
}
