/**
 * @module app/services/harness-shortcuts
 * @description The keyboard shortcuts of the application: the one registry of what is in force.
 * @summary Wraps `ShortcutRegistry` (`../runtime/shortcuts`) with the persistence of the platform,
 * the keyboard listener and Angular signals for the settings screen. Plugins register their
 * declarations (`HarnessPlugin.shortcuts`) through {@link HARNESS_SHORTCUTS}; the screen changes,
 * restores and reads the rows here, and a handler that stays where it is asks {@link HarnessShortcuts.matches}.
 */
import { DestroyRef, Injectable, inject, signal } from "@angular/core";
import { TranslateService } from "@ngx-translate/core";
import type {
  HarnessShortcutBinding as CoreBinding,
  HarnessShortcutDefinition,
  HarnessShortcutEditResult,
  HarnessShortcutPlatform,
  HarnessShortcutRow,
  HarnessShortcuts,
} from "@decaf-ts/harness-core/ui/common";
import {
  ShortcutRegistry,
  desktopShortcutStorage,
  detectEnvironment,
  installKeyboard,
  presentBinding,
  webShortcutStorage,
} from "../runtime/shortcuts";
import type {
  DesktopShortcutsApi,
  NormalizedBinding,
  ShortcutBinding,
  ShortcutCommand,
  ShortcutEdit,
  ShortcutSaveResult,
} from "../runtime/shortcuts";

/** Metadata kept with each registered shortcut id. */
interface ShortcutMeta {
  readonly title: string;
  readonly group: string;
  readonly fixed: boolean;
  readonly keys?: readonly string[];
}

/** Characters a punctuation key can type on another physical layout. */
const TYPED_KEY_CHARACTERS: Readonly<Record<string, readonly string[]>> = {
  BracketRight: ["]", "}"],
};

/**
 * @description The one owner of what is in force for the keyboard shortcuts.
 * @class HarnessShortcutsService
 */
@Injectable({ providedIn: "root" })
export class HarnessShortcutsService implements HarnessShortcuts {
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly environment =
    typeof document !== "undefined" && typeof navigator !== "undefined"
      ? detectEnvironment(document, navigator)
      : { runtime: "web" as const, platform: "linux" as const };
  private readonly registry = new ShortcutRegistry(this.environment.runtime, this.environment.platform);
  private readonly web =
    this.environment.runtime === "web" && typeof window !== "undefined"
      ? webShortcutStorage(window, this.environment.platform, (snapshot) => this.registry.configure(snapshot))
      : undefined;
  private readonly desktop: DesktopShortcutsApi | undefined =
    typeof window !== "undefined" ? desktopShortcutStorage(window) : undefined;
  private readonly meta = new Map<string, ShortcutMeta>();
  private readonly runners = new Map<string, () => void>();
  private readonly unsubscribe: (() => void)[] = [];
  private readonly keyboard: () => void;

  /** Rows of the shortcuts screen. */
  readonly rows = signal<readonly HarnessShortcutRow[]>([]);
  /** Platform of the keys on screen. */
  readonly platform = signal<HarnessShortcutPlatform>(this.environment.platform);
  /** Whether the changes are kept in this browser only. */
  readonly browserOnly = !this.desktop;

  constructor() {
    if (typeof window !== "undefined") {
      this.keyboard = installKeyboard(window, this.registry);
    } else {
      this.keyboard = () => undefined;
    }
    this.unsubscribe.push(
      this.registry.catalog.subscribe(() => this.refreshRows()),
      this.registry.fixedCatalog.subscribe(() => this.refreshRows()),
      this.registry.config.subscribe(() => this.refreshRows())
    );
    this.translate.onLangChange.subscribe(() => {
      this.registry.refreshLabels();
      this.refreshRows();
    });
    this.desktop?.subscribe((snapshot) => this.registry.configure(snapshot));
    this.refreshRows();
    if (this.web) {
      void this.web.get(this.registry.definitions()).then((snapshot) => this.registry.configure(snapshot));
    }
    this.destroyRef.onDestroy(() => {
      this.keyboard();
      for (const dispose of this.unsubscribe.splice(0)) dispose();
    });
  }

  /** Registers the shortcuts of a plugin; the disposer takes them back when the plugin is off. */
  register(entry: HarnessShortcutDefinition): () => void {
    this.meta.set(entry.id, {
      title: entry.title,
      group: entry.group,
      fixed: Boolean(entry.fixed?.length),
      ...(entry.keys ? { keys: entry.keys } : {}),
    });
    let dispose: () => void;
    if (entry.fixed?.length) {
      const bindings = entry.fixed as unknown as [ShortcutBinding, ...ShortcutBinding[]];
      dispose = this.registry.registerFixed({
        id: entry.id,
        label: () => this.label(entry.id, entry.title),
        keys: entry.keys ? [...entry.keys] : presentBinding(bindings[0] as never, this.environment.platform).keys.slice(),
        bindings,
        group: "application",
      });
    } else {
      if (entry.run) this.runners.set(entry.id, entry.run);
      const command: ShortcutCommand = {
        id: entry.id,
        label: () => this.label(entry.id, entry.title),
        aliases: [],
        defaults: (entry.defaults ?? {}) as never,
        regions: ["page", "editable"],
        modals: [],
        resolve: (context) => {
          if (context.region === "terminal" || context.modal !== null) return { status: "pass" };
          const run = this.runners.get(entry.id);
          return run ? { status: "handled", run } : { status: "pass" };
        },
      };
      dispose = this.registry.register(command);
    }
    this.syncDefinitions();
    this.refreshRows();
    return () => {
      dispose();
      this.meta.delete(entry.id);
      this.runners.delete(entry.id);
      this.syncDefinitions();
      this.refreshRows();
    };
  }

