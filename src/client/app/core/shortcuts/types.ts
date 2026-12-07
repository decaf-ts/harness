import type { ObservableSnapshot } from "../store";
import type {
  NormalizedBinding,
  ShortcutBinding,
  ShortcutCommandId,
  ShortcutPlatform,
  ShortcutProfile,
  ShortcutRuntime,
} from "./binding";
import type { BindingIssue, ShortcutEdit } from "./configuration";
import type {
  ShortcutConfigSnapshot,
  ShortcutRevision,
  ShortcutSaveResult,
} from "./persistence";

export type ShortcutRegion = "page" | "editable" | "terminal";

export interface ShortcutContext {
  readonly source?: "keyboard" | "menu" | "iframe" | "webview";
  readonly region: ShortcutRegion;
  readonly modal: string | null;
  readonly target: Element | null;
}

export type ShortcutResolution =
  | { status: "handled"; run(): void }
  | { status: "blocked"; reason: string }
  | { status: "pass" };

export interface ShortcutCommand {
  readonly id: ShortcutCommandId;
  readonly label: () => string;
  readonly aliases: readonly string[];
  readonly defaults: Readonly<Partial<Record<ShortcutProfile, ShortcutBinding>>>;
  readonly regions: readonly ShortcutRegion[];
  readonly modals: readonly string[];
  resolve(context: ShortcutContext): ShortcutResolution;
}

export interface ShortcutCatalogEntry {
  readonly id: ShortcutCommandId;
  readonly label: string;
  readonly aliases: readonly string[];
  readonly keys: readonly string[];
  readonly aria: string | undefined;
  readonly binding: NormalizedBinding | null;
  readonly modified: boolean;
  readonly conflicts: readonly ShortcutCommandId[];
  readonly issue: BindingIssue | null;
}

export interface ShortcutGesture {
  readonly code: string;
  readonly secondCode?: string;
  readonly control: boolean;
  readonly alt: boolean;
  readonly shift: boolean;
  readonly meta: boolean;
  readonly repeat: boolean;
  readonly composing: boolean;
  readonly defaultPrevented: boolean;
}

export type ShortcutFixedInput =
  | {
      readonly type: "keydown";
      readonly gesture: ShortcutGesture;
      readonly context: ShortcutContext;
      consume(): void;
    }
  | { readonly type: "reset" };

export interface ShortcutFixedCommand {
  readonly id: ShortcutCommandId;
  readonly label: () => string;
  readonly keys: readonly string[];
  readonly bindings: readonly [ShortcutBinding, ...ShortcutBinding[]];
  readonly group: "application" | "input" | "menus" | "approval";
}

export interface ShortcutFixedCatalogEntry {
  readonly id: ShortcutCommandId;
  readonly label: string;
  readonly keys: readonly string[];
  readonly bindings: readonly NormalizedBinding[];
  readonly group: ShortcutFixedCommand["group"];
}

export interface Shortcuts {
  readonly runtime: ShortcutRuntime;
  readonly platform: ShortcutPlatform;
  readonly catalog: ObservableSnapshot<readonly ShortcutCatalogEntry[]>;
  readonly config: ObservableSnapshot<ShortcutConfigSnapshot>;
  readonly fixedCatalog: ObservableSnapshot<readonly ShortcutFixedCatalogEntry[]>;
  readonly stopSequenceMs: number;
  registerFixed(command: ShortcutFixedCommand): () => void;
  observeFixedInput(listener: (input: ShortcutFixedInput) => void): () => void;
  describeBinding(binding: ShortcutBinding | null): {
    binding: NormalizedBinding | null;
    keys: readonly string[];
    issue: BindingIssue | null;
    conflicts: readonly ShortcutCommandId[];
  };
  edit(
    edit: ShortcutEdit,
    revision: ShortcutRevision,
  ): Promise<ShortcutSaveResult>;
  recording(active: boolean): Promise<void>;
  closeWindow(): Promise<void>;
  register(command: ShortcutCommand): () => void;
}
