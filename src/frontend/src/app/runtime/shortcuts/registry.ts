import { HarnessError } from "@decaf-ts/harness/shared";
import { createSnapshotStore } from "../store";
import {
  bindingKey,
  isWebBindingAllowed,
  normalizeBinding,
  presentBinding,
} from "./binding";
import type {
  ShortcutCommandId,
  ShortcutPlatform,
  ShortcutRuntime,
} from "./binding";
import {
  bindingIssue,
  effectiveShortcuts,
  overlappingBindings,
  resolveShortcutDefault,
} from "./configuration";
import type { ShortcutDefinition } from "./configuration";
import { initialShortcutConfig } from "./persistence";
import type { ShortcutConfigSnapshot } from "./persistence";
import type {
  ShortcutCatalogEntry,
  ShortcutCommand,
  ShortcutContext,
  ShortcutFixedCatalogEntry,
  ShortcutFixedCommand,
  ShortcutGesture,
} from "./types";

type ShortcutDispatch =
  | { status: "handled"; commandId: ShortcutCommandId }
  | { status: "blocked"; commandId: ShortcutCommandId; reason: string }
  | { status: "pass" };

export class ShortcutRegistry {
  private readonly commands = new Map<ShortcutCommandId, ShortcutCommand>();
  private readonly fixedCommands = new Map<
    ShortcutCommandId,
    ShortcutFixedCommand
  >();
  private readonly conflicts = new Map<string, ShortcutCommand>();
  private readonly bindings = new Map<string, ShortcutCommand>();
  private readonly state;
  readonly catalog;
  readonly config;
  readonly fixedCatalog = createSnapshotStore<
    readonly ShortcutFixedCatalogEntry[]
  >([]);

  constructor(
    readonly runtime: ShortcutRuntime,
    readonly platform: ShortcutPlatform,
    config: ShortcutConfigSnapshot = {
      ...initialShortcutConfig(),
      status: "ready",
    },
  ) {
    this.state = createSnapshotStore<{
      catalog: readonly ShortcutCatalogEntry[];
      config: ShortcutConfigSnapshot;
    }>({ catalog: [], config });
    this.catalog = {
      getSnapshot: () => this.state.getSnapshot().catalog,
      subscribe: (listener: () => void) => this.state.subscribe(listener),
    };
    this.config = {
      getSnapshot: () => this.state.getSnapshot().config,
      subscribe: (listener: () => void) => this.state.subscribe(listener),
    };
  }

  definitions(): readonly ShortcutDefinition[] {
    return [
      ...[...this.commands.values()].map(({ id, defaults }) => ({
        id,
        defaults,
      })),
      ...[...this.fixedCommands.values()].map(({ id, bindings }) => ({
        id,
        defaults: {},
        fixed: bindings,
      })),
    ];
  }

  registerFixed(command: ShortcutFixedCommand): () => void {
    if (this.fixedCommands.has(command.id) || this.commands.has(command.id)) {
      throw new HarnessError(`Duplicate shortcut command: ${command.id}`, "ShortcutRegistryError", 409);
    }
    for (const binding of command.bindings) {
      normalizeBinding(binding, this.platform);
    }
    this.fixedCommands.set(command.id, command);
    this.refreshLabels();
    return () => {
      if (this.fixedCommands.get(command.id) !== command) return;
      this.fixedCommands.delete(command.id);
      this.refreshLabels();
    };
  }

  private refreshFixedLabels(): void {
    this.fixedCatalog.set(
      [...this.fixedCommands.values()].map((command) => ({
        id: command.id,
        label: command.label(),
        keys: command.keys,
        group: command.group,
        bindings: command.bindings.map((binding) =>
          normalizeBinding(binding, this.platform),
        ),
      })),
    );
  }

  configure(config: ShortcutConfigSnapshot): void {
    const current = this.config.getSnapshot();
    if (
      config.revision === current.revision &&
      config.status === current.status &&
      config.error === current.error
    ) {
      return;
    }
    this.refreshLabels(config);
  }