  /** Changes one key; a conflict is refused with the other action. */
  async change(id: string, binding: CoreBinding | null): Promise<HarnessShortcutEditResult> {
    return this.applyEdit({ type: "set", id, binding: binding as unknown as ShortcutBinding });
  }

  /** Restores one row to its default. */
  async reset(id: string): Promise<HarnessShortcutEditResult> {
    return this.applyEdit({ type: "reset", id });
  }

  /** Restores every row to its default. */
  async resetAll(): Promise<HarnessShortcutEditResult> {
    return this.applyEdit({ type: "reset-all" });
  }

  /** Bound keys of an action, for the row of a menu that shows them. */
  keysOf(id: string): readonly string[] {
    const fixed = this.registry.fixedCatalog.getSnapshot().find((entry) => entry.id === id);
    if (fixed) {
      return this.meta.get(id)?.keys ?? fixed.keys;
    }
    return this.registry.catalog.getSnapshot().find((entry) => entry.id === id)?.keys ?? [];
  }

  /** Whether a keyboard event is the current binding of an action; a row with an issue or a conflict never matches. */
  matches(id: string, event: KeyboardEvent): boolean {
    const row = this.registry.catalog.getSnapshot().find((entry) => entry.id === id);
    if (!row || !row.binding || row.issue !== null || row.conflicts.length > 0) return false;
    return this.matchesBinding(row.binding, event);
  }

  /** Whether a normalized binding is the gesture of a keyboard event. */
  private matchesBinding(binding: NormalizedBinding, event: KeyboardEvent): boolean {
    const mods = binding.modifiers;
    if (
      mods.includes("control") !== event.ctrlKey ||
      mods.includes("alt") !== event.altKey ||
      mods.includes("shift") !== event.shiftKey ||
      mods.includes("meta") !== event.metaKey
    ) {
      return false;
    }
    if (binding.code === event.code) return true;
    // A punctuation key can sit on another physical key on local layouts (ABNT2): accept the typed character.
    if (TYPED_KEY_CHARACTERS[binding.code]?.includes(event.key)) return true;
    if (!event.code && binding.code.startsWith("Key")) {
      return binding.code.slice(3).toLowerCase() === event.key.toLowerCase();
    }
    return false;
  }

  /** Id of the action whose current binding a keyboard event is; fixed rows included. */
  rowFor(event: KeyboardEvent): string | null {
    const row = this.registry.catalog.getSnapshot().find((entry) => {
      const binding = entry.binding;
      return binding !== null && this.matchesBinding(binding, event);
    });
    if (row) return row.id;
    const fixed = this.registry.fixedCatalog
      .getSnapshot()
      .find((entry) => entry.bindings.some((binding) => this.matchesBinding(binding, event)));
    return fixed?.id ?? null;
  }

  /** Tells the desktop storage that the screen is recording keys; no-op in the browser. */
  async recording(active: boolean): Promise<void> {
    await this.desktop?.recording?.(active);
  }

  private label(id: string, titleKey: string): string {
    const translated = this.translate.instant(titleKey);
    return translated && translated !== titleKey ? translated : titleKey;
  }

  private async applyEdit(edit: ShortcutEdit): Promise<HarnessShortcutEditResult> {
    const snapshot = this.registry.config.getSnapshot();
    let result: ShortcutSaveResult;
    if (this.desktop) {
      result = await this.desktop.edit(edit, snapshot.revision);
    } else if (this.web) {
      result = await this.web.edit(edit, snapshot.revision);
    } else {
      return { ok: false };
    }
    this.registry.configure(result.snapshot);
    if (result.status === "saved") return { ok: true };
    return {
      ok: false,
      ...(result.status ? { status: result.status } : {}),
      ...(result.conflicts?.length ? { conflicts: result.conflicts } : {}),
      ...(result.issue ? { issue: result.issue } : {}),
    };
  }

  private syncDefinitions(): void {
    const definitions = this.registry.definitions();
    if (this.web) {
      void this.web.get(definitions).then((snapshot) => this.registry.configure(snapshot));
    } else if (this.desktop) {
      void this.desktop.get(definitions).then((snapshot) => this.registry.configure(snapshot));
    }
  }

  private refreshRows(): void {
    const platform = this.environment.platform;
    const changeable: HarnessShortcutRow[] = this.registry.catalog.getSnapshot().map((entry) => {
      const meta = this.meta.get(entry.id);
      return {
        id: entry.id,
        title: this.label(entry.id, meta?.title ?? entry.id),
        group: this.label(entry.id, meta?.group ?? "shortcuts.groups.general"),
        keys: [...entry.keys],
        fixed: false,
        modified: entry.modified,
        conflicts: [...entry.conflicts],
        conflictNames: entry.conflicts.map((id) => this.label(id, this.meta.get(id)?.title ?? id)),
        issue: entry.issue,
      };
    });
    const fixed: HarnessShortcutRow[] = this.registry.fixedCatalog.getSnapshot().map((entry) => {
      const meta = this.meta.get(entry.id);
      const keys = meta?.keys ?? entry.keys;
      return {
        id: entry.id,
        title: this.label(entry.id, meta?.title ?? entry.id),
        group: this.label(entry.id, meta?.group ?? "shortcuts.groups.general"),
        keys: [...keys],
        fixed: true,
        modified: false,
        conflicts: [],
        conflictNames: [],
        issue: null,
      };
    });
    this.rows.set([...changeable, ...fixed]);
  }
}
