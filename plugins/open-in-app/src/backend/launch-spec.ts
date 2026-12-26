/**
 * @module harness-open-in-app/backend/launch-spec
 * @description Launch argv builder from a discovered machine entry.
 * @summary Builds the command and argument vector for a discovered application
 * and workspace folder without a shell: Linux expands the desktop entry
 * `Exec=` field codes and wraps `Terminal=true` entries in the discovered
 * terminal emulator; macOS runs `open -a <bundle>`; Windows runs the discovered
 * executable with the folder as its argument.
 */
import type { DiscoveredApp } from "./discovery.js";
import { expandDesktopExec } from "./linux.desktop.js";
import { OpenInAppLaunchError } from "../shared/errors.js";

/** Command and argument vector to spawn. */
export interface LaunchSpec {
  /** Executable to spawn. */
  readonly command: string;
  /** Arguments passed verbatim (no shell parsing). */
  readonly args: string[];
}

/** Options for {@link buildLaunchSpec}. */
export interface BuildLaunchSpecOptions {
  /** Discovered terminal emulator used to wrap a `Terminal=true` entry. */
  readonly terminal?: DiscoveredApp | null;
  /**
   * File or directory opened instead of the workspace folder: substituted
   * for `%f`/`%F`/`%u`/`%U` and appended when the entry has no file code.
   */
  readonly targetPath?: string;
}

/**
 * @description Build the launch command for a discovered application
 * @summary Uses the same launch data the desktop uses. When `targetPath` is
 * set (the launch-path route), the file's absolute path replaces
 * `%f`/`%F`/`%u`/`%U` and is passed to macOS and Windows entries instead of
 * the workspace folder; the workspace folder still names the working
 * directory where the caller spawns it. Invalid or incomplete machine entries
 * and a missing terminal emulator for a `Terminal=true` entry raise an
 * {@link OpenInAppLaunchError} naming the application and reason.
 * @param {DiscoveredApp} app - discovered application to launch.
 * @param {string} workspacePath - workspace folder passed to the application.
 * @param {BuildLaunchSpecOptions} [options={}] - terminal emulator for wrapping and target path.
 * @return {LaunchSpec} the command and argv.
 * @throws {OpenInAppLaunchError} when the entry cannot produce a launch command.
 * @function buildLaunchSpec
 */
export function buildLaunchSpec(
  app: DiscoveredApp,
  workspacePath: string,
  options: BuildLaunchSpecOptions = {}
): LaunchSpec {
  const launch = app.launch;
  const filePath = options.targetPath ?? workspacePath;
  if (launch.kind === "macos-bundle") {
    return {
      command: "open",
      args: ["-a", launch.bundlePath, filePath],
    };
  }
  if (launch.kind === "windows-exe") {
    return { command: launch.executable, args: [filePath] };
  }
  const argv = expandDesktopExec(launch.exec, {
    workspacePath: filePath,
    name: app.name,
    desktopPath: launch.desktopPath,
  });
  if (!argv.length) {
    throw new OpenInAppLaunchError(
      `Failed to launch ${app.name}: the desktop entry has no Exec command`
    );
  }
  if (launch.terminal) {
    const terminal = options.terminal;
    if (!terminal || terminal.launch.kind !== "linux-desktop") {
      throw new OpenInAppLaunchError(
        `Failed to launch ${app.name}: no terminal emulator is installed`
      );
    }
    const terminalArgv = expandDesktopExec(terminal.launch.exec, {
      workspacePath,
      name: terminal.name,
      desktopPath: terminal.launch.desktopPath,
      appendPath: false,
    });
    if (!terminalArgv.length) {
      throw new OpenInAppLaunchError(
        `Failed to launch ${app.name}: the discovered terminal emulator has no Exec command`
      );
    }
    return {
      command: terminalArgv[0],
      args: [...terminalArgv.slice(1), "-e", ...argv],
    };
  }
  return { command: argv[0], args: argv.slice(1) };
}
