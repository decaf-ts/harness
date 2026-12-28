/**
 * @module harness/tests/unit/plugins/remote/install-commands.test
 * @summary The install command table, the one-click Install offer and its constant scripts.
 */
import { EventEmitter } from "node:events";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ExternalInstallerService } from "../../../../src/backend/core/externals";
import { removeDir } from "../../core/tools/support";
import { TailscaleWay } from "../../../../plugins/remote/src/backend/ways/TailscaleWay";
import { CloudflareWay } from "../../../../plugins/remote/src/backend/ways/CloudflareWay";
import {
  detectInstallSystem,
  hasPkexec,
  installChoice,
  installCommand,
  readInstallSystem,
  REMOTE_INSTALL_PLANS,
} from "../../../../plugins/remote/src/backend/ways/install-commands";
import { makeFakeTailscale, stopFakeChildren } from "./fake-tailscale";
import en from "../../../../plugins/remote/src/ui/i18n/en.json";

const UBUNTU = "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n";
const FEDORA = "ID=fedora\nVERSION_CODENAME=fedora\n";
const ARCH = "ID=arch\n";
const roots: string[] = [];
const fakeLogs: string[] = [];

afterEach(async () => {
  stopFakeChildren(...fakeLogs.splice(0));
  while (roots.length) await removeDir(roots.pop()!);
});

function tempRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "harness-remote-install-"));
  roots.push(root);
  return root;
}

function pathWithPkexec(): string {
  const dir = tempRoot();
  const pkexec = join(dir, "pkexec");
  writeFileSync(pkexec, "#!/bin/sh\nexit 0\n", "utf8");
  chmodSync(pkexec, 0o755);
  return dir;
}

function launcher() {
  const calls: Array<{ command: string; args: readonly string[]; child: any }> = [];
  const spawn = (command: string, args: readonly string[], _options: object): any => {
    const child = Object.assign(new EventEmitter(), { kill: () => true });
    calls.push({ command, args, child });
    return child;
  };
  return { calls, spawn };
}

const flush = async (): Promise<void> => {
  for (let tick = 0; tick < 20; tick += 1) await Promise.resolve();
};

