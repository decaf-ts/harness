import { existsSync } from "node:fs";
import { lstat, mkdir, readdir, rename, rm, rmdir } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  defaultHarnessHome,
  harnessHomeConfigDir,
  harnessHomeConfigFile,
  harnessHomeEnv,
  setResolvedHarnessHome,
} from "./locations";
import { HarnessHomeError } from "./errors";
import {
  absolute,
  canonicalize,
  errorMessage,
  existsDirectory,
  folderMissingError,
  homeOf,
  markProtectedPlaces,
  recordError,
  statKind,
  uniquePaths,
} from "./context";
import { HARNESS_HOME_CONFIG_VERSION } from "./constants";
import {
  readHarnessHomeRecord,
  recordFailure,
  withRecordLock,
  writeHarnessHomeConfig,
} from "./record";
import { liveLeases } from "./lease";
import { validateHarnessHomeTarget } from "./validate";
import {
  assertActiveFolderExists,
  assertUsableFolder,
  contextFor,
  harnessHomeState,
  layoutOfRecord,
} from "./state";
import {
  copyIntoStaging,
  isRecordedStaging,
  stagingPathFor,
} from "./copy";
import type {
  HarnessHomeConfig,
  HarnessHomeOptions,
  HarnessHomeValidationContext,
} from "./interfaces";
import type { HarnessHomeReason, HarnessHomeState } from "../../../shared/home";

/**
 * @description Resolve and apply the global folder at server start
 * @summary Under one exclusive lock beside `home.json`: environment wins (the
 * folder is created when missing and stops only when it cannot be created or
 * is not a folder), else the record is read again; an absent record is the
 * normal first run; an unusable record or a missing recorded folder stops the
 * start with a clear error naming the file or folder and the two ways out.
 * A steady-state record is read without a lock and works with a read-only
 * config folder. A pending choice is validated with the rules stored at the
 * choice, checked against live server leases, copied and verified into a
 * staging folder whose path is written in the record, recorded ready, and
 * switched. Every path that ends in using a folder runs the same guards
 * (history, default or active, and the target guards). Only then is the new
 * folder used. A copy failure keeps the old folder in use and records the
 * reason code. An earlier folder named by the record may be chosen again: its
 * old content is renamed beside it as `<folder>.previous-<date>` first.
 * @param {HarnessHomeOptions} [options] - test seams and environment overrides.
 * @return {Promise<HarnessHomeState>} the state after the resolution.
 * @function resolveHarnessHomeAtStart
 * @category Home
 */
