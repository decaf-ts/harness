import type { ContributionRegistry } from "./ContributionRegistry";

export interface BuiltinContributionRecorderDeps {
  readonly contributions: ContributionRegistry;
  readonly tools?: {
    list(...args: any[]): Array<{
      name: string;
      description?: string;
      aliases?: readonly string[];
      requiresApproval?: boolean;
    }>;
  };
  readonly prompts?: {
    listSections(...args: any[]): Array<{ name: string; order?: number }>;
  };
  readonly skills?: {
    snapshot(...args: any[]): Promise<{
      skills: Array<{
        name: string;
        description?: string;
        provider?: string;
      }>;
    }>;
  };
  readonly context?: unknown;
  readonly pluginId?: string;
}

/**
 * @description Records the built-in harness bundle registrations in the shared catalogue
 * @summary The harness profile bundles (base, ai, web-app, commands, sdk/acp/host
 * prompts) register through the raw bundle context, not through a plugin
 * manifest, so their tools, prompt sections, skill providers and commands are
 * not stamped with an owning plugin id by `createPluginContext`. This snapshot
 * records them under the reserved owner `harness` so the control plugin's
 * contribution adapter can expose them alongside every bundled plugin.
 * @param {BuiltinContributionRecorderDeps} deps - live registries of the server.
 * @return {Promise<function(): void>} idempotent disposer removing the recorded entries.
 * @function recordBuiltinBundleContributions
 * @category Plugins
 */
export async function recordBuiltinBundleContributions(
  deps: BuiltinContributionRecorderDeps
): Promise<() => void> {
  const pluginId = deps.pluginId ?? "harness";
  const disposers: Array<() => void> = [];
  const record = (entry: Parameters<ContributionRegistry["registerSurface"]>[0]) => {
    try {
      disposers.push(
        deps.contributions.registerSurface(
          { ...entry, pluginId },
          { pluginId }
        )
      );
    } catch {
      // a catalog entry that cannot be recorded must not abort boot
    }
  };
  if (deps.tools && typeof deps.tools.list === "function") {
    try {
      for (const tool of deps.tools.list(deps.context)) {
        if (!tool || typeof tool.name !== "string" || !tool.name.trim()) continue;
        record({
          surface: "tool",
          id: tool.name,
          label: tool.name,
          ...(tool.description ? { description: tool.description } : {}),
          location: tool.name,
          type: "tool",
          data: {
            ...(tool.aliases?.length ? { aliases: [...tool.aliases] } : {}),
            ...(tool.requiresApproval !== undefined
              ? { requiresApproval: tool.requiresApproval }
              : {}),
          },
        });
      }
    } catch {
      // snapshot is best effort
    }
  }
  if (deps.prompts && typeof deps.prompts.listSections === "function") {
    try {
      for (const section of deps.prompts.listSections(deps.context)) {
        if (!section?.name) continue;
        record({
          surface: "prompt",
          id: section.name,
          label: section.name,
          location: `section:${section.name}`,
          type: "prompt-section",
          ...(typeof section.order === "number" ? { order: section.order } : {}),
        });
      }
    } catch {
      // snapshot is best effort
    }
  }
  if (deps.skills && typeof deps.skills.snapshot === "function") {
    try {
      const snapshot = await deps.skills.snapshot(deps.context);
      for (const skill of snapshot?.skills ?? []) {
        if (!skill?.name) continue;
        record({
          surface: "skill",
          id: skill.name,
          label: skill.name,
          ...(skill.description ? { description: skill.description } : {}),
          location: skill.name,
          type: "skill",
          ...(skill.provider ? { data: { provider: skill.provider } } : {}),
        });
      }
    } catch {
      // snapshot is best effort
    }
  }
  let disposed = false;
  return () => {
    if (disposed) return;
    disposed = true;
    for (const dispose of disposers.splice(0).reverse()) {
      try {
        dispose();
      } catch {
        // keep unwinding
      }
    }
  };
}
