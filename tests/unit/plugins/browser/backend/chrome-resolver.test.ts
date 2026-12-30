import "reflect-metadata";
import { mkdtempSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ChromeProbe, type IChromeProbeResult } from "../../../../../plugins/browser/src/backend/browser/chrome-probe";
import type { IBrowserDriver } from "../../../../../plugins/browser/src/backend/browser/driver";
import { resolveBrowserConfig } from "../../../../../plugins/browser/src/backend/config";
import { chromeBuild, INSTALLATION_MARKER } from "../../../../../plugins/browser/src/backend/platform";
import { ChromeResolverService } from "../../../../../plugins/browser/src/backend/services/ChromeResolverService";
import { describe, it, expect, afterAll, vi } from "vitest";

const CHROME = "/usr/bin/google-chrome";
const SNAP = "/snap/bin/chromium";
const EDGE = "/opt/microsoft/msedge/msedge";
const build = (root: string, revision: number) =>
  [`${root}/chromium-${revision}`, chromeBuild("linux", "x64")!.executable.join("/")].join("/");
const EXTERNALS = "/home/u/.decaf-harness/externals/chromium/linux-x64";
const CACHE = "/home/u/.cache/ms-playwright";

/** A resolver over a pretended linux host: `installed` maps each executable to its probe result. */
function resolver(
  installed: Record<string, IChromeProbeResult["outcome"]>,
  options: { env?: Record<string, string>; chromePath?: string; executablePath?: string; unmarked?: string[] } = {}
) {
  const probed: string[] = [];
  const entries = Object.keys(installed);
  const service = new ChromeResolverService();
  const config = resolveBrowserConfig({}, "/home/u", "/home/u/.decaf-harness");
  service.configure({
    platform: "linux",
    arch: "x64",
    env: options.env ?? {},
    homedir: "/home/u",
    config: { ...config, executablePath: options.executablePath ?? "" },
    settings: async () => ({ noSandbox: false, ...(options.chromePath ? { chromePath: options.chromePath } : {}) }),
    fs: {
      list: (directory) => [
        ...new Set(
          entries
            .filter((path) => path.startsWith(`${directory}/`))
            .map((path) => path.slice(directory.length + 1).split("/")[0]!)
        ),
      ],
      exists: (path) =>
        path.endsWith(INSTALLATION_MARKER) && !(options.unmarked ?? []).some((folder) => path.startsWith(folder)),
    },
    probe: {
      probe: async (path) => {
        probed.push(path);
        await new Promise((resolve) => setTimeout(resolve, 0));
        return { outcome: installed[path] ?? "missing", version: "1.0" };
      },
    },
  });
  return { service, probed };
}

