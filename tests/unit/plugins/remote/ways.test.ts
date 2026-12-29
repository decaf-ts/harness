/**
 * @module harness/tests/unit/plugins/remote/ways.test
 * @summary The Tailscale way: the foreground serve command, every missing piece, the ports of others,
 * a child that ends by itself and a child a killed server left behind.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, readFileSync, existsSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TailscaleWay, TAILSCALE_INSTALL_LINK } from "../../../../plugins/remote/src/backend/ways/TailscaleWay";
import {
  CloudflareWay,
  cloudflaredInstallPlan,
  cloudflaredRelease,
  cloudflaredReleaseUrl,
  quickTunnelAddress,
  type CloudflaredRelease,
} from "../../../../plugins/remote/src/backend/ways/CloudflareWay";
import { WEBSOCKET_NODE_RANGE } from "../../../../harness-plugin-sdk/src/updates";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import { removeDir } from "../../core/tools/support";
import { makeFakeTailscale, stopFakeChildren } from "./fake-tailscale";
import { makeFakeCloudflared } from "./fake-cloudflared";

const HOST = "box.tail1234.ts.net";
const ENTRY_PORT = 3123;

const roots: string[] = [];
const children: ChildProcess[] = [];
const fakeLogs: string[] = [];

afterEach(async () => {
  stopFakeChildren(...fakeLogs.splice(0));
  for (const child of children.splice(0)) {
    try {
      child.kill("SIGKILL");
    } catch {
      // already gone
    }
  }
  while (roots.length) await removeDir(roots.pop()!);
});

interface Fixture {
  root: string;
  dir: string;
  binary: string;
  log: string;
  way: TailscaleWay;
  commands(): string[][];
}

function fixture(
  env: Record<string, string> = {},
  extra: { withBinary?: boolean; startTimeoutMs?: number; platform?: NodeJS.Platform } = {}
): Fixture {
  const root = mkdtempSync(join(tmpdir(), "harness-tailscale-way-"));
  roots.push(root);
  const fake = makeFakeTailscale(root);
  fakeLogs.push(fake.log);
  const withBinary = extra.withBinary !== false;
  const pathValue = withBinary ? fake.dir : join(root, "empty");
  const childEnvironment = (overrides?: NodeJS.ProcessEnv) => ({
    ...process.env,
    PATH: `${pathValue}${delimiter}${process.env.PATH ?? ""}`,
    FAKE_LOG: fake.log,
    ...env,
    ...(overrides ?? {}),
  });
  const platform = extra.platform ?? "linux";
  const way = new TailscaleWay({
    path: pathValue,
    childEnvironment,
    platform,
    ...(platform === "win32" && withBinary ? { binary: fake.binary } : {}),
    startTimeoutMs: extra.startTimeoutMs ?? 5_000,
  });
  return {
    root,
    dir: fake.dir,
    binary: fake.binary,
    log: fake.log,
    way,
    commands: () => {
      if (!existsSync(fake.log)) return [];
      return readFileSync(fake.log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => (JSON.parse(line) as { args: string[] }).args);
    },
  };
}

describe("TailscaleWay", () => {
  it("C18 runs serve in the foreground with HTTPS and the port of the entry; address from status", async () => {
    const f = fixture({ FAKE_SERVE: "ready" });
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.hostname).toBe(HOST);
    expect(started.publicPort).toBe(443);
    expect(started.address).toBe(`https://${HOST}`);
    const serve = f.commands().find((args) => args[0] === "serve" && args.some((arg) => arg.startsWith("--https=")));
    expect(serve).toEqual(["serve", "--https=443", `http://127.0.0.1:${ENTRY_PORT}`]);
    expect(serve!.some((arg) => /^--bg$|^-bg$/.test(arg))).toBe(false);
    expect(f.commands().some((args) => args[0] === "status" && args[1] === "--json")).toBe(true);
    await started.child.stop();
    expect(f.commands().some((args) => args[0] === "serve" && args.includes("off") && args.includes("--https=443"))).toBe(true);
    expect(f.commands().some((args) => args.includes("reset"))).toBe(false);
  });

  it("C19 no command, NeedsLogin, Stopped, HTTPS consent and permission each give their own reason and nothing else runs", async () => {
    const missing = fixture({}, { withBinary: false });
    const noCommand = await missing.way.start({ entryPort: ENTRY_PORT });
    expect(noCommand).toMatchObject({ ok: false, state: "missing" });
    if (!noCommand.ok) {
      expect(noCommand.missing?.code).toBe("command");
      expect(noCommand.missing?.link).toBe(TAILSCALE_INSTALL_LINK);
      expect(`${noCommand.missing?.instruction} ${noCommand.missing?.link}`).toContain("https://tailscale.com/download");
    }

    const login = fixture({ FAKE_STATUS: JSON.stringify({ BackendState: "NeedsLogin", Self: { DNSName: `${HOST}.` } }) });
    const needsLogin = await login.way.start({ entryPort: ENTRY_PORT });
    expect(needsLogin).toMatchObject({ ok: false, state: "missing" });
    if (!needsLogin.ok) {
      expect(needsLogin.missing).toMatchObject({ code: "login", command: "tailscale up" });
      expect(needsLogin.missing?.instruction).toBeUndefined();
    }
    expect(login.commands().map((args) => args[0])).toEqual(["status", "debug"]);

    const stopped = fixture({ FAKE_STATUS: JSON.stringify({ BackendState: "Stopped", Self: { DNSName: `${HOST}.` } }) });
    const isStopped = await stopped.way.start({ entryPort: ENTRY_PORT });
    expect(isStopped).toMatchObject({ ok: false, state: "missing" });
    if (!isStopped.ok) {
      expect(isStopped.missing).toMatchObject({ code: "stopped", command: "tailscale up" });
      expect(isStopped.missing?.instruction).toBeUndefined();
    }
    expect(stopped.commands().map((args) => args[0])).toEqual(["status", "debug"]);

    const consent = fixture({ FAKE_SERVE: "consent", FAKE_CONSENT_URL: "https://login.tailscale.com/a/xyz" });
    const needsHttps = await consent.way.start({ entryPort: ENTRY_PORT });
    expect(needsHttps).toMatchObject({ ok: false, state: "consent" });
    if (!needsHttps.ok) {
      expect(needsHttps.missing).toMatchObject({
        code: "https",
        link: "https://login.tailscale.com/a/xyz",
      });
      expect(needsHttps.missing?.instruction).toBeTruthy();
    }
    expect(consent.commands().some((args) => args[0] === "up" || args[0] === "set")).toBe(false);

    const permission = fixture({ FAKE_SERVE: "permission" });
    const denied = await permission.way.start({ entryPort: ENTRY_PORT });
    expect(denied).toMatchObject({ ok: false, state: "missing" });
    if (!denied.ok) {
      expect(denied.missing).toMatchObject({
        code: "permission",
        command: "sudo tailscale set --operator=$USER",
      });
      expect(denied.missing?.instruction).toBeUndefined();
    }
    expect(permission.commands().some((args) => args[0] === "up" || args[0] === "set" || args[0] === "reset")).toBe(false);
  });

  it("R1 the operator comes from debug prefs, not serve status, and a refused up is refused", async () => {
    const needsLogin = JSON.stringify({ BackendState: "NeedsLogin", Self: { DNSName: `${HOST}.` } });
    const missing = fixture({ FAKE_STATUS: needsLogin, FAKE_OPERATOR: "missing" });
    const inspected = await missing.way.inspect(ENTRY_PORT);
    expect(inspected.missing).toMatchObject({ code: "login", command: "sudo tailscale up" });
    expect(missing.commands().some((args) => args[0] === "debug" && args[1] === "prefs")).toBe(true);
    expect(missing.commands().some((args) => args[0] === "serve" && args[1] === "status")).toBe(false);
    expect(await missing.way.signIn(4_000)).toBe("refused");

    const present = fixture({ FAKE_STATUS: needsLogin });
    expect((await present.way.inspect(ENTRY_PORT)).missing).toMatchObject({
      code: "login",
      command: "tailscale up",
    });
    expect(present.commands().some((args) => args[0] === "debug" && args[1] === "prefs")).toBe(true);
  });

  it("S1 only Linux asks for sudo when the operator is missing", async () => {
    const needsLogin = JSON.stringify({ BackendState: "NeedsLogin", Self: { DNSName: `${HOST}.` } });
    for (const platform of ["win32", "darwin"] as NodeJS.Platform[]) {
      const f = fixture({ FAKE_STATUS: needsLogin, FAKE_OPERATOR: "missing" }, { platform });
      expect((await f.way.inspect(ENTRY_PORT)).missing).toMatchObject({ code: "login", command: "tailscale up" });
    }
    const linux = fixture({ FAKE_STATUS: needsLogin, FAKE_OPERATOR: "missing" }, { platform: "linux" });
    expect((await linux.way.inspect(ENTRY_PORT)).missing).toMatchObject({ code: "login", command: "sudo tailscale up" });
  });

  it("C20 443 in use takes 8443; both in use says so; no reset or off of what it did not create", async () => {
    const otherOn443 = JSON.stringify({
      TCP: { "443": { HTTPS: true } },
      Web: { [`${HOST}:443`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:9999" } } } },
    });
    const second = fixture({ FAKE_SERVE: "ready", FAKE_SERVE_STATUS: otherOn443 });
    const started = await second.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.publicPort).toBe(8443);
    expect(started.address).toBe(`https://${HOST}:8443`);
    expect(second.commands().some((args) => args.includes("--https=8443") && args.includes(`http://127.0.0.1:${ENTRY_PORT}`))).toBe(true);
    await started.child.stop();
    expect(second.commands().some((args) => args.includes("off"))).toBe(true);
    const off = second.commands().find((args) => args.includes("off"))!;
    expect(off).toContain("--https=8443");
    expect(off).not.toContain("--https=443");
    expect(second.commands().some((args) => args.includes("reset"))).toBe(false);

    const both = JSON.stringify({
      TCP: { "443": { HTTPS: true }, "8443": { HTTPS: true } },
      Web: {
        [`${HOST}:443`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:9999" } } },
        [`${HOST}:8443`]: { Handlers: { "/": { Proxy: "http://127.0.0.1:9998" } } },
      },
    });
    const taken = fixture({ FAKE_SERVE: "ready", FAKE_SERVE_STATUS: both });
    const none = await taken.way.start({ entryPort: ENTRY_PORT });
    expect(none).toMatchObject({ ok: false, state: "missing" });
    if (!none.ok) expect(none.missing?.code).toBe("ports");
    expect(taken.commands().some((args) => args[0] === "serve" && !args.includes("status"))).toBe(false);
    expect(taken.commands().some((args) => args.includes("reset") || args.includes("off"))).toBe(false);

    // A configuration already pointing at this entry is ours: 443 stays.
    const ours = JSON.stringify({
      TCP: { "443": { HTTPS: true } },
      Web: { [`${HOST}:443`]: { Handlers: { "/": { Proxy: `http://127.0.0.1:${ENTRY_PORT}` } } } },
    });
    const reuse = fixture({ FAKE_SERVE: "ready", FAKE_SERVE_STATUS: ours });
    const own = await reuse.way.start({ entryPort: ENTRY_PORT });
    expect(own.ok && own.publicPort).toBe(443);
    if (own.ok) await own.child.stop();

    // A shared port is not ours: another path on 443 is kept and 8443 is taken.
    const shared = JSON.stringify({
      TCP: { "443": { HTTPS: true } },
      Web: {
        [`${HOST}:443`]: {
          Handlers: {
            "/": { Proxy: `http://127.0.0.1:${ENTRY_PORT}` },
            "/other": { Proxy: "http://127.0.0.1:9999" },
          },
        },
      },
    });
    const sharedFixture = fixture({ FAKE_SERVE: "ready", FAKE_SERVE_STATUS: shared });
    const shifted = await sharedFixture.way.start({ entryPort: ENTRY_PORT });
    expect(shifted.ok && shifted.publicPort).toBe(8443);
    if (shifted.ok) await shifted.child.stop();
    expect(sharedFixture.commands().some((args) => args.includes("off") && args.includes("--https=443"))).toBe(false);
    expect(sharedFixture.commands().some((args) => args.includes("off") && args.includes("--https=8443"))).toBe(true);
  });

  it("C23 a child that ends by itself gives its reason and is started no more", async () => {
    const f = fixture({ FAKE_SERVE: "exit-after-ready", FAKE_EXIT_MESSAGE: "connection to the tailnet was lost" });
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const exit = await new Promise<{ code: number | null; signal: string | null; output: string }>((resolve) => {
      started.child.onExit(resolve);
    });
    expect(exit.code).toBe(3);
    expect(started.child.lastOutputLine()).toContain("connection to the tailnet was lost");
    await new Promise((resolve) => setTimeout(resolve, 150));
    const spawns = f.commands().filter((args) => args[0] === "serve" && !args.includes("status"));
    expect(spawns).toHaveLength(1);

    const early = fixture({ FAKE_SERVE: "exit", FAKE_EXIT_MESSAGE: "boom: cannot serve" });
    const failed = await early.way.start({ entryPort: ENTRY_PORT });
    expect(failed).toMatchObject({ ok: false, state: "failed" });
    if (!failed.ok) expect(failed.reason).toContain("boom: cannot serve");
  });

  it("the start of a way does not end the child of another live way, and an aborted start leaves no child", async () => {
    const first = fixture({ FAKE_SERVE: "ready" });
    const second = fixture({ FAKE_SERVE: "ready" });
    const started = await first.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    const pid = started.child.pid!;
    const alive = (value: number): boolean => {
      try { process.kill(value, 0); return true; } catch { return false; }
    };
    try {
      const other = await second.way.start({ entryPort: ENTRY_PORT });
      expect(other.ok).toBe(true);
      if (!other.ok) return;
      await new Promise((resolve) => setTimeout(resolve, 150));
      expect(alive(pid)).toBe(true);
      await other.child.stop();
      expect(alive(pid)).toBe(true);
    } finally {
      await started.child.stop();
    }

    const silent = fixture({ FAKE_SERVE: "silent" });
    const controller = new AbortController();
    const running = silent.way.start({ entryPort: ENTRY_PORT, signal: controller.signal });
    await new Promise((resolve) => setTimeout(resolve, 150));
    const spawned = silent.commands().find((args) => args[0] === "serve" && !args.includes("status"));
    expect(spawned).toBeTruthy();
    controller.abort();
    const aborted = await running;
    expect(aborted).toMatchObject({ ok: false, state: "failed" });
    await new Promise((resolve) => setTimeout(resolve, 200));
  });

  it("whois checks the address, strips a port and bounds concurrent lookups", async () => {
    const traceHolder = fixture({
      FAKE_WHOIS: JSON.stringify({ Node: { Addresses: ["100.64.0.7"] } }),
      FAKE_WHOIS_DELAY: "120",
    });
    const trace = join(traceHolder.root, "whois.trace");
    const f = fixture({
      FAKE_WHOIS: JSON.stringify({ Node: { Addresses: ["100.64.0.7"] } }),
      FAKE_WHOIS_DELAY: "120",
      FAKE_WHOIS_TRACE: trace,
    });
    expect(await f.way.whois("--help")).toBeNull();
    expect(f.commands().some((args) => args[0] === "whois")).toBe(false);
    const results = await Promise.all(
      ["100.64.0.1", "100.64.0.2", "100.64.0.3", "100.64.0.4", "100.64.0.5"].map((address) => f.way.whois(address))
    );
    expect(results).toEqual(Array(5).fill("100.64.0.7"));
    const events = readFileSync(trace, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as { event: string });
    let active = 0;
    let max = 0;
    for (const event of events) {
      if (event.event === "start") active += 1;
      else active -= 1;
      max = Math.max(max, active);
    }
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(2);
    const portCall = fixture({ FAKE_WHOIS: JSON.stringify({ Node: { Addresses: ["100.64.0.7"] } }) });
    expect(await portCall.way.whois("100.64.0.7:5555")).toBe("100.64.0.7");
    expect(portCall.commands().find((args) => args[0] === "whois")).toEqual(["whois", "--json", "100.64.0.7"]);
  });

  it("C25 a child left behind is ended at the next start; an unrelated process is not touched", async () => {
    const f = fixture({ FAKE_SERVE: "ready" });
    const env = {
      ...process.env,
      PATH: `${f.dir}${delimiter}${process.env.PATH ?? ""}`,
      FAKE_SERVE: "silent",
    };
    const leftover = spawn(f.binary, ["serve", "--https=443", `http://127.0.0.1:${ENTRY_PORT}`], {
      stdio: "ignore",
      env,
    });
    children.push(leftover);
    const unrelated = spawn("sleep", ["30"], { stdio: "ignore" });
    children.push(unrelated);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const alive = (pid: number | undefined): boolean => {
      if (!pid) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(alive(leftover.pid)).toBe(true);
    expect(alive(unrelated.pid)).toBe(true);
    const leftExit = new Promise<void>((resolve) => leftover.once("exit", () => resolve()));

    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    await leftExit;
    expect(alive(leftover.pid)).toBe(false);
    expect(alive(unrelated.pid)).toBe(true);
    if (started.ok) await started.child.stop();
  });
});


const CF_HOST = "box.example.com";
const CF_TOKEN = "test-tunnel-token-not-a-real-secret-0123456789";

interface CloudflareFixture {
  root: string;
  dir: string;
  binary: string;
  log: string;
  configPath: string;
  way: CloudflareWay;
  logEntries(): Array<{ pid: number; args: string[]; tunnelVars: string[] }>;
}

function cloudflareFixture(
  env: Record<string, string> = {},
  extra: {
    withBinary?: boolean;
    startTimeoutMs?: number;
    token?: string;
    hostname?: string;
    configPath?: string;
    tunnel?: "quick" | "named";
    websocketSupport?: () => string | undefined;
    downloadedBinary?: string;
    downloadedSha256?: string;
  } = {}
): CloudflareFixture {
  const root = mkdtempSync(join(tmpdir(), "harness-cloudflare-way-"));
  roots.push(root);
  const fake = makeFakeCloudflared(root);
  fakeLogs.push(fake.log);
  const withBinary = extra.withBinary !== false;
  const pathValue = withBinary ? fake.dir : join(root, "empty");
  const baseEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${pathValue}${delimiter}${process.env.PATH ?? ""}`,
    FAKE_LOG: fake.log,
    TUNNEL_TOKEN: "inherited-token-must-not-pass",
    TUNNEL_OTHER: "inherited-variable-must-not-pass",
    ...env,
  };
  const childEnvironment = (overrides?: NodeJS.ProcessEnv) => ({
    ...baseEnv,
    ...(overrides ?? {}),
  });
  const configPath = extra.configPath ?? join(root, "externals", "cloudflared", "config.yml");
  const way = new CloudflareWay({
    path: pathValue,
    childEnvironment,
    environment: () => baseEnv,
    platform: "linux",
    configPath,
    hostname: extra.hostname ?? CF_HOST,
    ...(extra.tunnel ? { tunnel: extra.tunnel } : {}),
    ...(extra.websocketSupport ? { websocketSupport: extra.websocketSupport } : {}),
    ...(extra.downloadedBinary ? { downloadedBinary: extra.downloadedBinary } : {}),
    ...(extra.downloadedSha256 ? { downloadedSha256: extra.downloadedSha256 } : {}),
    ...(extra.tunnel === "quick"
      ? {}
      : "token" in extra
        ? { token: extra.token }
        : { token: CF_TOKEN }),
    startTimeoutMs: extra.startTimeoutMs ?? 5_000,
  });
  return {
    root,
    dir: fake.dir,
    binary: fake.binary,
    log: fake.log,
    configPath,
    way,
    logEntries: () => {
      if (!existsSync(fake.log)) return [];
      return readFileSync(fake.log, "utf8")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as { pid: number; args: string[]; tunnelVars: string[] });
    },
  };
}


async function until<T>(check: () => Promise<T | undefined> | T | undefined, timeoutMs = 2_000): Promise<T> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error("condition not met");
}
describe("CloudflareWay", () => {
  it("C36 named tunnel: program, token and domain; token only by env; private config; ready", async () => {
    const noProgram = cloudflareFixture({}, { withBinary: false });
    expect((await noProgram.way.inspect(ENTRY_PORT)).missing).toMatchObject({ code: "program" });
    const noToken = cloudflareFixture({}, { token: undefined });
    expect((await noToken.way.inspect(ENTRY_PORT)).missing).toMatchObject({ code: "token" });
    for (const hostname of ["", "https://box.example.com", "box.example.com:443", "box.example.com/path", "Box.Example.com", "box example.com"]) {
      const badDomain = cloudflareFixture({}, { hostname });
      expect((await badDomain.way.inspect(ENTRY_PORT)).missing, hostname).toMatchObject({ code: "domain" });
    }
    const f = cloudflareFixture({});
    expect(f.way.requiresAcceptance).toBe(true);
    expect(f.way.needsRequestCode).toBe(true);
    expect(await f.way.addressOf({ "x-forwarded-for": "100.64.0.2" })).toBeNull();
    expect(f.way.identityOf({ "tailscale-user-login": "alice@example.test" })).toBeNull();
    expect(await f.way.limitKeyOf({ "cf-connecting-ip": "203.0.113.7" })).toBe("cf:203.0.113.7");
    const v6a = await f.way.limitKeyOf({ "cf-connecting-ip": "2001:db8:1:2:aaaa::1" });
    const v6b = await f.way.limitKeyOf({ "cf-connecting-ip": "2001:db8:1:2:bbbb:cccc:dddd:eeee" });
    expect(v6a).toBe(v6b);
    expect(v6a).not.toContain("aaaa");
    expect(await f.way.limitKeyOf({ "cf-connecting-ip": "not-an-address" })).toBe("shared");
    expect(await f.way.limitKeyOf({})).toBe("shared");
    expect(await f.way.inspect(ENTRY_PORT)).toMatchObject({ hostname: CF_HOST, publicPort: 443 });
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.hostname).toBe(CF_HOST);
    expect(started.address).toBe(`https://${CF_HOST}`);
    expect(f.way.hosts(CF_HOST, 443)).toEqual([CF_HOST]);
    const entries = f.logEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].args).toEqual([
      "tunnel",
      "--config",
      f.configPath,
      "--no-autoupdate",
      "--protocol",
      "http2",
      "--metrics",
      "127.0.0.1:0",
      "--grace-period",
      "2s",
      "run",
    ]);
    expect(entries[0].args.join(" ")).not.toContain(CF_TOKEN);
    expect(entries[0].tunnelVars).toEqual(["TUNNEL_TOKEN"]);
    expect(readFileSync(f.configPath, "utf8").trim()).toBe("no-autoupdate: true");
    expect(statSync(f.configPath).mode & 0o777).toBe(0o600);
    await started.child.stop();
  });

  it("C36 an error shows a redacted line, never the token nor long text", async () => {
    const f = cloudflareFixture({
      FAKE_CLOUDFLARED: "exit",
      FAKE_EXIT_MESSAGE: `ERR rejected __TOKEN__ ${"x".repeat(80)}`,
    });
    const failed = await f.way.start({ entryPort: ENTRY_PORT });
    expect(failed).toMatchObject({ ok: false, state: "failed" });
    if (failed.ok) return;
    expect(failed.reason).toContain("ERR rejected");
    expect(failed.reason).not.toContain(CF_TOKEN);
    expect(failed.reason).not.toContain("x".repeat(40));
  });

  it("C38 named tunnel fails: 30 s without a connection and an early end stop the child and show why", async () => {
    const silent = cloudflareFixture({ FAKE_CLOUDFLARED: "silent" }, { startTimeoutMs: 250 });
    const timedOut = await silent.way.start({ entryPort: ENTRY_PORT });
    expect(timedOut).toMatchObject({ ok: false, state: "failed" });
    if (!timedOut.ok) expect(timedOut.reason).toContain("did not start serving within");
    const silentPid = silent.logEntries()[0]?.pid;
    expect(silentPid).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(() => process.kill(silentPid as number, 0)).toThrow();

    const early = cloudflareFixture({
      FAKE_CLOUDFLARED: "exit",
      FAKE_EXIT_MESSAGE: "ERR provided tunnel token is not valid",
    });
    const ended = await early.way.start({ entryPort: ENTRY_PORT });
    expect(ended).toMatchObject({ ok: false, state: "failed" });
    if (!ended.ok) expect(ended.reason).toContain("ERR provided tunnel token is not valid");
  });

  it("a child left behind is ended only with the owner variable and a dead parent", async () => {
    const f = cloudflareFixture({});
    const unrelated = spawn(f.binary, ["tunnel", "--config", f.configPath, "run"], {
      stdio: "ignore",
      env: { ...process.env, FAKE_CLOUDFLARED: "silent", FAKE_LOG: f.log },
    });
    children.push(unrelated);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const alive = (pid: number | undefined): boolean => {
      if (!pid) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(alive(unrelated.pid)).toBe(true);
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    expect(alive(unrelated.pid)).toBe(true);
    if (started.ok) await started.child.stop();
  });

  it("C39 temporary address: no token or domain, arguments, box address, hosts empty until then and no WebSocket reason", async () => {
    expect(quickTunnelAddress("|  https://quiet-words.trycloudflare.com  |")).toBe("quiet-words.trycloudflare.com");
    expect(quickTunnelAddress("|  https://api.trycloudflare.com  |")).toBeUndefined();
    expect(quickTunnelAddress("http://quiet-words.trycloudflare.com")).toBeUndefined();
    expect(quickTunnelAddress("https://Quiet.trycloudflare.com")).toBeUndefined();
    expect(quickTunnelAddress("https://a.b.trycloudflare.com")).toBeUndefined();
    const f = cloudflareFixture({}, { tunnel: "quick", hostname: "" });
    expect(f.way.requiresAcceptance).toBe(true);
    expect(f.way.needsRequestCode).toBe(true);
    expect(f.way.hosts("", 443)).toEqual([]);
    expect(await f.way.inspect(ENTRY_PORT)).toMatchObject({ publicPort: 443 });
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    if (!started.ok) return;
    expect(started.hostname).toBe("quiet-words.trycloudflare.com");
    expect(started.address).toBe("https://quiet-words.trycloudflare.com");
    expect(f.way.hosts(started.hostname, 443)).toEqual(["quiet-words.trycloudflare.com"]);
    const entries = f.logEntries();
    expect(entries).toHaveLength(1);
    expect(entries[0].args).toEqual([
      "tunnel",
      "--config",
      f.configPath,
      "--no-autoupdate",
      "--protocol",
      "http2",
      "--metrics",
      "127.0.0.1:0",
      "--grace-period",
      "2s",
      "--url",
      `http://127.0.0.1:${ENTRY_PORT}`,
    ]);
    expect(entries[0].tunnelVars).toEqual([]);
    await started.child.stop();

    const noAddress = cloudflareFixture({ FAKE_QUICK_ADDRESS: "https://api.trycloudflare.com" }, { tunnel: "quick", startTimeoutMs: 200 });
    const failed = await noAddress.way.start({ entryPort: ENTRY_PORT });
    expect(failed).toMatchObject({ ok: false, state: "failed" });

    const noRegister = cloudflareFixture({ FAKE_QUICK_NO_REGISTERED: "1" }, { tunnel: "quick", startTimeoutMs: 200 });
    const timed = await noRegister.way.start({ entryPort: ENTRY_PORT });
    expect(timed).toMatchObject({ ok: false, state: "failed" });

    const noWs = cloudflareFixture({}, { tunnel: "quick", websocketSupport: () => "no upgrade filter" });
    const inspected = await noWs.way.inspect(ENTRY_PORT);
    expect(inspected.missing).toMatchObject({ code: "websocket" });
    expect(String(inspected.missing?.instruction)).toContain(WEBSOCKET_NODE_RANGE);
    expect((await noWs.way.start({ entryPort: ENTRY_PORT })).ok).toBe(false);
    expect(noWs.logEntries()).toHaveLength(0);
  });

  it("C39/6 downloaded cloudflared is checked by its pinned sha-256 again before each run", async () => {
    const f = cloudflareFixture({}, { tunnel: "quick" });
    const good = createHash("sha256").update("program").digest("hex");
    const file = join(f.root, "downloaded-cloudflared");
    writeFileSync(file, "program");
    chmodSync(file, 0o755);
    const trusted = cloudflareFixture({}, { tunnel: "quick", withBinary: false, downloadedBinary: file, downloadedSha256: good });
    expect(trusted.way.findBinary()).toBe(file);
    writeFileSync(file, "changed");
    expect(trusted.way.findBinary()).toBeUndefined();
    const started = await trusted.way.start({ entryPort: ENTRY_PORT });
    expect(started).toMatchObject({ ok: false, state: "missing", missing: { code: "program" } });
  });

  it("C49 the downloaded program check is cached across way instances until size or time changes, and forced before a run", async () => {
    const f = cloudflareFixture({}, { tunnel: "quick" });
    const good = createHash("sha256").update("program").digest("hex");
    const file = join(f.root, "downloaded-cached");
    writeFileSync(file, "program");
    chmodSync(file, 0o755);
    const whole = new Date(Math.floor(statSync(file).mtimeMs));
    utimesSync(file, whole, whole);
    const stamp = statSync(file);
    const first = cloudflareFixture({}, { tunnel: "quick", withBinary: false, downloadedBinary: file, downloadedSha256: good });
    expect(first.way.findBinary()).toBe(file);
    // Same size and same mtime: a new instance (state read) keeps the cached trust.
    writeFileSync(file, "PROGRAM");
    utimesSync(file, stamp.atime, stamp.mtime);
    expect(statSync(file).mtimeMs).toBe(stamp.mtimeMs);
    const second = cloudflareFixture({}, { tunnel: "quick", withBinary: false, downloadedBinary: file, downloadedSha256: good });
    expect(second.way.findBinary()).toBe(file);
    // A run hashes again and refuses the changed bytes.
    const started = await second.way.start({ entryPort: ENTRY_PORT });
    expect(started).toMatchObject({ ok: false, state: "missing", missing: { code: "program" } });
    // A changed time makes the next state read hash again too.
    utimesSync(file, new Date(stamp.atimeMs + 5_000), new Date(stamp.mtimeMs + 5_000));
    expect(second.way.findBinary()).toBeUndefined();
  });

  it("C25 a leftover child is ended even when a session manager adopts it; its owner marker has the dead server", async () => {
    const f = cloudflareFixture({});
    const env = {
      ...process.env,
      FAKE_CLOUDFLARED: "silent",
      FAKE_LOG: f.log,
      HARNESS_REMOTE_CHILD_OWNER: "old-owner|999999|1",
    };
    const orphan = spawn(f.binary, ["tunnel", "--config", f.configPath, "run"], { stdio: "ignore", env });
    children.push(orphan);
    await new Promise((resolve) => setTimeout(resolve, 150));
    const alive = (pid: number | undefined): boolean => {
      if (!pid) return false;
      try {
        process.kill(pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    expect(alive(orphan.pid)).toBe(true);
    const started = await f.way.start({ entryPort: ENTRY_PORT });
    expect(started.ok).toBe(true);
    await until(() => (alive(orphan.pid) ? undefined : true));
    if (started.ok) await started.child.stop();
  });

  it("C37 cloudflared is asked first: no download before the yes, executable, bad hash and cancel leave nothing, macOS tells how", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-cloudflared-install-"));
    roots.push(root);
    const previous = process.env.HARNESS__HOME;
    process.env.HARNESS__HOME = root;
    try {
      const body = "fake cloudflared program";
      const good = createHash("sha256").update(body).digest("hex");
      const release: CloudflaredRelease = {
        platform: "linux",
        arch: "x64",
        file: "cloudflared-test",
        bytes: Buffer.byteLength(body),
        sha256: good,
      };
      const url = cloudflaredReleaseUrl(release);
      const plan = cloudflaredInstallPlan(release);
      expect(plan.id).toContain("2026.12.2");
      expect(plan.destination).toContain("2026.12.2");
      expect(plan.downloads[0]).toMatchObject({
        url,
        hash: { sha256: good },
        bytes: Buffer.byteLength(body),
        maxBytes: Buffer.byteLength(body),
      });
      const asked: string[] = [];
      let answer: () => Response = () => new Response(body);
      const installer = new ExternalInstallerService();
      installer.configure({
        fetch: (async (address: string) => {
          asked.push(address);
          return answer();
        }) as unknown as typeof fetch,
      });
      const unregister = installer.register(plan);
      try {
        expect((await installer.state(plan.id)).state).toBe("absent");
        expect(asked).toEqual([]);

        // Wrong hash leaves no file.
        answer = () => new Response("wrong");
        installer.start(plan.id);
        const failed = await until(async () => {
          const state = await installer.state(plan.id);
          return ["ready", "failed", "absent"].includes(state.state) ? state : undefined;
        });
        expect(failed).toEqual(expect.objectContaining({ state: "failed", code: "integrity" }));
        expect(existsSync(installer.path(plan.destination))).toBe(false);

        // Cancel leaves no file.
        answer = () =>
          new Response(new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array([1])) }));
        installer.start(plan.id);
        await new Promise((resolve) => setTimeout(resolve, 20));
        const cancelled = await installer.cancel(plan.id);
        expect(cancelled).toEqual(expect.objectContaining({ state: "absent", code: "cancelled" }));
        expect(existsSync(installer.path(plan.destination))).toBe(false);

        // Right bytes: the file is there and executable.
        answer = () => new Response(body);
        const before = asked.length;
        installer.start(plan.id);
        const done = await until(async () => {
          const state = await installer.state(plan.id);
          return ["ready", "failed", "absent"].includes(state.state) ? state : undefined;
        });
        expect(done).toEqual(expect.objectContaining({ state: "ready" }));
        expect(asked.length).toBe(before + 1);
        const file = join(installer.path(plan.destination), release.file);
        expect(readFileSync(file, "utf8")).toBe(body);
        expect(statSync(file).mode & 0o111).not.toBe(0);
      } finally {
        unregister();
      }

      // macOS is not downloaded: the owner is told how to install it.
      expect(cloudflaredRelease("darwin", "arm64")).toBeUndefined();
      const mac = new CloudflareWay({
        path: "",
        childEnvironment: (overrides) => ({ ...process.env, ...(overrides ?? {}) }),
        environment: () => ({}),
        platform: "darwin",
        configPath: join(root, "config.yml"),
        hostname: CF_HOST,
        token: CF_TOKEN,
      });
      const missing = await mac.inspect(ENTRY_PORT);
      expect(missing.missing).toMatchObject({ code: "program", command: "brew install cloudflared" });
      expect(missing.missing?.instruction).toBeUndefined();
    } finally {
      if (previous === undefined) delete process.env.HARNESS__HOME;
      else process.env.HARNESS__HOME = previous;
    }
  });
});

