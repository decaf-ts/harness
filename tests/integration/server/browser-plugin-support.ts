import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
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

/** One event read from a stream. */
export interface ReceivedEvent {
  event: string;
  data: Record<string, any>;
}

/** Reads the events of a plugin stream until it is closed. */
export async function openStream(url: string) {
  const abort = new AbortController();
  const response = await fetch(url, { signal: abort.signal });
  const events: ReceivedEvent[] = [];
  let ended = false;
  void (async () => {
    let buffer = "";
    const decoder = new TextDecoder();
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      buffer += decoder.decode(chunk, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop()!;
      for (const block of blocks) {
        const field = (name: string) => new RegExp(`^${name}: (.*)$`, "m").exec(block)?.[1];
        if (field("event")) events.push({ event: field("event")!, data: JSON.parse(field("data")!) });
      }
    }
    ended = true;
  })().catch(() => (ended = true));
  const until = async (
    name: string,
    accept: (data: Record<string, any>) => boolean = () => true
  ): Promise<Record<string, any>> => {
    const deadline = Date.now() + 10_000;
    for (;;) {
      const found = events.find((entry) => entry.event === name && accept(entry.data));
      if (found) return found.data;
      if (Date.now() > deadline)
        throw new Error(`No "${name}" event among: ${events.map((entry) => entry.event).join()}`);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  };
  return { response, events, until, close: () => abort.abort(), ended: () => ended };
}

export { libService };
