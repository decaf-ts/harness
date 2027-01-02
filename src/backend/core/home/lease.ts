import { mkdir, readFile, readdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  endedBeforeReboot,
  newLockOwner,
  ownerState,
  parseLockOwner,
} from "../persistence/lockOwner";
import { harnessHomeConfigDir, resolveHarnessHome } from "./locations";
import { canonicalize } from "./context";
import type {
  HarnessHomeLease,
  HarnessHomeOptions,
  LeaseEntry,
} from "./interfaces";

function leasesDirectory(options?: HarnessHomeOptions): string {
  return join(harnessHomeConfigDir(options), "home.leases");
}

/**
 * @description Announce that this server is using a folder
 * @summary A lease file in the config folder, the same idea as the scheduler
 * lease. A change of folder is not applied while another live server holds a
 * lease on a different folder.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeLease>} the lease; release it when the server closes.
 * @function claimHarnessHome
 * @category Home
 */
export async function claimHarnessHome(
  options?: HarnessHomeOptions
): Promise<HarnessHomeLease> {
  const directory = leasesDirectory(options);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const owner = await newLockOwner();
  const home = resolveHarnessHome();
  const file = join(directory, `${owner.token}.json`);
  await writeFile(file, JSON.stringify({ ...owner, home }), { mode: 0o600 });
  return {
    home,
    async release(): Promise<void> {
      await unlink(file).catch(() => undefined);
    },
  };
}

/** Live leases on folders; dead ones are removed. */
export async function liveLeases(
  options?: HarnessHomeOptions
): Promise<LeaseEntry[]> {
  const directory = leasesDirectory(options);
  let names: string[];
  try {
    names = await readdir(directory);
  } catch {
    return [];
  }
  const live: LeaseEntry[] = [];
  for (const name of names) {
    if (!name.endsWith(".json")) continue;
    const file = join(directory, name);
    let text: string;
    try {
      text = await readFile(file, "utf8");
    } catch {
      continue;
    }
    const owner = parseLockOwner(text);
    if (!owner) continue;
    let home: string | undefined;
    try {
      const parsed = JSON.parse(text) as { home?: unknown };
      home = typeof parsed.home === "string" ? parsed.home : undefined;
    } catch {
      continue;
    }
    const state = await ownerState(owner);
    const dead =
      state === "dead" ||
      (state === "unknown" &&
        (await endedBeforeReboot(owner, directory)));
    if (dead) {
      await unlink(file).catch(() => undefined);
      continue;
    }
    if (home) live.push({ home: await canonicalize(home), owner });
  }
  return live;
}
