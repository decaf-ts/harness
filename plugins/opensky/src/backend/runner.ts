import { controlError } from "@decaf-ts/integrations/control";
import { OPENSKY_PROVIDER_ID } from "../shared/contracts.js";
import type {
  DesktopRunner,
  DesktopRunnerProbe,
  DesktopScreenObservation,
  DesktopWindow,
} from "../shared/contracts.js";

function unavailable(op: string): never {
  throw controlError(
    "CAPABILITY_UNAVAILABLE",
    "OpenSky desktop runner is unavailable",
    { provider: OPENSKY_PROVIDER_ID, op }
  );
}

/**
 * @description Fallback desktop runner used when no local provider is installed.
 * @summary The probe reports the runner as unavailable, and every operation
 * throws a `CAPABILITY_UNAVAILABLE` control error naming the attempted
 * operation.
 * @class UnavailableDesktopRunner
 * @implements {DesktopRunner}
 * @example
 * import { UnavailableDesktopRunner, type DesktopRunner } from "@decaf-ts/harness-opensky";
 *
 * const runner: DesktopRunner = new UnavailableDesktopRunner();
 * void runner.probe().then((probe) => console.log(probe.available)); // false
 * @category OpenSky
 */
export class UnavailableDesktopRunner implements DesktopRunner {

  /**
   * @description Reports that the fallback runner has no desktop capability.
   * @returns {Promise<DesktopRunnerProbe>} an unavailable probe result with
   * `available: false`, `desktopSession: false` and `deployment: "unavailable"`.
   */
  async probe(): Promise<DesktopRunnerProbe> {
    return { available: false, desktopSession: false, deployment: "unavailable" };
  }

  /**
   * @description Fails because the fallback runner cannot list windows.
   * @returns {Promise<DesktopWindow[]>} never resolves; throws
   * `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async listWindows(): Promise<DesktopWindow[]> {
    return unavailable("desktop.window.list");
  }

  /**
   * @description Fails because the fallback runner cannot focus windows.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async focusWindow(): Promise<unknown> {
    return unavailable("desktop.window.focus");
  }

  /**
   * @description Fails because the fallback runner cannot switch windows.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async switchWindow(): Promise<unknown> {
    return unavailable("desktop.window.switch");
  }

  /**
   * @description Fails because the fallback runner cannot open windows.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async openWindow(): Promise<unknown> {
    return unavailable("desktop.window.open");
  }

  /**
   * @description Fails because the fallback runner cannot launch applications.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async openApp(): Promise<unknown> {
    return unavailable("desktop.app.open");
  }

  /**
   * @description Fails because the fallback runner cannot observe the screen.
   * @returns {Promise<DesktopScreenObservation>} never resolves; throws
   * `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async observeScreen(): Promise<DesktopScreenObservation> {
    return unavailable("desktop.screen.observe");
  }

  /**
   * @description Fails because the fallback runner cannot inject input.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async inputBatch(): Promise<unknown> {
    return unavailable("desktop.input.batch");
  }

  /**
   * @description Fails because the fallback runner cannot read controls.
   * @returns {Promise<unknown>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async controlsMap(): Promise<never> {
    return unavailable("desktop.controls.map");
  }

  /**
   * @description Fails because the fallback runner cannot capture media.
   * @param {{action: string}} args - media request; its action names the
   * reported operation.
   * @returns {Promise<never>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async media(args: { action: string }): Promise<never> {
    return unavailable(`desktop.media.${args?.action ?? "capture"}`);
  }

  /**
   * @description Fails because the fallback runner cannot transcribe audio.
   * @returns {Promise<never>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async transcribe(): Promise<never> {
    return unavailable("desktop.voice.transcribe");
  }

  /**
   * @description Fails because the fallback runner cannot run diagnostics.
   * @returns {Promise<never>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async diagnostics(): Promise<never> {
    return unavailable("desktop.diagnostics.check");
  }

  /**
   * @description Fails because the fallback runner cannot describe providers.
   * @returns {Promise<never>} never resolves; throws `CAPABILITY_UNAVAILABLE`.
   * @throws {ControlError} always, with code `CAPABILITY_UNAVAILABLE`.
   */
  async providers(): Promise<never> {
    return unavailable("desktop.providers.describe");
  }
}

/**
 * @description Default desktop runner used when no provider overrides it.
 * @summary Shared {@link UnavailableDesktopRunner} instance; any operation
 * fails with `CAPABILITY_UNAVAILABLE` while its probe reports unavailability.
 * @constant
 * @type {DesktopRunner}
 * @memberOf module:harness-opensky
 * @category OpenSky
 */
export const DEFAULT_DESKTOP_RUNNER: DesktopRunner = new UnavailableDesktopRunner();