  register(command: ShortcutCommand): () => void {
    if (this.commands.has(command.id) || this.fixedCommands.has(command.id)) {
      throw new HarnessError(`Duplicate shortcut command: ${command.id}`, "ShortcutRegistryError", 409);
    }
    for (const runtime of ["desktop", "web"] as const) {
      for (const platform of ["macos", "windows", "linux"] as const) {
        const candidate = resolveShortcutDefault(command, runtime, platform);
        if (candidate === undefined) continue;
        const binding = normalizeBinding(candidate, platform);
        if (runtime === "web" && !isWebBindingAllowed(binding, platform)) {
          throw new HarnessError(`Unsupported Web shortcut: ${command.id}`, "ShortcutRegistryError", 400);
        }
        if (bindingIssue(binding, runtime, platform) !== null) {
          throw new HarnessError(`Reserved shortcut default: ${command.id}`, "ShortcutRegistryError", 400);
        }
        for (const existing of this.commands.values()) {
          const other = resolveShortcutDefault(existing, runtime, platform);
          if (
            other !== undefined &&
            overlappingBindings(binding, normalizeBinding(other, platform))
          ) {
            throw new HarnessError(
              `Conflicting shortcut defaults: ${command.id} and ${existing.id} (${runtime}:${platform})`,
              "ShortcutRegistryError",
              409,
            );
          }
        }
      }
    }
    this.commands.set(command.id, command);
    this.refreshLabels();
    return () => {
      if (this.commands.get(command.id) !== command) return;
      this.commands.delete(command.id);
      this.refreshLabels();
    };
  }

  refreshLabels(config: ShortcutConfigSnapshot = this.config.getSnapshot()): void {
    this.bindings.clear();
    this.conflicts.clear();
    const rows = effectiveShortcuts(
      this.definitions(),
      config.document,
      this.runtime,
      this.platform,
    );
    const catalog = rows.map((row) => {
      const command = this.commands.get(row.id) as ShortcutCommand;
      const enabled =
        config.status !== "loading" &&
        row.issue === null &&
        row.conflicts.length === 0;
      if (enabled && row.binding !== null) {
        this.bindings.set(bindingKey(row.binding), command);
      }
      if (
        config.status !== "loading" &&
        row.issue === null &&
        row.conflicts.length > 0 &&
        row.binding !== null
      ) {
        this.conflicts.set(bindingKey(row.binding), command);
      }
      return {
        ...row,
        label: command.label(),
        aliases: command.aliases,
        ...presentBinding(row.binding, this.platform),
        aria: enabled
          ? presentBinding(row.binding, this.platform).aria
          : undefined,
      };
    });
    this.state.set({ config, catalog });
    this.refreshFixedLabels();
  }

  invoke(id: ShortcutCommandId, context: ShortcutContext): void {
    const command = this.commands.get(id);
    if (
      command === undefined ||
      (context.modal !== null && !command.modals.includes(context.modal))
    ) {
      return;
    }
    const result = command.resolve({ ...context, source: "menu" });
    if (result.status === "handled") result.run();
  }

  dispatch(
    gesture: ShortcutGesture,
    context: ShortcutContext,
    consume: () => void,
  ): ShortcutDispatch {
    if (gesture.defaultPrevented || gesture.composing) return { status: "pass" };
    const modifiers = (
      ["control", "alt", "shift", "meta"] as const
    ).filter((value) => gesture[value]);
    const pairKey = bindingKey({
      code: gesture.code,
      modifiers,
      ...(gesture.secondCode === undefined
        ? {}
        : { secondCode: gesture.secondCode }),
    });
    const key =
      this.bindings.has(pairKey) || this.conflicts.has(pairKey)
        ? pairKey
        : bindingKey({ code: gesture.code, modifiers });
    const command = this.bindings.get(key) ?? this.conflicts.get(key);
    const priority =
      this.runtime === "desktop" &&
      (this.platform === "windows" || this.platform === "macos");
    if (
      command === undefined ||
      (!priority && !command.regions.includes(context.region))
    ) {
      return { status: "pass" };
    }
    if (
      !priority &&
      context.region === "terminal" &&
      gesture.control &&
      !gesture.meta &&
      !gesture.alt &&
      !gesture.shift &&
      (gesture.code === "KeyW" || gesture.code === "KeyR")
    ) {
      return { status: "pass" };
    }
    if (!this.bindings.has(key)) {
      consume();
      return { status: "blocked", commandId: command.id, reason: "conflict" };
    }
    if (
      !priority &&
      context.modal !== null &&
      !command.modals.includes(context.modal)
    ) {
      consume();
      return { status: "blocked", commandId: command.id, reason: "modal" };
    }
    const resolution = command.resolve(context);
    if (resolution.status === "pass") return resolution;
    consume();
    if (resolution.status === "blocked") {
      return { ...resolution, commandId: command.id };
    }
    if (!gesture.repeat) resolution.run();
    return { status: "handled", commandId: command.id };
  }
}
