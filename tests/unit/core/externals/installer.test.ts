import "reflect-metadata";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { harnessExternalsPath } from "../../../../src/backend/core/config";
import {
  ExternalInstallerService,
  type InstallDownload,
  type InstallPlan,
} from "../../../../src/backend/core/externals";
import { describe, it, expect, beforeEach, beforeAll, afterAll, vi } from "vitest";

const home = mkdtempSync(join(tmpdir(), "harness-installer-"));
const sha256 = (bytes: string | Buffer): string => createHash("sha256").update(bytes).digest("hex");

/** Fake of `fetch`: answers by address and records what was asked. */
function host(routes: Record<string, () => Response>) {
  const asked: string[] = [];
  const request = (async (url: string, init?: RequestInit) => {
    asked.push(url);
    init?.signal?.throwIfAborted();
    const route = routes[url];
    return route ? route() : new Response("no", { status: 404 });
  }) as unknown as typeof fetch;
  return { asked, request };
}

const file = (url: string, body: string, extra: Partial<InstallDownload> = {}): InstallDownload => ({
  url,
  hash: { sha256: sha256(body) },
  maxBytes: 1000,
  ...extra,
});

/** A body that never ends until the request is aborted. */
const endless = (): Response =>
  new Response(new ReadableStream({ start: (stream) => stream.enqueue(new Uint8Array([1])) }));

/** Fake of the privileged launcher. */
function launcher() {
  const calls: Array<{ command: string; args: readonly string[]; options: object; child: any }> = [];
  const spawn = (command: string, args: readonly string[], options: object): any => {
    const child = Object.assign(new EventEmitter(), { kill: () => true });
    calls.push({ command, args, options, child });
    return child;
  };
  return { calls, spawn };
}

const installer = new ExternalInstallerService();

