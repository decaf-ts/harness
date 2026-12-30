/**
 * @module harness/core/context/remote-access
 * @description The one owner of how much an admitted remote device may do.
 */
import "reflect-metadata";
import { Service, service } from "@decaf-ts/core";
import { HarnessError } from "../../../shared/errors";
import {
  REMOTE_ACCESSES,
  remoteAccessOf,
  type RemoteAccess,
} from "../../../shared/remote/access";

/** Decaf service key of the remote access decision owner. */
export const REMOTE_ACCESS_SERVICE_KEY = "harness-remote-access";

/** Highest permission preset rank a device may use in the limited choice (`auto`). */
export const LIMITED_DEVICE_MAX_RANK = 3;

/** Highest permission preset rank a device may use in the full choice (`danger-full-access`). */
export const FULL_DEVICE_MAX_RANK = 4;

/**
 * Highest permission preset rank devices may use right now.
 * @summary `3` under the limited choice and `4` under the full choice; a live
 * binding so every guard that asks it follows the one owner's decision.
 */
export let DEVICE_MAX_RANK = LIMITED_DEVICE_MAX_RANK;

/**
 * @description Owner of the remote device access decision
 * @summary The access for devices, `full` or `limited`, is read once into this
 * service where the remote plugin loads or saves its settings; every guard
 * asks this owner. Changing the choice takes effect at once, open connections
 * included, because no guard keeps a copy.
 * @class RemoteAccessService
 * @extends Service
 * @category Core
 */
@service(REMOTE_ACCESS_SERVICE_KEY)
export class RemoteAccessService extends Service {
  private access: RemoteAccess = "limited";

  constructor() {
    super();
    this.apply("limited");
  }

  /** The choice now: a full device acts as the person at the computer. */
  current(): RemoteAccess {
    return this.access;
  }

  /** Whether admitted devices are under the limited device rules. */
  limited(): boolean {
    return this.access === "limited";
  }

  /** Whether admitted devices act as the person at the computer. */
  full(): boolean {
    return this.access === "full";
  }

  /**
   * @description Set the device access choice
   * @param {RemoteAccess} access - `full` or `limited`.
   * @return {void}
   * @method
   */
  set(access: RemoteAccess): void {
    if (!REMOTE_ACCESSES.includes(access)) {
      throw new HarnessError(`Unknown remote access "${String(access)}"`);
    }
    this.apply(access);
  }

  /**
   * @description Whether one visitor may do what the computer does
   * @param {{ readonly access?: RemoteAccess } | undefined} visitor - the visitor, if any.
   * @return {boolean} true when the visitor has full access.
   * @method
   */
  visitorIsFull(visitor: { readonly access?: RemoteAccess } | undefined): boolean {
    return remoteAccessOf(visitor) === "full";
  }

  private apply(access: RemoteAccess): void {
    this.access = access;
    DEVICE_MAX_RANK =
      access === "full" ? FULL_DEVICE_MAX_RANK : LIMITED_DEVICE_MAX_RANK;
  }
}

/**
 * @description The current device access choice
 * @summary Falls back to the limited choice when the owner is not registered,
 * as in unit tests that exercise the restricted device rules alone.
 * @return {RemoteAccess} `full` or `limited`.
 * @function remoteAccessSetting
 * @category Core
 */
export function remoteAccessSetting(): RemoteAccess {
  try {
    return Service.get<RemoteAccessService>(REMOTE_ACCESS_SERVICE_KEY).current();
  } catch {
    return "limited";
  }
}

/**
 * @description Whether the limited device rules apply now
 * @return {boolean} true when the owner chose or defaults to `limited`.
 * @function remoteRestrictionsActive
 * @category Core
 */
export function remoteRestrictionsActive(): boolean {
  return remoteAccessSetting() === "limited";
}

/**
 * @description Set the device access choice on the owner (for the remote plugin)
 * @param {RemoteAccess} access - `full` or `limited`.
 * @return {void}
 * @function setRemoteAccessSetting
 * @category Core
 */
export function setRemoteAccessSetting(access: RemoteAccess): void {
  try {
    Service.get<RemoteAccessService>(REMOTE_ACCESS_SERVICE_KEY).set(access);
  } catch {
    DEVICE_MAX_RANK =
      access === "full" ? FULL_DEVICE_MAX_RANK : LIMITED_DEVICE_MAX_RANK;
  }
}
