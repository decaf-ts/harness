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
import {
  detectInstallSystem,
  hasPkexec,
  installChoice,
  installCommand,
  readInstallSystem,
  REMOTE_INSTALL_PLANS,
} from "../../../../plugins/remote/src/backend/ways/install-commands";
import { makeFakeTailscale, stopFakeChildren } from "./fake-tailscale";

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
    expect(installCommand("tailscale", debian)).toBe("curl -fsSL https://tailscale.com/install.sh | sh");
    expect(installCommand("tailscale", fedora)).toBe(
      "sudo dnf install -y tailscale && sudo systemctl enable --now tailscaled"
    );
    expect(installCommand("tailscale", arch)).toBe(
      "sudo pacman -S --needed tailscale && sudo systemctl enable --now tailscaled"
    );
    expect(installCommand("tailscale", macos)).toBe("brew install --cask tailscale-app");
    expect(installCommand("tailscale", windows)).toBe("winget install --id Tailscale.Tailscale -e");
    expect(installCommand("tailscale", other)).toBeUndefined();

    expect(installCommand("cloudflared", debian)).toBeUndefined();
    expect(installCommand("cloudflared", fedora)).toBeUndefined();
    expect(
      installCommand("cloudflared", debian, {
        downloadFailed: true,
        releaseUrl: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-linux-amd64",
      })
    ).toContain("cloudflared-linux-amd64");
    expect(installCommand("cloudflared", arch)).toBe("sudo pacman -S --needed cloudflared");
    expect(installCommand("cloudflared", macos)).toBe("brew install cloudflared");
    expect(installCommand("cloudflared", windows)).toBe("winget install --id Cloudflare.cloudflared -e");
    expect(installCommand("cloudflared", other)).toBeUndefined();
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
      command: "curl -fsSL https://tailscale.com/install.sh | sh",
    });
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
    expect(fakeLauncher.calls[0].args.slice(0, 2)).toEqual(["sh", "-c"]);
    expect(fakeLauncher.calls[0].args[2]).toContain("tailscale set --operator=ana");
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
      instruction: "tailscale up",
    });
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
    expect(script).not.toMatch(/rm -rf|request|curl[^\n]*\|/);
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