describe("Chrome discovery", () => {
  it("[C6] lets each source win when every earlier one is absent", async () => {
    const order: [string, string][] = [
      ["exec-path", "/opt/exec"],
      ["externals", build(`${EXTERNALS}/158.0.8127.18`, 1254)],
      ["configured", "/opt/configured"],
      ["env", "/opt/env"],
      ["system", CHROME],
      ["system", SNAP],
      ["system", EDGE],
      ["playwright-cache", build(CACHE, 1254)],
    ];
    for (let first = 0; first < order.length; first += 1) {
      const installed = Object.fromEntries(order.slice(first).map(([, path]) => [path, "ok" as const]));
      const { service } = resolver(installed, {
        executablePath: "/opt/exec",
        chromePath: "/opt/configured",
        env: { CHROME_PATH: "/opt/env" },
      });
      const { chrome } = await service.resolve();
      expect([chrome?.source, chrome?.path]).toEqual(order[first]);
    }
  });

  it("[C6] falls through a candidate that is missing, not executable or does not launch, and records why", async () => {
    const { service } = resolver(
      { [CHROME]: "launch-failed", [SNAP]: "not-executable", [EDGE]: "ok" },
      { executablePath: "/gone" }
    );
    const { chrome, searched } = await service.resolve();
    expect(chrome).toEqual({ source: "system", path: EDGE, version: "1.0" });
    const outcome = (candidate: string) => searched.find((entry) => entry.candidate === candidate)?.outcome;
    expect(outcome("/gone")).toBe("missing");
    expect(outcome("CHROME_PATH")).toBe("unset");
    expect(outcome(CHROME)).toBe("launch-failed");
    expect(outcome(SNAP)).toBe("not-executable");
    expect(searched.at(-1)).toEqual({ source: "system", candidate: EDGE, outcome: "ok" });
  });

  it("[C6] takes the newest complete build of the downloads and of the Playwright cache", async () => {
    const downloads = resolver(
      {
        [build(`${EXTERNALS}/99.0.1.1`, 1)]: "ok",
        [build(`${EXTERNALS}/158.0.8127.18`, 1254)]: "ok",
        [build(`${EXTERNALS}/200.0.0.1`, 1300)]: "ok",
      },
      { unmarked: [`${EXTERNALS}/200.0.0.1`] }
    );
    expect((await downloads.service.resolve()).chrome?.path).toBe(build(`${EXTERNALS}/158.0.8127.18`, 1254));
    const cache = resolver({ [build(CACHE, 999)]: "ok", [build(CACHE, 1254)]: "ok" });
    expect((await cache.service.resolve()).chrome).toMatchObject({
      source: "playwright-cache",
      path: build(CACHE, 1254),
    });
  });

  it("[C6] shares one run between concurrent calls, remembers a pass and never a miss", async () => {
    const found = resolver({ [CHROME]: "ok" });
    await Promise.all([found.service.resolve(), found.service.resolve()]);
    const probes = found.probed.length;
    expect(new Set(found.probed).size).toBe(probes);
    await found.service.resolve();
    expect(found.probed).toHaveLength(probes);
    found.service.invalidate();
    await found.service.resolve();
    expect(found.probed).toHaveLength(probes * 2);

    const missing = resolver({});
    const first = await missing.service.resolve();
    expect(first.chrome).toBeUndefined();
    const count = missing.probed.length;
    await missing.service.resolve();
    expect(missing.probed).toHaveLength(count * 2);
    await expect(missing.service.require()).rejects.toMatchObject({ info: { state: "no-chrome", platform: "linux" } });
  });

  describe("launch check", () => {
    const folder = mkdtempSync(join(tmpdir(), "browser-probe-"));
    const executable = join(folder, "chrome");
    writeFileSync(executable, "", { mode: 0o755 });
    writeFileSync(join(folder, "plain"), "", { mode: 0o644 });
    afterAll(() => rm(folder, { recursive: true, force: true }));

    const driver = (launch: IBrowserDriver["launch"]): IBrowserDriver => ({ launch });
    const browser = (over: object = {}) => ({
      connected: true,
      version: "158.0",
      newPage: vi.fn(),
      onPage: vi.fn(),
      close: vi.fn(async () => undefined),
      kill: vi.fn(),
      ...over,
    });

    it("[C6] checks the file, then launches it headless over the pipe and closes it", async () => {
      const launched = browser();
      const launch = vi.fn(async () => launched);
      const probe = new ChromeProbe(driver(launch));
      expect(await probe.probe(join(folder, "none"))).toEqual({ outcome: "missing" });
      expect(await probe.probe(join(folder, "plain"))).toEqual({ outcome: "not-executable" });
      expect(await probe.probe(folder)).toEqual({ outcome: "not-executable" });
      expect(launch).not.toHaveBeenCalled();
      expect(await probe.probe(executable)).toEqual({ outcome: "ok", version: "158.0" });
      expect(launch).toHaveBeenCalledWith(
        expect.objectContaining({ executablePath: executable, headless: true, pipe: true, args: [] })
      );
      expect(launched.close).toHaveBeenCalledTimes(1);
    });

    it("[C6] reports a launch that fails or does not end in time, and kills what it left", async () => {
      const failing = new ChromeProbe(
        driver(async () => {
          throw new Error("no");
        })
      );
      expect(await failing.probe(executable)).toEqual({ outcome: "launch-failed" });
      const stuck = browser({ close: () => new Promise(() => undefined) });
      const slow = new ChromeProbe(
        driver(async () => stuck),
        20
      );
      expect(await slow.probe(executable)).toEqual({ outcome: "launch-failed" });
      expect(stuck.kill).toHaveBeenCalled();
    });
  });
});
