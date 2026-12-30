/**
 * @module harness-core/ui/connection/ReadCache
 * @description In-memory read cache of the page, keyed by item and then by route.
 * @summary Holds what the page read until something drops it. Five callers of one key share a
 * single request; a held key answers with no request; a failed read is not kept; a read dropped
 * while in flight still answers its callers but its value is not kept; every caller gets its own
 * copy of the value. A different bearer token drops everything. It has no Angular and knows no
 * server rule.
 */
import type { HarnessReads } from "@decaf-ts/harness/shared";

/** Options of {@link ReadCache}. */
export interface ReadCacheOptions {
  /** Bearer token read at each call; when it differs from the last one, every held value is dropped. */
  readonly token?: () => string | undefined;
}

/** A value as the server sent it, cloned on the way in and on the way out. */
function copy<T>(value: T): T {
  return structuredClone(value);
}

/**
 * @description In-memory cache of reads by item and key
 * @class ReadCache
 * @implements {HarnessReads}
 */
export class ReadCache implements HarnessReads {
  /** Values held, by item and key. */
  private readonly held = new Map<string, Map<string, unknown>>();
  /** Reads in flight, by item and key. */
  private readonly pending = new Map<string, Map<string, Promise<unknown>>>();
  /** Bumped by every drops of an item, so a read that started before it is not kept. */
  private readonly versions = new Map<string, number>();
  /** The bearer token last seen; a change drops everything. */
  private token: string | undefined;

  constructor(private readonly options: ReadCacheOptions = {}) {
    this.token = options.token?.();
  }

  /**
   * @description Reads one key of an item, held or shared with the reads in flight of that key
   * @param {string} name - item name.
   * @param {string} key - the route or value read within the item.
   * @param {function(): Promise<T>} load - runs the request when nothing is held and none is in flight.
   * @return {Promise<T>} a copy of the value for this caller; rejects when the read fails.
   * @method
   */
  read<T>(name: string, key: string, load: () => Promise<T>): Promise<T> {
    this.checkToken();
    const held = this.held.get(name);
    if (held?.has(key)) return Promise.resolve(copy(held.get(key) as T));
    let inFlight = this.pending.get(name);
    let pending = inFlight?.get(key);
    if (!pending) {
      const version = this.versions.get(name) ?? 0;
      let started: Promise<T>;
      try {
        started = Promise.resolve(load());
      } catch (error) {
        started = Promise.reject(error);
      }
      pending = started
        .then((value) => {
          if ((this.versions.get(name) ?? 0) !== version) return value;
          let values = this.held.get(name);
          if (!values) {
            values = new Map();
            this.held.set(name, values);
          }
          values.set(key, copy(value));
          return value;
        })
        .finally(() => {
          const reads = this.pending.get(name);
          if (!reads || reads.get(key) !== pending) return;
          reads.delete(key);
          if (!reads.size) this.pending.delete(name);
        });
      if (!inFlight) {
        inFlight = new Map();
        this.pending.set(name, inFlight);
      }
      inFlight.set(key, pending);
    }
    return pending.then((value) => copy(value as T));
  }

  /**
   * @description Drops every value of an item, also one of a read in flight
   * @param {string} name - item name.
   * @return {void}
   * @method
   */
  drop(name: string): void {
    this.versions.set(name, (this.versions.get(name) ?? 0) + 1);
    this.held.delete(name);
    this.pending.delete(name);
  }

  /** Drops everything when the bearer token changed since the last call. */
  private checkToken(): void {
    const current = this.options.token?.();
    if (current === this.token) return;
    this.token = current;
    for (const name of new Set([...this.held.keys(), ...this.pending.keys(), ...this.versions.keys()])) {
      this.drop(name);
    }
  }
}