async function settled(id: string) {
  for (let tick = 0; tick < 500; tick += 1) {
    const state = await installer.state(id);
    if (["ready", "failed", "absent"].includes(state.state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("the install did not end");
}

const flush = async (): Promise<void> => {
  for (let tick = 0; tick < 20; tick += 1) await Promise.resolve();
};

describe("external installer", () => {
  const A = "https://a.test/a.txt";
  const B = "https://a.test/b.txt";
  const plan = (downloads: InstallDownload[], id = "two"): InstallPlan => ({ id, destination: id, downloads });

  beforeAll(() => {
    process.env["HARNESS__HOME"] = home;
  });
  afterAll(() => {
    rmSync(home, { recursive: true, force: true });
  });
  beforeEach(() => {
    rmSync(join(home, "externals"), { recursive: true, force: true });
    installer.configure();
  });

  it("C1 answers the externals folder of the harness home", () => {
    expect(harnessExternalsPath()).toBe(join(home, "externals"));
    expect(harnessExternalsPath("models", "whisper")).toBe(join(home, "externals", "models", "whisper"));
    delete process.env["HARNESS__HOME"];
    try {
      expect(harnessExternalsPath()).toBe(join(homedir(), ".decaf-harness", "externals"));
    } finally {
      process.env["HARNESS__HOME"] = home;
    }
  });

  it("C2 installs a plan whole", async () => {
    const source = join(home, "source");
    mkdirSync(join(source, "root", "bin"), { recursive: true });
    writeFileSync(join(source, "root", "bin", "tool"), "tool", { mode: 0o755 });
    writeFileSync(join(source, "root", "extra"), "extra");
    execFileSync("tar", ["-czf", join(source, "a.tgz"), "-C", source, "root"]);
    const packed = readFileSync(join(source, "a.tgz"));
    const { request } = host({
      [A]: () => new Response("aaa"),
      "https://a.test/a.tgz": () => new Response(packed),
    });
    installer.configure({ fetch: request });
    const seen: string[] = [];
    installer.register({
      id: "two",
      destination: "two",
      downloads: [
        file(A, "aaa", { bytes: 3 }),
        {
          url: "https://a.test/a.tgz",
          hash: { sha256: sha256(packed) },
          maxBytes: 100_000,
          archive: "tgz",
          strip: 1,
          into: "sub",
          keep: ["bin/tool"],
        },
      ],
      verify: async () => void seen.push((await installer.state("two")).state),
    });
    expect(installer.start("two")).toEqual({ id: "two", state: "downloading", progress: 0 });
    expect(await settled("two")).toEqual({ id: "two", state: "ready" });
    expect(seen).toEqual(["verifying"]);
    expect(readdirSync(harnessExternalsPath("two")).sort()).toEqual(["INSTALLED.json", "a.txt", "sub"]);
    expect(readdirSync(harnessExternalsPath("two", "sub"))).toEqual(["bin"]);
    expect(readdirSync(harnessExternalsPath())).toEqual(["two"]);
  });

  it("C3 a wrong file leaves nothing and keeps the older install", async () => {
    let body = "old";
    const { request } = host({ [A]: () => new Response(body) });
    installer.configure({ fetch: request });
    installer.register(plan([file(A, "old", { bytes: 3 })]));
    installer.start("two");
    await settled("two");
    for (const [next, code] of [["bad", "integrity"], ["olde", "too-large"], ["ol", "integrity"]]) {
      body = next as string;
      installer.start("two");
      expect(await settled("two")).toEqual({ id: "two", state: "failed", code });
      expect(readFileSync(harnessExternalsPath("two", "a.txt"), "utf8")).toBe("old");
      expect(readdirSync(harnessExternalsPath())).toEqual(["two"]);
    }
  });

  it("C4 a cancel leaves nothing", async () => {
    let answer = endless;
    const { request } = host({ [A]: () => answer() });
    installer.configure({ fetch: request });
    installer.register(plan([file(A, "old")]));
    installer.start("two");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await installer.cancel("two")).toEqual({ id: "two", state: "absent", code: "cancelled" });
    expect(readdirSync(harnessExternalsPath())).toEqual([]);
    answer = () => new Response("old");
    installer.start("two");
    await settled("two");
    answer = endless;
    installer.start("two");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await installer.cancel("two")).toEqual({ id: "two", state: "ready" });
    expect(readdirSync(harnessExternalsPath())).toEqual(["two"]);
  });

  it("C5 two starts make one download", async () => {
    const { request, asked } = host({ [A]: () => new Response("aaa"), [B]: () => new Response("bbb") });
    installer.configure({ fetch: request });
    installer.register(plan([file(A, "aaa"), file(B, "bbb")]));
    expect(installer.start("two")).toEqual(installer.start("two"));
    await settled("two");
    expect(asked).toEqual([A, B]);
  });

  it("C6 an unknown plan starts nothing", () => {
    const { calls, spawn } = launcher();
    installer.configure({ spawn });
    expect(() => installer.start("nobody")).toThrow(expect.objectContaining({ code: 404 }));
    expect(calls).toEqual([]);
  });

  it("C7 refuses a plan that leaves its limits", async () => {
    const ok = file(A, "a");
    for (const refused of [
      plan([file("http://a.test/a.txt", "a")]),
      { id: "p", destination: "../x", downloads: [ok] },
      { id: "p", destination: "/etc", downloads: [ok] },
      { id: "p", packages: { apt: ["ffmpeg; rm"] } },
      { id: "p", packages: { apt: ["-oX=1"] } },
    ] as InstallPlan[]) {
      expect(() => installer.register(refused)).toThrow(expect.objectContaining({ code: 400 }));
      expect(() => installer.start(refused.id)).toThrow(expect.objectContaining({ code: 404 }));
    }
    expect(() => installer.register({ id: "p", packages: { apt: ["libvulkan1"] } })).not.toThrow();
  });

  it("C8 follows only https redirects", async () => {
    const redirect = (location: string) => () =>
      new Response(null, { status: 302, headers: { location } });
    const { request, asked } = host({
      [A]: redirect("http://b.test/a.txt"),
      [B]: redirect("https://c.test/b.txt"),
      "https://c.test/b.txt": () => new Response("bbb"),
    });
    installer.configure({ fetch: request });
    installer.register(plan([file(A, "aaa")], "plain"));
    installer.register(plan([file(B, "bbb")], "secure"));
    installer.start("plain");
    expect(await settled("plain")).toEqual({ id: "plain", state: "failed", code: "network" });
    installer.start("secure");
    expect((await settled("secure")).state).toBe("ready");
    expect(asked).not.toContain("http://b.test/a.txt");
  });

  it("C9 a plugin that goes off takes its plans", async () => {
    const { request } = host({ [A]: endless });
    installer.configure({ fetch: request });
    const off = installer.register(plan([file(A, "a")]));
    installer.start("two");
    await new Promise((resolve) => setTimeout(resolve, 20));
    off();
    expect(() => installer.start("two")).toThrow(expect.objectContaining({ code: 404 }));
    for (let tick = 0; tick < 100 && readdirSync(harnessExternalsPath()).length; tick += 1) {
      await new Promise((resolve) => setTimeout(resolve, 5));
    }
    expect(readdirSync(harnessExternalsPath())).toEqual([]);
  });

  const packages = { apt: ["a1"], dnf: ["d1"], pacman: ["p1"] };
  const system = (osRelease: string, platform: NodeJS.Platform = "linux") => {
    const fake = launcher();
    installer.configure({ spawn: fake.spawn, platform, osRelease: async () => osRelease });
    installer.register({ id: "sys", packages });
    return fake;
  };

  it("C10 runs pkexec with the arguments of the system", async () => {
    for (const [osRelease, args] of [
      ["ID=ubuntu\nID_LIKE=debian\n", ["/usr/bin/apt-get", "install", "-y", "a1"]],
      ["ID=fedora\n", ["/usr/bin/dnf", "install", "-y", "d1"]],
      ["ID=arch\n", ["/usr/bin/pacman", "-S", "--needed", "--noconfirm", "p1"]],
    ] as const) {
      const { calls } = system(osRelease);
      expect(installer.start("sys")).toEqual({ id: "sys", state: "authorizing" });
      await flush();
      expect(calls[0]).toMatchObject({ command: "pkexec", args, options: { stdio: "ignore" } });
      expect(calls[0]?.options).not.toHaveProperty("shell");
      calls[0]?.child.emit("close", 0);
      expect(await settled("sys")).toEqual({ id: "sys", state: "ready" });
    }
    const { calls } = system("ID=gentoo\n");
    installer.start("sys");
    expect(await settled("sys")).toEqual({ id: "sys", state: "failed", code: "unsupported" });
    expect(calls).toEqual([]);
  });

  it("C11 says how the privileged step ended", async () => {
    for (const [event, value, code] of [
      ["close", 126, "declined"],
      ["close", 127, "unavailable"],
      ["close", 1, "failed"],
      ["error", new Error("ENOENT"), "unavailable"],
    ] as const) {
      const { calls } = system("ID=debian\n");
      installer.start("sys");
      await flush();
      calls[0]?.child.emit(event, value);
      expect(await settled("sys")).toEqual({
        id: "sys",
        state: "failed",
        code,
        manualCommand: "sudo /usr/bin/apt-get install -y a1",
      });
    }
  });

  it("C12 waits for a long system install", async () => {
    vi.useFakeTimers();
    try {
      let fake = system("ID=debian\n");
      installer.start("sys");
      await flush();
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      expect((await installer.state("sys")).state).toBe("authorizing");
      fake.calls[0]?.child.emit("close", 0);
      await flush();
      expect((await installer.state("sys")).state).toBe("ready");
      fake = system("ID=debian\n");
      installer.start("sys");
      await flush();
      await vi.advanceTimersByTimeAsync(30 * 60_000);
      await flush();
      expect(await installer.state("sys")).toMatchObject({ state: "failed", code: "failed" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("C14 runs a constant script plan as root and refuses an unknown script, codename or user", async () => {
    const ubuntu = launcher();
    installer.configure({
      spawn: ubuntu.spawn,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n",
      user: "ana",
    });
    installer.register({ id: "ts-apt", script: "tailscale-apt" });
    expect(installer.start("ts-apt")).toEqual({ id: "ts-apt", state: "authorizing" });
    await flush();
    expect(ubuntu.calls).toHaveLength(1);
    expect(ubuntu.calls[0].command).toBe("pkexec");
    expect(ubuntu.calls[0].args[0]).toBe("/bin/sh");
    expect(ubuntu.calls[0].args[1]).toBe("-c");
    const script = ubuntu.calls[0].args[2];
    expect(script).toContain("https://pkgs.tailscale.com/stable/ubuntu/noble.noarmor.gpg");
    expect(script).toContain("https://pkgs.tailscale.com/stable/ubuntu/noble.tailscale-keyring.list");
    expect(script).toContain("/usr/bin/apt-get install -y tailscale");
    expect(script).toContain("/usr/bin/systemctl enable --now tailscaled");
    expect(script).toContain("/usr/bin/tailscale set --operator=ana");
    expect(script).toContain("PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin");
    expect(script).toContain("curl -fsSL");
    expect(script).toContain("wget -qO");
    expect(script).toContain("/usr/bin/mktemp -d");
    expect(script).toContain("/usr/bin/install -m 0644");
    expect(script).toContain("trap '/bin/rm -rf \"$tmp\"' EXIT");
    expect(script).toContain("/bin/rm -f /etc/apt/sources.list.d/tailscale.list");
    expect(script).not.toContain("request");
    ubuntu.calls[0].child.emit("close", 0);
    expect(await settled("ts-apt")).toEqual({ id: "ts-apt", state: "ready" });

    expect(() => installer.register({ id: "bad", script: "rm -rf /" as any })).toThrow(
      expect.objectContaining({ code: 400 })
    );
    installer.configure({
      spawn: launcher().spawn,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nVERSION_CODENAME=Focal-1\n",
      user: "ana",
    });
    installer.register({ id: "bad-codename", script: "tailscale-apt" });
    installer.start("bad-codename");
    expect(await settled("bad-codename")).toMatchObject({ state: "failed", code: "unsupported" });
    installer.configure({
      spawn: launcher().spawn,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nVERSION_CODENAME=noble\n",
      user: "bad user;rm",
    });
    installer.register({ id: "bad-user", script: "tailscale-apt" });
    installer.start("bad-user");
    expect(await settled("bad-user")).toMatchObject({ state: "failed", code: "unsupported" });
  });

  it("C14b each own failure code of a script names its step and no code is 126 or 127", async () => {
    const codes: Array<[number, string]> = [
      [10, "no-curl"],
      [11, "temp-folder"],
      [12, "download-key"],
      [13, "download-list"],
      [14, "install-key"],
      [15, "install-list"],
      [16, "apt-update"],
      [17, "package-install"],
      [18, "service-enable"],
      [19, "operator-set"],
    ];
    const fake = launcher();
    installer.configure({
      spawn: fake.spawn,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nID_LIKE=debian\nUBUNTU_CODENAME=noble\n",
      user: "ana",
    });
    installer.register({ id: "ts-apt", script: "tailscale-apt" });
    let script = "";
    for (const [exit, code] of codes) {
      installer.start("ts-apt");
      await flush();
      script = String(fake.calls.at(-1)?.args[2] ?? "");
      if (code === "no-curl") {
        expect(script).toContain("exit 10");
        expect(script).toContain("command -v curl");
        expect(script).toContain("command -v wget");
      }
      fake.calls.at(-1)?.child.emit("close", exit);
      expect(await settled("ts-apt"), `exit ${exit}`).toMatchObject({ state: "failed", code });
      if (code === "no-curl") {
        expect((await installer.state("ts-apt")).manualCommand).toBe("sudo apt-get install -y curl");
      }
    }
    // The scripts themselves use codes from 10 up, never the codes of pkexec.
    expect(script).not.toMatch(/exit 126|exit 127/);
  });

  it("M1 cancel only stops the dialog: an authorized root command keeps the job and its place until close", async () => {
    let authorized = false;
    const calls: Array<{ child: any }> = [];
    const spawn = (_command: string, _args: readonly string[], _options: object): any => {
      const child = Object.assign(new EventEmitter(), {
        kill: (): boolean => {
          if (authorized) {
            child.emit("error", Object.assign(new Error("EPERM"), { code: "EPERM" }));
            return false;
          }
          queueMicrotask(() => child.emit("close", null));
          return true;
        },
      });
      calls.push({ child });
      return child;
    };
    installer.configure({
      spawn,
      platform: "linux",
      osRelease: async () => "ID=ubuntu\nID_LIKE=debian\nUBUNTU_CODENAME=noble\n",
      user: "ana",
      authorized: () => authorized,
    });
    installer.register({ id: "ts-apt", script: "tailscale-apt" });
    installer.register({ id: "other", script: "tailscale-apt" });
    // Before the dialog closes, Cancel stops the waiting process.
    installer.start("other");
    expect(await installer.cancel("other")).toEqual({ id: "other", state: "absent", code: "cancelled" });

    installer.start("ts-apt");
    await flush();
    // Once authorized the command belongs to root and cannot be stopped.
    authorized = true;
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(await installer.state("ts-apt")).toEqual({ id: "ts-apt", state: "installing" });
    expect(() => installer.start("other")).toThrow(expect.objectContaining({ code: 409 }));
    const waiting = installer.cancel("ts-apt");
    // Cancel changes nothing while the root process lives; its place stays taken.
    await flush();
    expect(await installer.state("ts-apt")).toEqual({ id: "ts-apt", state: "installing" });
    expect(() => installer.start("other")).toThrow(expect.objectContaining({ code: 409 }));
    calls.at(-1)?.child.emit("close", 0);
    expect(await waiting).toEqual({ id: "ts-apt", state: "ready" });
    expect(() => installer.start("other")).not.toThrow();
  });

  it("C13 runs one privileged step at a time", async () => {
    const { calls } = system("ID=debian\n");
    installer.register({ id: "other", packages });
    installer.start("sys");
    expect(() => installer.start("other")).toThrow(expect.objectContaining({ code: 409 }));
    expect(installer.start("sys").state).toBe("authorizing");
    await flush();
    expect(calls).toHaveLength(1);
    calls[0]?.child.emit("close", 0);
    await settled("sys");
    await flush();
    expect(() => installer.start("other")).not.toThrow();
    await flush();
    calls[1]?.child.emit("close", 0);
    await settled("other");
  });
});