export async function resolveHarnessHomeAtStart(
  options?: HarnessHomeOptions
): Promise<HarnessHomeState> {
  const homeDir = homeOf(options);
  const file = harnessHomeConfigFile(options);
  const defaultHome = defaultHarnessHome(options);
  const configDir = harnessHomeConfigDir(options);
  const iface = harnessHomeEnv(options);
  if (iface) {
    let kind = await statKind(iface);
    if (kind === "dangling") {
      throw folderMissingError(iface, "is a dangling symbolic link", true);
    }
    if (kind === "other") {
      throw folderMissingError(iface, "is not a folder", true);
    }
    if (kind !== "directory") {
      try {
        await mkdir(iface, { recursive: true, mode: 0o700 });
        kind = await statKind(iface);
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_FOLDER_MISSING",
          `HARNESS__HOME points to "${iface}", which cannot be created: ${errorMessage(error)}. ` +
            "Choose a folder that can be created and written for HARNESS__HOME, or unset it to use the stored folder."
        );
      }
    }
    if (kind === "dangling") {
      throw folderMissingError(iface, "is a dangling symbolic link", true);
    }
    if (kind === "other") {
      throw folderMissingError(iface, "is not a folder", true);
    }
    if (kind !== "directory") {
      throw new HarnessHomeError(
        "HARNESS_HOME_FOLDER_MISSING",
        `HARNESS__HOME points to "${iface}", which cannot be read. ` +
          "Choose a readable folder for HARNESS__HOME, or unset it to use the stored folder."
      );
    }
    const record = await readHarnessHomeRecord(options);
    const history =
      record.state === "ok" ? record.config.history ?? [] : [];
    const resolvedIface = await canonicalize(iface);
    const defaultCanonical = await canonicalize(defaultHome);
    const configDirCanonical = await canonicalize(configDir);
    markProtectedPlaces([
      defaultCanonical,
      configDirCanonical,
      resolvedIface,
      ...(await Promise.all(
        history.map((entry) =>
          canonicalize(absolute(entry, homeDir))
        )
      )),
    ]);
    setResolvedHarnessHome(resolvedIface);
    return harnessHomeState(options);
  }

  // No record is the normal first run: nothing to copy, nothing to write, no
  // lock beside a record that does not exist yet.
  const preflight = await readHarnessHomeRecord(options);
  if (preflight.state === "invalid") {
    throw recordError(preflight.file, preflight.problem);
  }
  if (preflight.state === "absent") {
    const defaultKind = await statKind(defaultHome);
    if (defaultKind === "dangling") {
      throw folderMissingError(defaultHome, "is a dangling symbolic link");
    }
    if (defaultKind === "other") {
      throw folderMissingError(defaultHome, "is not a folder");
    }
    const defaultCanonical = await canonicalize(defaultHome);
    const configDirCanonical = await canonicalize(configDir);
    markProtectedPlaces([defaultCanonical, configDirCanonical]);
    setResolvedHarnessHome(defaultCanonical);
    return harnessHomeState(options);
  }

  // A steady-state record has nothing to write: read it without a lock, so a
  // read-only config folder does not stop the start.
  const preflightLayout = await layoutOfRecord(
    preflight.config,
    options,
    homeDir,
    defaultHome
  );
  const steady =
    preflight.config.version === HARNESS_HOME_CONFIG_VERSION &&
    typeof preflight.config.home === "string" &&
    typeof preflight.config.active === "string" &&
    preflightLayout.active === preflightLayout.desired &&
    !preflight.config.staging &&
    !preflight.config.lastError;
  if (steady) {
    await assertActiveFolderExists(
      preflightLayout.active,
      preflightLayout.defaultCanonical
    );
    const context = await contextFor(
      {
        active: preflightLayout.active,
        defaultHome: preflightLayout.defaultCanonical,
        configDir: preflightLayout.configDirCanonical,
        history: preflightLayout.history,
        checks: preflight.config.checks,
      },
      options
    );
    await assertUsableFolder(preflightLayout.active, {
      file,
      defaultCanonical: preflightLayout.defaultCanonical,
      history: preflightLayout.history,
      context,
    });
    markProtectedPlaces([
      preflightLayout.defaultCanonical,
      preflightLayout.configDirCanonical,
      preflightLayout.active,
      preflightLayout.desired,
      ...preflightLayout.history,
    ]);
    setResolvedHarnessHome(preflightLayout.active);
    return harnessHomeState(options);
  }

  return withRecordLock(options, async () => {
    const recordRead = await readHarnessHomeRecord(options);
    if (recordRead.state === "invalid") {
      throw recordError(recordRead.file, recordRead.problem);
    }
    const config = recordRead.state === "ok" ? recordRead.config : undefined;
    if (config && config.version > HARNESS_HOME_CONFIG_VERSION) {
      throw recordError(file, "the record has a newer version");
    }
    const layout = await layoutOfRecord(config, options, homeDir, defaultHome);
    const defaultCanonical = layout.defaultCanonical;
    const configDirCanonical = layout.configDirCanonical;
    const active = layout.active;
    const desired = layout.desired;
    let history = layout.history;
    const checks = layout.checks;
    const placeList = (extra: readonly string[] = []): string[] =>
      uniquePaths([
        defaultCanonical,
        configDirCanonical,
        active,
        desired,
        ...history,
        ...extra,
      ]);
    markProtectedPlaces(placeList());

    await assertActiveFolderExists(active, defaultCanonical);
    const context = await contextFor(
      {
        active,
        defaultHome: defaultCanonical,
        configDir: configDirCanonical,
        history,
        checks: config?.checks,
      },
      options
    );
    const checksFor = (list: readonly string[], ctx: HarnessHomeValidationContext) => ({
      file,
      defaultCanonical,
      history: list,
      context: ctx,
    });
    const finishOn = async (
      folder: string,
      places: readonly string[]
    ): Promise<HarnessHomeState> => {
      markProtectedPlaces(places);
      setResolvedHarnessHome(folder);
      return harnessHomeState(options);
    };
    const clearRecordedStaging = async (
      target: string,
      staging: string
    ): Promise<void> => {
      if (isRecordedStaging(staging, target)) {
        await rm(resolve(staging), {
          recursive: true,
          force: true,
        }).catch(() => undefined);
      } else {
        options?.warn?.(
          `Ignored a recorded staging folder that is not a staging folder of "${target}": ${staging}`
        );
      }
    };

    const finalRecord = (
      nextHome: string,
      nextActive: string,
      extra: Partial<HarnessHomeConfig> = {}
    ): HarnessHomeConfig => ({
      version: HARNESS_HOME_CONFIG_VERSION,
      home: nextHome,
      active: nextActive,
      ...(history.length ? { history } : {}),
      checks,
      ...extra,
    });

    // A start stopped after the ready record and before (or after) the rename:
    // finish the switch or clean the staging folder of that record. The folder
    // passes the same guards before anything is renamed or removed.
    if (
      config &&
      config.staging &&
      active === desired &&
      config.home &&
      (await canonicalize(absolute(config.home, homeDir))) === desired
    ) {
      await assertUsableFolder(desired, checksFor(history, context));
      if (isRecordedStaging(config.staging, desired)) {
        const staging = resolve(config.staging);
        if (!(await existsDirectory(desired)) && (await existsDirectory(staging))) {
          await mkdir(dirname(desired), { recursive: true, mode: 0o700 });
          await rename(staging, desired);
        } else if (await existsDirectory(staging)) {
          await rm(staging, { recursive: true, force: true }).catch(() => undefined);
        }
      }
      if (!(await existsDirectory(desired))) {
        throw folderMissingError(desired, "is missing");
      }
      history = uniquePaths([...history, desired]);
      if (config.staging || config.version !== HARNESS_HOME_CONFIG_VERSION || config.lastError) {
        await writeHarnessHomeConfig(finalRecord(desired, desired), options).catch(
          (error: unknown) =>
            options?.warn?.(
              `Could not finish the folder record at "${file}": ${errorMessage(error)}`
            )
        );
      }
      return finishOn(desired, placeList());
    }

    if (active === desired) {
      await assertUsableFolder(active, checksFor(history, context));
      let stagingCleared = false;
      if (config?.staging) {
        await clearRecordedStaging(desired, config.staging);
        stagingCleared = true;
      }
      // The stored active folder is kept; only bookkeeping fields are cleaned.
      if (
        config &&
        (config.version !== HARNESS_HOME_CONFIG_VERSION ||
          config.home !== desired ||
          stagingCleared ||
          config.lastError)
      ) {
        await writeHarnessHomeConfig(finalRecord(desired, active), options).catch(
          (error: unknown) =>
            options?.warn?.(
              `Could not clean the folder record at "${file}": ${errorMessage(error)}`
            )
        );
      }
      return finishOn(active, placeList());
    }

    // Migration to a new desired folder.
    await assertUsableFolder(active, checksFor(history, context));
    history = uniquePaths([...history, active]);
    let stagingCleared = false;
    const fail = async (
      reason: HarnessHomeReason,
      path: string,
      expectedActive: string = active
    ): Promise<HarnessHomeState> => {
      const next: HarnessHomeConfig = {
        version: HARNESS_HOME_CONFIG_VERSION,
        home: desired,
        active,
        ...(history.length ? { history } : {}),
        checks,
        ...(config?.staging && !stagingCleared
          ? { staging: config.staging }
          : {}),
        lastError: { code: reason, path, at: Date.now() },
      };
      await recordFailure(options, next, expectedActive, file);
      markProtectedPlaces(placeList());
      setResolvedHarnessHome(active);
      return harnessHomeState(options);
    };

    // Only a live server using the folder being left blocks the switch.
    const leases = await liveLeases(options);
    if (leases.some((lease) => lease.home === active)) {
      return fail("HARNESS_HOME_IN_USE", active);
    }

    // An earlier folder named by the record may be chosen again; its content
    // is set aside beside it first, never deleted.
    let setAside: string | undefined;
    if (history.includes(desired) && (await existsDirectory(desired))) {
      const stamp = new Date()
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d+Z$/, "Z");
      let candidate = `${desired}.previous-${stamp}`;
      let counter = 2;
      while (existsSync(candidate)) {
        candidate = `${desired}.previous-${stamp}-${counter}`;
        counter += 1;
      }
      setAside = candidate;
      history = uniquePaths([...history, setAside]);
    }

    let staging: string | undefined;
    let readyRecord = false;
    try {
      await validateHarnessHomeTarget(desired, context, "choice");
      if (config?.staging) {
        await clearRecordedStaging(desired, config.staging);
        stagingCleared = true;
      }

      staging = stagingPathFor(desired);
      // The staging path is in the record before the copy starts, so a killed
      // start leaves it for the next one to remove.
      try {
        await writeHarnessHomeConfig(
          {
            version: HARNESS_HOME_CONFIG_VERSION,
            home: desired,
            active,
            staging,
            ...(history.length ? { history } : {}),
            checks,
          },
          options
        );
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_COPY_FAILED",
          `Could not record the copy of "${desired}": ${errorMessage(error)}`
        );
      }
      if (setAside) {
        await rename(desired, setAside).catch((error: unknown) => {
          throw new HarnessHomeError(
            "HARNESS_HOME_COPY_FAILED",
            `Could not set aside "${desired}" as "${setAside}": ${errorMessage(error)}`
          );
        });
        markProtectedPlaces(placeList([setAside]));
      }
      await copyIntoStaging(active, desired, staging, options);
      const finalHistory = uniquePaths([...history, desired]);
      // The folder about to be used passes the same guards before the ready
      // record and the switch.
      await assertUsableFolder(
        desired,
        checksFor(finalHistory, { ...context, history: finalHistory })
      );
      // Copy, verify, record ready, switch: the record names the new folder
      // before the rename makes it the folder in use.
      try {
        await writeHarnessHomeConfig(
          {
            version: HARNESS_HOME_CONFIG_VERSION,
            home: desired,
            active: desired,
            staging,
            ...(finalHistory.length ? { history: finalHistory } : {}),
            checks,
          },
          options
        );
        readyRecord = true;
      } catch (error: unknown) {
        throw new HarnessHomeError(
          "HARNESS_HOME_COPY_FAILED",
          `Could not record the ready copy of "${desired}": ${errorMessage(error)}`
        );
      }
      if (existsSync(desired)) {
        const info = await lstat(desired);
        if (!info.isDirectory() || (await readdir(desired)).length > 0) {
          throw new HarnessHomeError(
            "HARNESS_HOME_NOT_EMPTY",
            `"${desired}" is not empty; choose a new or empty folder`
          );
        }
        await rmdir(desired);
      }
      await rename(staging, desired);
    } catch (error: unknown) {
      options?.warn?.(
        `Could not switch the harness home to "${desired}": ${errorMessage(error)}`
      );
      if (staging) {
        await rm(staging, { recursive: true, force: true }).catch(() => undefined);
      }
      // The failure record must not overwrite a record whose active folder
      // was changed by someone else; the lock makes that a safety net.
      if (!readyRecord) {
        const current = await readHarnessHomeRecord(options);
        if (
          current.state === "ok" &&
          current.config.active &&
          (await canonicalize(absolute(current.config.active, homeDir))) === desired
        ) {
          options?.warn?.(
            `Left the folder record at "${file}" naming the newer active folder "${desired}"`
          );
          markProtectedPlaces(placeList());
          setResolvedHarnessHome(desired);
          return harnessHomeState(options);
        }
      }
      if (error instanceof HarnessHomeError) {
        return fail(
          error.reason,
          desired,
          readyRecord ? desired : active
        );
      }
      return fail(
        "HARNESS_HOME_COPY_FAILED",
        desired,
        readyRecord ? desired : active
      );
    }

    const finalHistory = uniquePaths([...history, desired]);
    try {
      await options?.afterSwitch?.();
      await writeHarnessHomeConfig(
        {
          version: HARNESS_HOME_CONFIG_VERSION,
          home: desired,
          active: desired,
          ...(finalHistory.length ? { history: finalHistory } : {}),
          checks,
        },
        options
      );
    } catch (error: unknown) {
      // The ready record already names the new folder; the stale staging field
      // is cleaned by the next start.
      options?.warn?.(
        `Copied the harness home to "${desired}" but could not finish its record at "${file}": ${errorMessage(error)}`
      );
    }
    return finishOn(desired, placeList());
  });
}
