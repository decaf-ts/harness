import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import {
  currentResolvedHarnessHome,
  defaultHarnessHome,
  harnessHomeConfigDir,
  harnessHomeConfigFile,
  harnessHomeEnv,
  type HarnessHomeEnvOptions,
} from "./locations";
import { HarnessHomeError } from "./errors";
import {
  absolute,
  canonicalize,
  canonicalizeSync,
  defaultChecks,
  errorCode,
  errorMessage,
  folderMissingError,
  homeOf,
  recordError,
  statKind,
  unknownActiveError,
  uniquePaths,
} from "./context";
import { parseRecord, readHarnessHomeRecord } from "./record";
import { validateHarnessHomeTarget } from "./validate";
import type {
  ActiveFolderChecks,
  HarnessHomeChecks,
  HarnessHomeConfig,
  HarnessHomeOptions,
  HarnessHomeValidationContext,
  RecordLayout,
} from "./interfaces";
import type { HarnessHomeSource, HarnessHomeState } from "../../../shared/home";

/** Build the validation context from stored checks and the current homes. */
export async function contextFor(
  input: {
    active: string;
    defaultHome: string;
    configDir: string;
    history: readonly string[];
    checks?: HarnessHomeChecks;
  },
  options?: HarnessHomeOptions
): Promise<HarnessHomeValidationContext> {
  const checks = input.checks ?? defaultChecks(options);
  return {
    allowedRoots: checks.allowedRoots,
    workspaces: checks.workspaces,
    serverRoot: checks.serverRoot,
    persistenceRoot: checks.persistenceRoot,
    active: input.active,
    defaultHome: input.defaultHome,
    configDir: input.configDir,
    history: input.history,
  };
}
function resolveState(
  state: Pick<
    HarnessHomeState,
    | "home"
    | "source"
    | "readOnly"
    | "pending"
    | "restartRequired"
    | "error"
    | "errorPath"
    | "setsAsideEarlier"
  >,
  defaultHome: string
): HarnessHomeState {
  return { ...state, defaultHome };
}

/**
 * @description Read the state of the global folder without side effects
 * @summary `home` is the folder in use (resolved at start when known, never
 * only computed from the file); `pending` is the chosen folder when it differs;
 * `error` is a reason code and `errorPath` the file or folder it names.
 * @param {HarnessHomeOptions} [options] - options.
 * @return {Promise<HarnessHomeState>} the state answered by `GET /harness-home`.
 * @function harnessHomeState
 * @category Home
 */
export async function harnessHomeState(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const defaultHome = await canonicalize(defaultHarnessHome(options));
  const iface = harnessHomeEnv(options);
  if (iface) {
    return resolveState(
      {
        home: await canonicalize(iface),
        source: "env",
        readOnly: true,
        pending: null,
        restartRequired: false,
        error: null,
        errorPath: null,
        setsAsideEarlier: false,
      },
      defaultHome
    );
  }
  const record = await readHarnessHomeRecord(options);
  if (record.state === "invalid") {
    const inUse = currentResolvedHarnessHome() ?? defaultHome;
    return resolveState(
      {
        home: inUse,
        source: inUse === defaultHome ? "default" : "choice",
        readOnly: false,
        pending: null,
        restartRequired: false,
        error: "HARNESS_HOME_RECORD_INVALID",
        errorPath: record.file,
        setsAsideEarlier: false,
      },
      defaultHome
    );
  }
  const config = record.state === "ok" ? record.config : undefined;
  const recordedActive = config?.active
    ? await canonicalize(absolute(config.active, homeDir))
    : undefined;
  const active = recordedActive ?? defaultHome;
  const desired = config?.home
    ? await canonicalize(absolute(config.home, homeDir))
    : active;
  const resolved = currentResolvedHarnessHome();
  const inUse = resolved ?? active;
  const pending =
    desired && resolve(desired) !== resolve(inUse) ? desired : null;
  const history = await Promise.all(
    (config?.history ?? []).map((entry) =>
      canonicalize(absolute(entry, homeDir))
    )
  );
  const source: HarnessHomeSource =
    resolve(inUse) === resolve(defaultHome) ? "default" : "choice";
  return resolveState(
    {
      home: inUse,
      source,
      readOnly: false,
      pending,
      restartRequired: pending !== null,
      error: config?.lastError?.code ?? null,
      errorPath: config?.lastError?.path ?? null,
      setsAsideEarlier:
        pending !== null &&
        history.includes(await canonicalize(pending)),
    },
    defaultHome
  );
}
/**
 * @description Read the folder in use from the record, without copying or writing
 * @summary For read-only callers such as `harness config`: `HARNESS__HOME`
 * wins; else the record is read and validated like the start does (record
 * shape and version, recorded folder present, known active folder) and its
 * active folder is answered; else the default. Nothing is created, copied or
 * written, and the process-wide resolved folder is not changed.
 * @param {HarnessHomeEnvOptions} [options] - environment overrides.
 * @return {string} the absolute folder in use.
 * @function resolveHarnessHomeForRead
 * @category Home
 */
