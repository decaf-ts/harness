import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/server/bootstrap";
import { bootHarnessFromLib, libService } from "./terminal-server-support";

export const BROWSER_PLUGIN = "@decaf-ts/harness-browser";
export const CHROME = "/usr/bin/google-chrome";
export const EXTERNALS_BUILD = "chromium/linux-x64/158.0.8127.18/chromium-1254";

/** A pretended linux host: which executables launch, and the folders that hold installed builds. */
export interface PretendedHost {
  /** Executables that pass the launch check. */
  launching: Set<string>;
  /** Existing files besides them. */
  files: Set<string>;
}

/** Harness home of a suite; also the environment every browser suite boots with. */
export function browserHome(): string {
  const home = mkdtempSync(join(tmpdir(), "harness-browser-"));
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__HOME = home;
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = home;
  delete process.env.HARNESS__AUTH__TOKEN;
  for (const key of Object.keys(process.env)) {
    if (/^(PLUGINS__(ENABLED|DISABLED)|BROWSER)__/.test(key)) delete process.env[key];
  }
  return home;
}

/** Boots the built harness with the browser plugin, or without it. */
export function bootBrowser(
  options: { alias: string; enabled?: boolean; root?: string } & Record<string, unknown>
): Promise<HarnessServer> {
  const { alias, enabled = true, root } = options;
  return bootHarnessFromLib({
    persistence: root === undefined ? { adapter: "ram", alias } : { adapter: "fs", root, alias },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: enabled ? [BROWSER_PLUGIN] : [],
  });
}

/** Makes the live discovery look at a pretended linux x64 host, never at this machine. */
export async function pretendHost(externalsDir: string, launching: string[] = []): Promise<PretendedHost> {
  const host: PretendedHost = { launching: new Set(launching), files: new Set() };
  const settings = await libService("harness-browser-settings");
  const chrome = await libService("harness-browser-chrome");
  const paths = (): string[] => [...host.launching, ...host.files];
  chrome.configure({
    platform: "linux",
    arch: "x64",
    env: {},
    homedir: "/home/u",
    config: { ...chrome.config, externalsDir, executablePath: "" },
    settings: () => settings.get(),
    fs: {
      list: (directory: string) => [
        ...new Set(
          paths()
            .filter((path) => path.startsWith(`${directory}/`))
            .map((path) => path.slice(directory.length + 1).split("/")[0])
        ),
      ],
      exists: (path: string) => paths().includes(path),
    },
    probe: {
      probe: async (path: string) =>
        host.launching.has(path)
          ? { outcome: "ok", version: "158.0.8127.18" }
          : { outcome: host.files.has(path) ? "launch-failed" : "missing" },
    },
  });
  return host;
}

export { libService };
