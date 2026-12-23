/**
 * @module harness-core/ui/plugin/panels
 * @description Gives the panels a plugin declares with `@panel` to the hosts of the workspace page.
 * @summary The only file that knows the hosts. A slot without a host is ignored, so a plugin may declare more
 * than what is drawn here.
 */
import type { EnvironmentInjector } from "@angular/core";
import { registerRightPanelEntry, registerWorkspaceBranchEntry, type RightPanelEntry } from "@harness/ui";
import { getPluginContributions, type PanelContribution } from "@decaf-ts/ui-decorators/plugin";

type Loader = NonNullable<RightPanelEntry["loadComponent"]>;

/** The functions of a right panel entry: `props` holds only data. */
type PanelHooks = Pick<
  RightPanelEntry,
  "badge" | "unsaved" | "newInstance" | "unavailable" | "closed" | "tabActions" | "restore"
>;

/** A class with `@panel`, the loader of each component it names and, for a tab, its hooks. */
export interface PluginPanelClass {
  new (): unknown;
  readonly components: Readonly<Record<string, Loader>>;
  readonly hooks?: PanelHooks;
}

/** What the hosts read of the `props` of a panel. */
interface PanelProps extends Pick<RightPanelEntry, "hostInputs" | "showInLauncher" | "settingsKey"> {
  readonly icon?: string;
  /** Id of the tab a title belongs to. */
  readonly tab?: string;
}

/**
 * @description Registers the panels of the listed classes
 * @param {readonly PluginPanelClass[]} classes - classes decorated with `@panel`.
 * @param {EnvironmentInjector | null} [injector] - injector of the plugin, which creates its screens. `null` while the
 * plugin is off: only the cards of the right panel are registered, with no screen and, of the hooks, only `closed`.
 * @returns {() => void} disposer of every entry.
 * @function registerPluginPanels
 */
export function registerPluginPanels(classes: readonly PluginPanelClass[], injector?: EnvironmentInjector | null): () => void {
  const panels = classes.flatMap((type) =>
    getPluginContributions(type, "panel").map((entry) => {
      const panel = entry as PanelContribution;
      return { panel, props: (panel.props ?? {}) as PanelProps, load: type.components[panel.component ?? ""], hooks: type.hooks };
    })
  );
  const disposers = panels.flatMap(({ panel, props, load, hooks }) => {
    const { hostInputs, settingsKey, showInLauncher } = props;
    const owner = {
      id: panel.id,
      pluginId: panel.pluginId,
      registrant: panel.pluginId,
      ...(injector !== null && { loadComponent: load, hostInputs, injector }),
    };
    switch (panel.slot) {
      case "sidebar.right.pane.tab":
        return registerRightPanelEntry({
          ...(injector === null ? { closed: hooks?.closed } : hooks),
          ...owner,
          labelKey: panel.title ?? panel.id,
          descriptionKey: panel.description ?? "",
          icon: props.icon ?? "puzzle",
          order: panel.order ?? 0,
          settingsKey,
          showInLauncher,
          loadTitle: injector === null ? undefined : panels.find((other) => other.panel.slot === "sidebar.right.pane.tab.title" && other.props.tab === panel.id)?.load,
        });
      case "chat-region.footer.branch":
        return injector === null ? [] : registerWorkspaceBranchEntry(owner);
      default:
        return [];
    }
  });
  return () => disposers.forEach((dispose) => dispose());
}
