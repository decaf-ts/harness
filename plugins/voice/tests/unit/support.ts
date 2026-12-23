import { Injectables } from "@decaf-ts/injectable-decorators";

/** Service keys the voice plugin registers; the `@service` decorator makes each a singleton. */
const VOICE_SERVICE_KEYS = ["harness-voice", "harness-voice-settings"];

/**
 * @description Drops the cached singleton of every voice service
 * @summary The decaf `@service` decorator turns the class into a factory of one shared
 * instance. Clearing the cached instance makes the next `new` build a fresh one, so a test
 * does not inherit the state of the previous one.
 * @return {void}
 * @function resetVoiceServices
 */
export function resetVoiceServices(): void {
  const registry = Injectables.getRegistry() as unknown as {
    cache: Record<symbol, { instance?: unknown } | undefined>;
  };
  for (const key of VOICE_SERVICE_KEYS) {
    const entry = registry.cache[Symbol.for(key)];
    if (entry) entry.instance = undefined;
  }
}

/** Encrypted secret store of the tests: keeps what was stored in memory. */
export class FakeSecrets {
  readonly stored = new Map<string, string>();
  readonly deleted: string[] = [];
  async store(name: string, value: string): Promise<void> {
    this.stored.set(name, value);
  }
  async retrieve(name: string): Promise<string> {
    const value = this.stored.get(name);
    if (value === undefined) throw new Error(`secret "${name}" does not exist`);
    return value;
  }
  async exists(name: string): Promise<boolean> {
    return this.stored.has(name);
  }
  async delete(name: string): Promise<void> {
    this.deleted.push(name);
    this.stored.delete(name);
  }
}
