import { HarnessError } from "@decaf-ts/harness/shared";
import type {
  ScriptRealm,
  ScriptRealmCreateOptions,
  ScriptRealmFactory,
  ScriptRealmId,
} from "./types";

export interface ScriptRealmErrorOptions {
  readonly stage: "create" | "expose" | "execute" | "dispose";
  readonly realmId: ScriptRealmId;
  readonly message: string;
  readonly url?: string;
  readonly cause?: unknown;
}

export class ScriptRealmError extends HarnessError {
  readonly stage: ScriptRealmErrorOptions["stage"];
  readonly realmId: ScriptRealmId;
  readonly url?: string;

  constructor(options: ScriptRealmErrorOptions) {
    super(options.message, "ScriptRealmError", 500);
    this.name = "ScriptRealmError";
    this.stage = options.stage;
    this.realmId = options.realmId;
    if (options.url !== undefined) this.url = options.url;
    if (options.cause !== undefined) {
      (this as { cause?: unknown }).cause = options.cause;
    }
  }
}

export class ScriptRealmRegistry {
  private readonly factories = new Map<string, ScriptRealmFactory>();

  register(name: string, factory: ScriptRealmFactory): () => Promise<void> {
    if (this.factories.has(name)) {
      throw new HarnessError(
        `script-realms: provider ${JSON.stringify(name)} is already registered`,
        "ScriptRealmRegistrationError",
        409,
      );
    }
    this.factories.set(name, factory);
    let disposed = false;
    return async () => {
      if (disposed) return;
      disposed = true;
      if (this.factories.get(name) === factory) this.factories.delete(name);
    };
  }

  async create(
    name: string,
    options: ScriptRealmCreateOptions,
  ): Promise<ScriptRealm> {
    const factory = this.factories.get(name);
    if (factory === undefined) {
      throw new ScriptRealmError({
        stage: "create",
        realmId: options.id,
        message: `script-realms: provider ${JSON.stringify(name)} is not registered`,
      });
    }
    options.signal.throwIfAborted();
    return factory.create(options);
  }
}
