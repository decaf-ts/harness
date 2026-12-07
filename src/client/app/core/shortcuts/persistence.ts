import { Logging } from "@decaf-ts/logging";
import {
  editShortcutDocument,
  effectiveShortcuts,
  parseShortcutDocument,
} from "./configuration";
import type {
  BindingIssue,
  ShortcutDefinition,
  ShortcutDocument,
  ShortcutEdit,
} from "./configuration";
import type {
  ShortcutCommandId,
  ShortcutPlatform,
  ShortcutRuntime,
} from "./binding";

const log = Logging.for("HarnessShortcutPersistence");

export type ShortcutRevision = string;

export interface ShortcutConfigSnapshot {
  readonly revision: ShortcutRevision;
  readonly sequence: number;
  readonly document: ShortcutDocument;
  readonly status: "loading" | "ready" | "unreadable";
  readonly error: "read" | "invalid" | "future" | null;
  readonly usingDefaults: boolean;
}

export interface ShortcutSaveResult {
  readonly status:
    | "saved"
    | "stale"
    | "unreadable"
    | "write-failed"
    | "not-ready"
    | "conflict";
  readonly snapshot: ShortcutConfigSnapshot;
  readonly issue?: BindingIssue;
  readonly conflicts?: readonly ShortcutCommandId[];
}

export interface ShortcutStorage {
  read(): string | null | Promise<string | null>;
  write(raw: string): void | Promise<void>;
}

export interface DesktopShortcutsApi {
  get(definitions: readonly ShortcutDefinition[]): Promise<ShortcutConfigSnapshot>;
  edit(edit: ShortcutEdit, revision: ShortcutRevision): Promise<ShortcutSaveResult>;
  subscribe(listener: (snapshot: ShortcutConfigSnapshot) => void): () => void;
  recording(active: boolean): Promise<void>;
}

export function randomShortcutId(): string {
  const cryptoRef = globalThis as { crypto?: { randomUUID?: () => string } };
  const uuid = cryptoRef.crypto?.randomUUID;
  if (typeof uuid === "function") return uuid.call(cryptoRef.crypto);
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function initialShortcutConfig(): ShortcutConfigSnapshot {
  return {
    revision: randomShortcutId(),
    sequence: 0,
    document: { schemaVersion: 1, profiles: {} },
    status: "loading",
    error: null,
    usingDefaults: true,
  };
}

export class ShortcutPersistence {
  private snapshot = initialShortcutConfig();
  private raw: string | null | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private definitions: readonly ShortcutDefinition[] | null = null;
  private active = true;

  constructor(
    private readonly storage: ShortcutStorage,
    private readonly runtime: ShortcutRuntime,
    private readonly platform: ShortcutPlatform,
    private readonly rereadBeforeWrite: boolean,
    private readonly publish: (snapshot: ShortcutConfigSnapshot) => void,
  ) {}

  setDefinitions(definitions: readonly ShortcutDefinition[] | null): void {
    this.definitions = definitions;
    this.accept({ ...this.snapshot });
  }

  dispose(): void {
    this.active = false;
  }

  readCurrent(): Promise<ShortcutConfigSnapshot> {
    return this.serialize(() => this.read());
  }

  edit(
    edit: ShortcutEdit,
    revision: ShortcutRevision,
  ): Promise<ShortcutSaveResult> {
    return this.serialize(async () => {
      if (this.rereadBeforeWrite) await this.read();
      const result = (
        status: ShortcutSaveResult["status"],
      ): ShortcutSaveResult => ({ status, snapshot: this.snapshot });
      if (
        !this.active ||
        this.definitions === null ||
        this.snapshot.status === "loading"
      ) {
        return result("not-ready");
      }
      if (revision !== this.snapshot.revision) return result("stale");
      if (this.snapshot.status === "unreadable") return result("unreadable");
      if (
        (edit.type === "set" || edit.type === "reset") &&
        !this.definitions.some(
          (row) => row.id === edit.id && row.fixed === undefined,
        )
      ) {
        return result("not-ready");
      }
      const document = editShortcutDocument(
        this.snapshot.document,
        edit,
        this.runtime,
        this.platform,
      );
      const rows = effectiveShortcuts(
        this.definitions,
        document,
        this.runtime,
        this.platform,
      );
      const invalid = rows.find(
        (row) =>
          (edit.type === "reset-all" || row.id === edit.id) &&
          (row.issue !== null || row.conflicts.length > 0),
      );
      const displaced =
        edit.type === "set"
          ? rows.find((row) => row.conflicts.includes(edit.id))
          : undefined;
      if (invalid !== undefined || displaced !== undefined) {
        return {
          ...result("conflict"),
          ...(invalid?.issue ? { issue: invalid.issue } : {}),
          conflicts: invalid?.conflicts.length
            ? invalid.conflicts
            : displaced === undefined
              ? []
              : [displaced.id],
        };
      }
      try {
        const raw = `${JSON.stringify(document, null, 2)}\n`;
        await this.storage.write(raw);
        this.raw = raw;
        this.accept({
          ...this.snapshot,
          document,
          status: "ready",
          error: null,
          usingDefaults: false,
        });
        return result("saved");
      } catch (error) {
        log.warn("shortcut preference write failed", error as Error);
        return result("write-failed");
      }
    });
  }

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.queue.then(operation);
    this.queue = next.catch(() => undefined);
    return next;
  }

  private accept(snapshot: ShortcutConfigSnapshot): void {
    this.snapshot = {
      ...snapshot,
      sequence: this.snapshot.sequence + 1,
      revision: randomShortcutId(),
    };
    if (!this.active) return;
    try {
      this.publish(this.snapshot);
    } catch (error) {
      log.error("shortcut configuration subscriber failed", error as Error);
    }
  }

  private async read(): Promise<ShortcutConfigSnapshot> {
    let raw: string | null;
    try {
      raw = await this.storage.read();
    } catch (error) {
      log.warn("shortcut preference read failed", error as Error);
      if (this.snapshot.error !== "read") {
        this.accept({ ...this.snapshot, status: "unreadable", error: "read" });
      }
      return this.snapshot;
    }
    if (raw === this.raw && this.snapshot.error !== "read") {
      return this.snapshot;
    }
    this.raw = raw;
    const document = parseShortcutDocument(raw);
    if (typeof document === "string") {
      this.accept({ ...this.snapshot, status: "unreadable", error: document });
    } else {
      this.accept({
        ...this.snapshot,
        document,
        status: "ready",
        error: null,
        usingDefaults: raw === null,
      });
    }
    return this.snapshot;
  }
}
