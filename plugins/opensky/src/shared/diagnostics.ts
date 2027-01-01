import type { DesktopDiagnosticRow } from "./contracts.js";
import { spoken } from "./language.js";

/**
 * @description Classifies a spoken desktop diagnostic command.
 * @summary Recognizes `use this window` and `check my computer`, returning
 * `invalid` when such a phrase carries extra trailing text.
 * @param {string} input - raw spoken text.
 * @returns {"window"|"check"|"invalid"|undefined} command kind, or `undefined`
 * when not a diagnostic command.
 * @function desktopCommand
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function desktopCommand(
  input: string
): "window" | "check" | "invalid" | undefined {
  const line = spoken(input).trim();
  if (line === "use this window") return "window";
  if (line === "check my computer") return "check";
  if (/^(?:use this window|check my computer)\b/.test(line)) return "invalid";
  return undefined;
}

/**
 * @description Permission readiness state displayed for a desktop capability.
 * @typedef {"ready"|"test"|"allow"|"settings"|"help"|"restricted"} OpenSkyPermissionState
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export type OpenSkyPermissionState =
  | "ready"
  | "test"
  | "allow"
  | "settings"
  | "help"
  | "restricted";

/**
 * @description Probe callbacks used by {@link computerCheck}.
 * @summary Supplies permission states and optional async checks for screen
 * capture, display geometry, focus, pointer, speech and button names.
 * @interface DesktopPermissionProbes
 * @property {string} [platform] - platform identifier; defaults to
 * `process.platform`.
 * @property {object} permissions - permission states for input, screen and mic.
 * @property {boolean} [restricted] - true when only one window is in use, so
 * screen capture is skipped.
 * @property {function(): Promise<unknown>} [capture] - screen capture probe.
 * @property {function(): Promise<object>} [display] - display geometry probe.
 * @property {function(): Promise<unknown>} [focus] - keyboard focus probe.
 * @property {function(): Promise<{x: number, y: number}>} [pointer] - pointer
 * position probe.
 * @property {"off"|"local"|"remote"} [voice] - configured voice mode.
 * @property {function(): Promise<unknown>} [speech] - local speech probe.
 * @property {function(): Promise<unknown>|boolean} [names] - button-name probe.
 * @property {AbortSignal} [signal] - cancellation signal checked around each
 * probe.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopPermissionProbes {
  platform?: string;
  permissions: {
    input?: OpenSkyPermissionState | string;
    screen?: OpenSkyPermissionState | string;
    mic?: OpenSkyPermissionState | string;
  };
  restricted?: boolean;
  capture?: () => Promise<unknown>;
  display?: () => Promise<{ bounds?: { x: number; y: number; width: number; height: number }; scaleFactor?: number } | undefined>;
  focus?: () => Promise<unknown>;
  pointer?: () => Promise<{ x: number; y: number } | undefined>;
  voice?: "off" | "local" | "remote";
  speech?: () => Promise<unknown>;
  names?: (() => Promise<unknown>) | boolean;
  signal?: AbortSignal;
}

function available(value: unknown): boolean {
  return value === "ready" || value === "test";
}

/**
 * @description Runs the desktop diagnostic checks and returns displayable rows.
 * @summary Probes screen capture, display geometry, keyboard focus, pointer
 * position, optional button names and voice readiness. Each probe failure is
 * caught and reported as a failed row; an aborted signal throws.
 * @param {DesktopPermissionProbes} probes - permission states and probe
 * callbacks.
 * @returns {Promise<DesktopDiagnosticRow[]>} ordered diagnostic rows with
 * `ok`, detail and optional `skipped` flags.
 * @throws {Error} when `probes.signal` is already aborted between probes.
 * @function computerCheck
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export async function computerCheck(
  probes: DesktopPermissionProbes
): Promise<DesktopDiagnosticRow[]> {
  const platform = probes.platform ?? process.platform;
  const permissions = probes.permissions ?? {};
  const rows: DesktopDiagnosticRow[] = [];
  async function probe<T>(read?: () => Promise<T>): Promise<T | undefined> {
    probes.signal?.throwIfAborted();
    let result: T | undefined;
    try {
      result = read ? await read() : undefined;
    } catch {
      result = undefined;
    }
    probes.signal?.throwIfAborted();
    return result;
  }
  function add(name: string, ok: unknown, yes: string | null, no: string | null): void {
    rows.push({ name, ok: Boolean(ok), detail: ok ? yes : no });
  }
  const restricted = probes.restricted === true;
  const screen =
    !restricted && available(permissions.screen) && (await probe(probes.capture));
  add(
    "Screen capture",
    screen,
    "The test picture was discarded.",
    restricted
      ? "One window only is on. Screen test skipped."
      : platform === "win32"
        ? "Opensky couldn’t see the screen. Check screen capture in Windows Settings."
        : platform === "linux" && available(permissions.screen)
          ? "Opensky couldn’t see the screen."
          : "Turn on screen access and reopen Opensky."
  );
  if (restricted) rows[0].skipped = true;
  const monitor = await probe(probes.display);
  const { x, y, width, height } = monitor?.bounds ?? {};
  const scale = monitor?.scaleFactor;
  const valid =
    [x, y, width, height, scale].every(
      (value) => typeof value === "number" && Number.isFinite(value)
    ) &&
    (width as number) > 0 &&
    (height as number) > 0 &&
    (scale as number) > 0;
  add(
    "Display",
    valid,
    `${width} × ${height} · ${Math.round((scale as number) * 100)}%`,
    "Check your display selection in More."
  );
  const focus = await probe(probes.focus);
  add(
    "Keyboard focus",
    available(permissions.input) && focus,
    "The active window was identified.",
    !focus && available(permissions.input)
      ? "This desktop can’t report keyboard focus."
      : "Check input access and focus a window."
  );
  if (!focus && available(permissions.input)) rows.at(-1)!.skipped = true;
  const point = await probe(probes.pointer);
  add(
    "Pointer",
    valid &&
      point &&
      Number.isFinite(point.x) &&
      Number.isFinite(point.y) &&
      point.x >= (x as number) &&
      point.x < (x as number) + (width as number) &&
      point.y >= (y as number) &&
      point.y < (y as number) + (height as number),
    "Position checked without clicking.",
    "Move the pointer onto the selected display."
  );
  if (probes.names) {
    const names =
      typeof probes.names === "function"
        ? await probe(probes.names)
        : probes.names;
    add(
      "Button names",
      names,
      "Opensky can number buttons.",
      "Install at-spi2-core, python3-dbus and python3-xlib."
    );
  }
  if (probes.voice === "off") {
    add("Voice", true, "Voice is off.", null);
  } else if (!available(permissions.mic)) {
    add("Voice", false, null, "Check microphone access.");
  } else if (probes.voice === "remote") {
    add("Voice", true, "Online voice was not tested.", null);
  } else {
    add(
      "Voice",
      await probe(probes.speech),
      "Local speech is ready.",
      "Check local speech setup."
    );
  }
  if (
    probes.voice === "off" ||
    (probes.voice === "remote" && available(permissions.mic))
  ) {
    rows.at(-1)!.skipped = true;
  }
  return rows;
}

/**
 * @description Environment inputs used by {@link permissionPolicy}.
 * @interface DesktopPermissionEnvironment
 * @property {string} [platform] - platform identifier; defaults to
 * `process.platform`.
 * @property {Record<string, string|undefined>} [env] - environment map for
 * Wayland/Hyprland detection.
 * @property {function(string): boolean} [hasCommand] - checks tool availability.
 * @property {boolean} [gnome] - whether the desktop is GNOME.
 * @property {Record<string, string>} [macPermissions] - macOS permission hints.
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export interface DesktopPermissionEnvironment {
  platform?: string;
  env?: Record<string, string | undefined>;
  hasCommand?: (file: string) => boolean;
  gnome?: boolean;
  macPermissions?: Record<string, string>;
}

/**
 * @description Computes platform permission guidance for desktop control.
 * @summary Returns input/screen/mic permission states plus human-readable
 * detail for macOS, Windows, GNOME, Hyprland and X11 session policy.
 * @param {DesktopPermissionEnvironment} [options={}] - platform and tool
 * environment.
 * @returns {object} permission states, detail text and optional screen detail.
 * @function permissionPolicy
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export function permissionPolicy(
  options: DesktopPermissionEnvironment = {}
): {
  input: OpenSkyPermissionState;
  screen: OpenSkyPermissionState;
  mic: OpenSkyPermissionState;
  detail: string;
  screenDetail?: string | null;
} {
  const platform = options.platform ?? process.platform;
  const env = options.env ?? process.env;
  const hypr = Boolean(env.HYPRLAND_INSTANCE_SIGNATURE);
  if (platform === "darwin") {
    return {
      input: "allow",
      screen: "allow",
      mic: "allow",
      detail: "Allow Accessibility to click and type.",
    };
  }
  if (platform === "win32") {
    return {
      input: "ready",
      screen: "test",
      mic: "test",
      detail: "Standard apps only. Windows protects elevated windows.",
    };
  }
  if (options.gnome) {
    const python = options.hasCommand?.("python3") ?? false;
    return {
      input: python ? "test" : "help",
      screen: python ? "test" : "help",
      mic: "test",
      detail: python
        ? "Choose a display and turn on “Allow Remote Interaction”."
        : "Install python3 and recheck.",
      screenDetail: "Uses the same GNOME permission as desktop control.",
    };
  }
  const required = hypr ? ["hyprctl", "wtype", "wlrctl"] : ["xdotool"];
  const missing = required.filter(
    (bin) => !(options.hasCommand?.(bin) ?? false)
  );
  const unsupported = Boolean(env.WAYLAND_DISPLAY) && !hypr;
  return {
    input: unsupported || missing.length ? "help" : "ready",
    screen: hypr && !options.hasCommand?.("grim") ? "help" : "test",
    mic: "test",
    detail: unsupported
      ? "Use GNOME, Hyprland or an X11 session."
      : missing.length
        ? "Install " + missing.join(", ") + " and recheck."
        : hypr
          ? "Hyprland tools found. Use one display."
          : "X11 input via xdotool.",
    screenDetail:
      hypr && !options.hasCommand?.("grim")
        ? "Install grim to capture your display."
        : null,
  };
}