async function settled(installer: ExternalInstallerService, id: string) {
  for (let tick = 0; tick < 500; tick += 1) {
    const state = await installer.state(id);
    if (["ready", "failed", "absent"].includes(state.state)) return state;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("the install did not end");
}

describe("install commands", () => {
  it("each system has its command", () => {
    const debian = readInstallSystem(UBUNTU, { platform: "linux", user: "ana" });
    const fedora = readInstallSystem(FEDORA, { platform: "linux", user: "ana" });
    const arch = readInstallSystem(ARCH, { platform: "linux", user: "ana" });
    const macos = readInstallSystem("", { platform: "darwin", user: "ana" });
    const windows = readInstallSystem("", { platform: "win32", user: "ana" });
    const other = readInstallSystem("ID=gentoo\n", { platform: "linux", user: "ana" });
    expect([debian.family, fedora.family, arch.family, macos.family, windows.family, other.family]).toEqual([
      "debian",
      "fedora",
      "arch",
      "macos",
      "windows",
      "other",
    ]);
    const debianCommand = installCommand("tailscale", debian)!;
    expect(debianCommand).toContain("curl -fsSL https://tailscale.com/install.sh");
    expect(debianCommand).toContain("wget -qO- https://tailscale.com/install.sh");
    expect(debianCommand).toMatch(/\| sh$/);
    expect(installCommand("tailscale", fedora)).toBe(
      "sudo dnf install -y tailscale && sudo systemctl enable --now tailscaled"
    );
    expect(installCommand("tailscale", arch)).toBe(
      "sudo pacman -S --needed tailscale && sudo systemctl enable --now tailscaled"
    );
    expect(installCommand("tailscale", macos)).toBe("brew install --cask tailscale-app");
    expect(installCommand("tailscale", windows)).toBe("winget install --id Tailscale.Tailscale -e");
    expect(installCommand("tailscale", other)).toBeUndefined();

    // The cloudflared download failure no longer leaves a command typed in the current folder.
    expect(installCommand("cloudflared", debian)).toBeUndefined();
    expect(installCommand("cloudflared", fedora)).toBeUndefined();
    expect(installCommand("cloudflared", arch)).toBe("sudo pacman -S --needed cloudflared");
    expect(installCommand("cloudflared", macos)).toBe("brew install cloudflared");
    expect(installCommand("cloudflared", windows)).toBe("winget install --id Cloudflare.cloudflared -e");
    expect(installCommand("cloudflared", other)).toBeUndefined();
  });

  it("M6 the table of systems: family and codename, UBUNTU_CODENAME first", () => {
    const table: Array<[string, string, string, string]> = [
      ["ubuntu", "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n", "debian", "ubuntu/noble"],
      ["debian", "ID=debian\nVERSION_CODENAME=bookworm\n", "debian", "debian/bookworm"],
      [
        "mint",
        "ID=linuxmint\nID_LIKE=ubuntu\nUBUNTU_CODENAME=noble\nVERSION_CODENAME=virginia\n",
        "debian",
        "ubuntu/noble",
      ],
      [
        "lmde",
        "ID=linuxmint\nID_LIKE=debian\nDEBIAN_CODENAME=faye\nVERSION_CODENAME=wilma\n",
        "debian",
        "debian/faye",
      ],
      [
        "pop",
        "ID=pop\nID_LIKE=ubuntu\nUBUNTU_CODENAME=jammy\nVERSION_CODENAME=jammy\n",
        "debian",
        "ubuntu/jammy",
      ],
      ["fedora", "ID=fedora\nVERSION_CODENAME=fedora\n", "fedora", "/fedora"],
      ["rhel", 'ID=rhel\nID_LIKE="fedora"\nVERSION_CODENAME=plow\n', "rhel", "/plow"],
      ["arch", "ID=arch\n", "arch", "/"],
      ["manjaro", "ID=manjaro\nID_LIKE=arch\n", "arch", "/"],
      ["openSUSE", 'ID=opensuse-leap\nID_LIKE="suse opensuse"\n', "other", "/"],
      ["empty", "", "other", "/"],
    ];
    for (const [name, osRelease, family, place] of table) {
      const system = readInstallSystem(osRelease, { platform: "linux", user: "ana" });
      expect(system.family, name).toBe(family);
      expect(`${system.distro}/${system.codename}`, name).toBe(place);
    }
    // Mint, LMDE and Pop have their repository; RHEL, CentOS, openSUSE and empty have no Install.
    for (const name of ["mint", "lmde", "pop"]) {
      const osRelease = table.find(([label]) => label === name)![1];
      expect(installChoice("tailscale", readInstallSystem(osRelease, { platform: "linux", user: "ana" }), { hasPkexec: true })).toEqual({
        kind: "script",
        planId: "remote-tailscale-apt",
        script: "tailscale-apt",
      });
    }
    for (const name of ["rhel", "openSUSE", "empty"]) {
      const osRelease = table.find(([label]) => label === name)![1];
      const system = readInstallSystem(osRelease, { platform: "linux", user: "ana" });
      expect(installChoice("tailscale", system, { hasPkexec: true }), name).toBeUndefined();
      expect(installCommand("tailscale", system), name).toBeUndefined();
    }
  });

  it("with no pkexec there is no Install, and the command and the terminal stay", async () => {
    const dir = tempRoot();
    const system = readInstallSystem(UBUNTU, { platform: "linux", user: "ana" });
    expect(hasPkexec(dir, "linux")).toBe(false);
    expect(installChoice("tailscale", system, { hasPkexec: false })).toBeUndefined();
    expect(installCommand("tailscale", system)).toBeTruthy();
    const way = new TailscaleWay({
      path: dir,
      platform: "linux",
      user: "ana",
      osRelease: async () => UBUNTU,
      childEnvironment: (overrides) => ({ ...process.env, ...(overrides ?? {}) }),
    });
    const plan = await way.inspect(3123);
    expect(plan.missing).toMatchObject({
      code: "command",
    });
    expect(plan.missing?.command).toContain("curl -fsSL https://tailscale.com/install.sh");
    expect(plan.missing?.command).toContain("wget -qO- https://tailscale.com/install.sh");
    expect(plan.missing?.install).toBeUndefined();

    const withPkexec = pathWithPkexec();
    const offered = new TailscaleWay({
      path: withPkexec,
      platform: "linux",
      user: "ana",
      osRelease: async () => UBUNTU,
      childEnvironment: (overrides) => ({ ...process.env, ...(overrides ?? {}) }),
    });
    const offeredPlan = await offered.inspect(3123);
    expect(offeredPlan.missing).toMatchObject({ code: "command", install: "tailscale" });
  });

  it("a codename or a user with other characters gives no Install", async () => {
    const badCodename = readInstallSystem("ID=ubuntu\nVERSION_CODENAME=Noble!1\n", {
      platform: "linux",
      user: "ana",
    });
    expect(badCodename.codename).toBe("");
    expect(installChoice("tailscale", badCodename, { hasPkexec: true })).toBeUndefined();

    const badUser = readInstallSystem(UBUNTU, { platform: "linux", user: "Ana;rm -rf /" });
    expect(badUser.user).toBe("");
    expect(installChoice("tailscale", badUser, { hasPkexec: true })).toBeUndefined();

    const good = readInstallSystem(UBUNTU, { platform: "linux", user: "ana" });
    expect(installChoice("tailscale", good, { hasPkexec: true })).toEqual({
      kind: "script",
      planId: "remote-tailscale-apt",
      script: "tailscale-apt",
    });
    expect(installChoice("tailscale", good, { hasPkexec: true, permission: true })).toEqual({
      kind: "script",
      planId: "remote-tailscale-operator",
      script: "tailscale-operator",
    });
    const detected = await detectInstallSystem({ platform: "linux", osRelease: async () => UBUNTU, user: "ana" });
    expect(detected.family).toBe("debian");
    expect(installChoice("tailscale", detected, { hasPkexec: true })).toBeDefined();
  });

  it("installs with one authorization and then asks for the sign-in", async () => {
    const root = tempRoot();
    const fake = makeFakeTailscale(root);
    fakeLogs.push(fake.log);
    const pkexec = join(fake.dir, "pkexec");
    writeFileSync(pkexec, "#!/bin/sh\nexit 0\n", "utf8");
    chmodSync(pkexec, 0o755);
    const system = readInstallSystem(UBUNTU, { platform: "linux", user: "ana" });
    const choice = installChoice("tailscale", system, { hasPkexec: true });
    expect(choice).toMatchObject({ kind: "script", planId: "remote-tailscale-apt" });
    expect(REMOTE_INSTALL_PLANS.some((plan) => plan.id === (choice as any).planId)).toBe(true);
    const fakeLauncher = launcher();
    const installer = new ExternalInstallerService().configure({
      spawn: fakeLauncher.spawn,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
    });
    installer.register({ id: choice!.kind === "script" ? choice!.planId : "", script: "tailscale-apt" });
    installer.start(choice!.kind === "script" ? choice!.planId : "");
    await flush();
    expect(fakeLauncher.calls).toHaveLength(1);
    expect(fakeLauncher.calls[0].command).toBe("pkexec");
    expect(fakeLauncher.calls[0].args.slice(0, 2)).toEqual(["/bin/sh", "-c"]);
    expect(fakeLauncher.calls[0].args[2]).toContain("/usr/bin/tailscale set --operator=ana");
    fakeLauncher.calls[0].child.emit("close", 0);
    expect(await settled(installer, "remote-tailscale-apt")).toEqual({ id: "remote-tailscale-apt", state: "ready" });

    const authUrl = "https://login.tailscale.com/a/xyz123";
    const way = new TailscaleWay({
      path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_STATUS: JSON.stringify({ BackendState: "NeedsLogin", AuthURL: authUrl }),
        ...(overrides ?? {}),
      }),
    });
    const plan = await way.inspect(3123);
    expect(plan.missing).toMatchObject({
      code: "login",
      link: authUrl,
      command: "tailscale up",
    });
    expect(plan.missing?.instruction).toBeUndefined();

    // m4: a sign-in link from another host is never shown.
    for (const bad of ["https://evil.test/a/xyz", "http://login.tailscale.com/a/xyz"]) {
      const otherWay = new TailscaleWay({
        path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        platform: "linux",
        osRelease: async () => UBUNTU,
        user: "ana",
        childEnvironment: (overrides) => ({
          ...process.env,
          PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
          FAKE_STATUS: JSON.stringify({ BackendState: "NeedsLogin", AuthURL: bad }),
          ...(overrides ?? {}),
        }),
      });
      expect((await otherWay.inspect(3123)).missing?.link, bad).toBeUndefined();
    }

    // m6: with no operator the shown command asks for sudo; the plain one is denied.
    const noOperator = new TailscaleWay({
      path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_STATUS: JSON.stringify({ BackendState: "NeedsLogin" }),
        FAKE_OPERATOR: "missing",
        ...(overrides ?? {}),
      }),
    });
    const needsSudo = (await noOperator.inspect(3123)).missing;
    expect(needsSudo).toMatchObject({ code: "login", command: "sudo tailscale up" });
    expect(needsSudo?.instruction).toBeUndefined();
    // A refused `up` is its own answer so the screen can show the permission step.
    expect(await noOperator.signIn(4_000)).toBe("refused");
    const stoppedNoOperator = new TailscaleWay({
      path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_STATUS: JSON.stringify({ BackendState: "Stopped" }),
        FAKE_OPERATOR: "missing",
        ...(overrides ?? {}),
      }),
    });
    expect((await stoppedNoOperator.inspect(3123)).missing).toMatchObject({
      code: "stopped",
      command: "sudo tailscale up",
    });

    // M2: clicking sign in runs `tailscale up`, reads the link it prints, and never runs on its own.
    const loginWay = new TailscaleWay({
      path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_UP_URL: "https://login.tailscale.com/a/from-up-123",
        FAKE_UP_HOLD: "1",
        ...(overrides ?? {}),
      }),
    });
    const startedAt = Date.now();
    expect(await loginWay.signIn(4_000)).toBe("https://login.tailscale.com/a/from-up-123");
    expect(Date.now() - startedAt).toBeLessThan(3_000);
    const held = new TailscaleWay({
      path: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_UP_URL: "https://other.test/a/xyz",
        ...(overrides ?? {}),
      }),
    });
    expect(await held.signIn(4_000)).toBeUndefined();
  });

  it("nothing of the request reaches the script, and a refused authorization says so and lets try again", async () => {
    const fake = launcher();
    const installer = new ExternalInstallerService().configure({
      spawn: fake.spawn,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
    });
    installer.register({ id: "remote-tailscale-apt", script: "tailscale-apt" });
    installer.start("remote-tailscale-apt");
    await flush();
    const script = String(fake.calls[0].args[2]);
    expect(script).toContain("https://pkgs.tailscale.com/stable/ubuntu/noble.noarmor.gpg");
    expect(script).toContain("https://pkgs.tailscale.com/stable/ubuntu/noble.tailscale-keyring.list");
    expect(script).not.toMatch(/request|curl[^\n]*\|/);
    expect(script).toContain("trap '/bin/rm -rf \"$tmp\"' EXIT");
    fake.calls[0].child.emit("close", 126);
    expect(await settled(installer, "remote-tailscale-apt")).toEqual({
      id: "remote-tailscale-apt",
      state: "failed",
      code: "declined",
    });
    // A refusal lets the person try again with one new authorization.
    expect(installer.start("remote-tailscale-apt")).toEqual({ id: "remote-tailscale-apt", state: "authorizing" });
    await flush();
    expect(fake.calls).toHaveLength(2);
    fake.calls[1].child.emit("close", 0);
    expect(await settled(installer, "remote-tailscale-apt")).toEqual({
      id: "remote-tailscale-apt",
      state: "ready",
    });
    // A script id that is not in the constant table is refused at registration.
    expect(() => installer.register({ id: "bad", script: "sh -c echo" as any })).toThrow(
      expect.objectContaining({ code: 400 })
    );
  });

  it("M4 only a real command has command: every code of what is missing, in every system", async () => {
    const systems = [
      { name: "ubuntu", platform: "linux" as const, osRelease: "ID=ubuntu\nID_LIKE=debian\nVERSION_CODENAME=noble\n" },
      { name: "debian", platform: "linux" as const, osRelease: "ID=debian\nVERSION_CODENAME=bookworm\n" },
      { name: "fedora", platform: "linux" as const, osRelease: "ID=fedora\nVERSION_CODENAME=fedora\n" },
      { name: "rhel", platform: "linux" as const, osRelease: 'ID=rhel\nID_LIKE="fedora"\nVERSION_CODENAME=plow\n' },
      { name: "arch", platform: "linux" as const, osRelease: "ID=arch\n" },
      { name: "macos", platform: "darwin" as const, osRelease: "" },
      { name: "windows", platform: "win32" as const, osRelease: "" },
      { name: "other", platform: "linux" as const, osRelease: "ID=gentoo\n" },
    ];
    const root = tempRoot();
    const fake = makeFakeTailscale(root);
    fakeLogs.push(fake.log);
    const empty = tempRoot();
    const found: Array<{ name: string; code: string; missing: any }> = [];
    const collect = (name: string, missing: any): void => {
      if (missing) found.push({ name, code: missing.code, missing });
    };
    for (const system of systems) {
      const base = {
        platform: system.platform,
        osRelease: async () => system.osRelease,
        user: "ana",
        binary: fake.binary,
      };
      const environment = (env: Record<string, string>) => (overrides?: NodeJS.ProcessEnv) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_LOG: fake.log,
        ...env,
        ...(overrides ?? {}),
      });
      const way = (env: Record<string, string>) => new TailscaleWay({ ...base, childEnvironment: environment(env) });
      const noBinary = new TailscaleWay({
        ...base,
        binary: undefined,
        path: empty,
        childEnvironment: environment({}),
      } as any);
      // No binary: path has no program and the binary option is absent.
      const missingWay = new TailscaleWay({
        platform: system.platform,
        osRelease: async () => system.osRelease,
        user: "ana",
        path: empty,
        childEnvironment: environment({}),
      });
      void noBinary;
      collect(system.name, (await missingWay.inspect(3123)).missing);
      collect(system.name, (await way({ FAKE_STATUS: "fail" }).inspect(3123)).missing);
      collect(system.name, (await way({ FAKE_STATUS: JSON.stringify({ BackendState: "NeedsLogin" }) }).inspect(3123)).missing);
      collect(system.name, (await way({ FAKE_STATUS: JSON.stringify({ BackendState: "Stopped" }) }).inspect(3123)).missing);
      collect(system.name, (await way({ FAKE_STATUS: JSON.stringify({ BackendState: "Running" }) }).inspect(3123)).missing);
      const running = JSON.stringify({ BackendState: "Running", Self: { DNSName: "box.tail1234.ts.net." } });
      collect(system.name, (await way({ FAKE_STATUS: running, FAKE_SERVE_STATUS: "access denied: must be run as root or set an operator for serve" }).inspect(3123)).missing);
      const both = JSON.stringify({
        TCP: { "443": { HTTPS: true }, "8443": { HTTPS: true } },
        Web: {
          "box.tail1234.ts.net:443": { Handlers: { "/": { Proxy: "http://127.0.0.1:1" } } },
          "box.tail1234.ts.net:8443": { Handlers: { "/": { Proxy: "http://127.0.0.1:2" } } },
        },
      });
      collect(system.name, (await way({ FAKE_STATUS: running, FAKE_SERVE_STATUS: both }).inspect(3123)).missing);
      const consent = await way({ FAKE_STATUS: running, FAKE_SERVE: "consent" }).start({ entryPort: 3123 });
      if (!consent.ok) collect(system.name, consent.missing);

      // Cloudflared: no program, no token, bad domain, no WebSocket support.
      const cloud = (options: Record<string, unknown>) =>
        new CloudflareWay({
          platform: system.platform,
          osRelease: async () => system.osRelease,
          user: "ana",
          childEnvironment: environment({}),
          environment: () => ({}),
          configPath: join(root, "cloud-config.yml"),
          hostname: "",
          ...options,
        } as any);
      collect(system.name, (await cloud({ path: empty }).inspect(3123)).missing);
      collect(system.name, (await cloud({ binary: process.execPath, token: undefined, hostname: "box.example.com" }).inspect(3123)).missing);
      collect(system.name, (await cloud({ binary: process.execPath, token: "tok", hostname: "Bad Domain" }).inspect(3123)).missing);
      collect(system.name, (await cloud({ binary: process.execPath, tunnel: "quick", websocketSupport: () => "no filter" }).inspect(3123)).missing);
    }
    // Every code the screen can name is covered, and says which has a real command.
    const staticCodes: Record<string, boolean> = {
      client: true,
      way: false,
      port: false,
      vault: false,
      failed: false,
    };
    const codes = new Set(found.map((row) => row.code));
    for (const code of Object.keys(staticCodes)) codes.add(code);
    expect([...codes].sort()).toEqual(Object.keys(en.remote.panel.missingCodes).sort());
    const commandOfInstruction = /^(sudo |tailscale |brew |winget |npm |if command|sh )/;
    for (const { name, code, missing } of found) {
      const system = readInstallSystem(systems.find((entry) => entry.name === name)!.osRelease, {
        platform: systems.find((entry) => entry.name === name)!.platform,
        user: "ana",
      });
      let expected: boolean;
      if (code === "command") expected = installCommand("tailscale", system) !== undefined;
      else if (code === "program") expected = installCommand("cloudflared", system) !== undefined;
      else if (["login", "stopped", "status", "address", "permission"].includes(code)) expected = true;
      else expected = false;
      expect(typeof missing.command === "string" && missing.command.length > 0, `${name}/${code} command`).toBe(expected);
      if (!expected) expect(missing.command, `${name}/${code} has no command`).toBeUndefined();
      if (missing.instruction !== undefined) {
        expect(commandOfInstruction.test(String(missing.instruction)), `${name}/${code} phrase`).toBe(false);
      }
      if (expected) expect(missing.instruction, `${name}/${code} has a command, not a phrase`).toBeUndefined();
    }
  });

  it("the permission path offers Give permission by the same path", async () => {
    const root = tempRoot();
    const fake = makeFakeTailscale(root);
    fakeLogs.push(fake.log);
    const pkexec = join(fake.dir, "pkexec");
    writeFileSync(pkexec, "#!/bin/sh\nexit 0\n", "utf8");
    chmodSync(pkexec, 0o755);
    const way = new TailscaleWay({
      path: fake.dir,
      platform: "linux",
      osRelease: async () => UBUNTU,
      user: "ana",
      childEnvironment: (overrides) => ({
        ...process.env,
        PATH: `${fake.dir}${delimiter}${process.env.PATH ?? ""}`,
        FAKE_SERVE: "permission",
        ...(overrides ?? {}),
      }),
    });
    const started = await way.start({ entryPort: 3123 });
    expect(started).toMatchObject({ ok: false, state: "missing" });
    if (!started.ok) {
      expect(started.missing).toMatchObject({ code: "permission", install: "tailscale" });
    }
    const system = readInstallSystem(UBUNTU, { platform: "linux", user: "ana" });
    expect(installChoice("tailscale", system, { hasPkexec: true, permission: true })).toEqual({
      kind: "script",
      planId: "remote-tailscale-operator",
      script: "tailscale-operator",
    });
  });
});
