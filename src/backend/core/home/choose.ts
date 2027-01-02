import { isAbsolute, resolve } from "node:path";
import {
  defaultHarnessHome,
  expandHarnessHomePath,
  harnessHomeConfigDir,
  harnessHomeEnv,
} from "./locations";
import { HarnessHomeError } from "./errors";
import {
  absolute,
  canonicalize,
  folderMissingError,
  homeOf,
  markProtectedPlaces,
  platformOf,
  recordError,
  statKind,
  uniquePaths,
} from "./context";
import { HARNESS_HOME_CONFIG_VERSION } from "./constants";
import {
  readHarnessHomeRecord,
  withRecordLock,
  writeHarnessHomeConfig,
} from "./record";
import { checksOf, validateHarnessHomeTarget } from "./validate";
import { harnessHomeState } from "./state";
import type {
  HarnessHomeOptions,
  HarnessHomeValidationContext,
} from "./interfaces";
import type { HarnessHomeState } from "../../../shared/home";

/**
 * @description Choose the global folder for the next start
 * @summary Validates and stores `{ path }` outside the folder itself under the
 * record lock, with the same rules the start uses: new or empty, or an earlier
 * folder named by the record; not inside a workspace, the server root or the
 * persistence root, and not containing them; not nested with the folder in use,
 * the default, the config folder or another earlier folder; inside the allowed
 * roots; not a protected place. The roots checked are stored with the choice.
 * Never copies now: the next start copies and switches.
 * @param {unknown} input - `{ path }` body of `PUT /harness-home`.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeState>} the state, with `restartRequired: true`.
 * @throws {HarnessHomeError} with a reason code and the HTTP status.
 * @function chooseHarnessHome
 * @category Home
 */
export async function chooseHarnessHome(
  input: unknown,
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  if (harnessHomeEnv(options)) {
    throw new HarnessHomeError(
      "HARNESS_HOME_ENV_READ_ONLY",
      "The global folder is set by the environment variable HARNESS__HOME and cannot be changed here"
    );
  }
  const raw =
    typeof input === "string"
      ? input
      : (input as { path?: unknown } | null)?.path;
  if (typeof raw !== "string" || !raw.trim()) {
    throw new HarnessHomeError("HARNESS_HOME_EMPTY", "Type the folder path");
  }
  const expanded = expandHarnessHomePath(raw.trim(), homeOf(options));
  if (
    !isAbsolute(expanded) ||
    (platformOf(options) === "win32" &&
      !/^[A-Za-z]:[\\/]/.test(expanded) &&
      !expanded.startsWith("\\\\"))
  ) {
    throw new HarnessHomeError(
      "HARNESS_HOME_RELATIVE",
      "Type the full path of the folder"
    );
  }
  const homeDir = homeOf(options);
  const defaultHome = defaultHarnessHome(options);
  const configDir = harnessHomeConfigDir(options);

  return withRecordLock(options, async () => {
    const recordRead = await readHarnessHomeRecord(options);
    if (recordRead.state === "invalid") {
      throw recordError(recordRead.file, recordRead.problem);
    }
    const config = recordRead.state === "ok" ? recordRead.config : undefined;
    const activeRaw = config?.active
      ? absolute(config.active, homeDir)
      : defaultHome;
    const active = await canonicalize(activeRaw);
    if (config?.active && active !== (await canonicalize(defaultHome))) {
      const activeKind = await statKind(active);
      if (activeKind === "dangling") {
        throw folderMissingError(active, "is a dangling symbolic link");
      }
      if (activeKind === "missing" || activeKind === "error") {
        throw folderMissingError(active, "is missing");
      }
      if (activeKind !== "directory") {
        throw folderMissingError(active, "is not a folder");
      }
    }
    const history = uniquePaths(
      await Promise.all(
        (config?.history ?? []).map((entry) =>
          canonicalize(absolute(entry, homeDir))
        )
      )
    );
    if (
      config?.version === 1 &&
      active !== (await canonicalize(defaultHome)) &&
      !history.includes(active)
    ) {
      history.push(active);
    }
    const candidate = await canonicalize(resolve(expanded));
    if (candidate === active) {
      const checks = await checksOf(options);
      await writeHarnessHomeConfig(
        {
          version: HARNESS_HOME_CONFIG_VERSION,
          home: active,
          active,
          ...(history.length ? { history } : {}),
          checks,
        },
        options
      );
      markProtectedPlaces([
        defaultHome,
        configDir,
        active,
        ...history,
      ]);
      return harnessHomeState(options);
    }
    const checks = await checksOf(options);
    const context: HarnessHomeValidationContext = {
      allowedRoots: checks.allowedRoots,
      workspaces: checks.workspaces,
      serverRoot: checks.serverRoot,
      persistenceRoot: checks.persistenceRoot,
      active,
      defaultHome: await canonicalize(defaultHome),
      configDir: await canonicalize(configDir),
      history,
    };
    await validateHarnessHomeTarget(candidate, context, "choice");
    await writeHarnessHomeConfig(
      {
        version: HARNESS_HOME_CONFIG_VERSION,
        home: candidate,
        active,
        ...(history.length ? { history } : {}),
        checks,
      },
      options
    );
    // The pending folder is protected from workspaces created before restart.
    markProtectedPlaces([
      defaultHome,
      configDir,
      active,
      candidate,
      ...history,
    ]);
    return harnessHomeState(options);
  });
}