export function resolveHarnessHomeForRead(
  options?: HarnessHomeEnvOptions
): string {
  const iface = harnessHomeEnv(options);
  if (iface) return canonicalizeSync(iface);
  const homeDir = homeOf(options);
  const defaultHome = defaultHarnessHome(options);
  const file = harnessHomeConfigFile(options);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch (error: unknown) {
    if (errorCode(error) === "ENOENT") return resolve(defaultHome);
    throw recordError(file, `cannot read it: ${errorMessage(error)}`);
  }
  let config: HarnessHomeConfig;
  try {
    config = parseRecord(raw);
  } catch (error: unknown) {
    throw recordError(file, errorMessage(error));
  }
  const defaultCanonical = canonicalizeSync(defaultHome);
  const active = config.active
    ? canonicalizeSync(absolute(config.active, homeDir))
    : defaultCanonical;
  const history = uniquePaths(
    (config.history ?? []).map((entry) =>
      canonicalizeSync(absolute(entry, homeDir))
    )
  );
  if (
    config.version === 1 &&
    active !== defaultCanonical &&
    !history.includes(active)
  ) {
    history.push(active);
  }
  if (active !== defaultCanonical) {
    if (!history.includes(active)) throw unknownActiveError(file, active);
    let kind: "missing" | "directory" | "other" | "error";
    try {
      kind = statSync(active).isDirectory() ? "directory" : "other";
    } catch (error: unknown) {
      kind = errorCode(error) === "ENOENT" ? "missing" : "error";
    }
    if (kind === "missing" || kind === "error") {
      throw folderMissingError(active, "is missing");
    }
    if (kind === "other") throw folderMissingError(active, "is not a folder");
  }
  return active;
}
/** Check that the active folder exists (only the default may be missing). */
export async function assertActiveFolderExists(
  active: string,
  defaultCanonical: string
): Promise<void> {
  const kind = await statKind(active);
  if (kind === "dangling") {
    throw folderMissingError(active, "is a dangling symbolic link");
  }
  if (kind === "missing" && active !== defaultCanonical) {
    throw folderMissingError(active, "is missing");
  }
  if (kind === "error") {
    throw new HarnessHomeError(
      "HARNESS_HOME_FOLDER_MISSING",
      `The harness folder "${active}" cannot be read. ` +
        "Mount or restore that folder, or start the harness with HARNESS__HOME set to the folder to use."
    );
  }
  if (kind === "other") {
    throw folderMissingError(active, "is not a folder");
  }
}
/** One function for every path that ends in using a folder: all checks. */
export async function assertUsableFolder(
  folder: string,
  checks: ActiveFolderChecks
): Promise<void> {
  if (folder !== checks.defaultCanonical && !checks.history.includes(folder)) {
    throw unknownActiveError(checks.file, folder);
  }
  if (folder !== checks.defaultCanonical) {
    await validateHarnessHomeTarget(folder, checks.context, "active");
  }
}
export async function layoutOfRecord(
  config: HarnessHomeConfig | undefined,
  options: HarnessHomeOptions | undefined,
  homeDir: string,
  defaultHome: string
): Promise<RecordLayout> {
  const defaultCanonical = await canonicalize(defaultHome);
  const configDirCanonical = await canonicalize(harnessHomeConfigDir(options));
  const activeRaw = config?.active
    ? absolute(config.active, homeDir)
    : defaultHome;
  const desiredRaw = config?.home ? absolute(config.home, homeDir) : activeRaw;
  const active = await canonicalize(activeRaw);
  const desired = await canonicalize(desiredRaw);
  const history = uniquePaths(
    await Promise.all(
      (config?.history ?? []).map((entry) =>
        canonicalize(absolute(entry, homeDir))
      )
    )
  );
  // Version 1 records had no history: their recorded active folder is one
  // this record knows.
  if (
    config?.version === 1 &&
    active !== defaultCanonical &&
    !history.includes(active)
  ) {
    history.push(active);
  }
  return {
    defaultCanonical,
    configDirCanonical,
    active,
    desired,
    history,
    checks: config?.checks ?? defaultChecks(options),
  };
}
