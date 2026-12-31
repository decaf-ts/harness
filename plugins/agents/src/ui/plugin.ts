/**
 * @module harness-agents/ui/plugin
 * @description The agents plugin in the browser.
 */
import { DestroyRef, Injector, inject } from "@angular/core";
import { HarnessPlugin } from "@decaf-ts/harness-core/ui/shell";
import { HARNESS_CHAT_AGENTS } from "@decaf-ts/harness-chat/ui/shell";
import { panel } from "@decaf-ts/ui-decorators/plugin";
import { AgentsSettings } from "../shared/models/AgentsSettings.js";
import en from "./i18n/en.json";
import pt from "./i18n/pt.json";
import { AGENTS_TRANSPORT } from "./transport/agents.transport";
import { chatAgentLoaderOf } from "./transport/chat-agents";
import { AgentsRunConversationPanel, AgentsTalkConversationPanel, AgentsTeamAtWorkPanel } from "./panels";

/**
 * @description The Agents section of the settings, its texts and the chat's agent source
 * @summary The layout draws components, so it is imported when the section is first opened. The
 * settings model is the one of the limits tab, which the layout draws in its own cards; the
 * section is a layout, not the form of the model. While the plugin is on, start binds the callable
 * agents to the chat's `HARNESS_CHAT_AGENTS` source.
 * @class AgentsPlugin
 * @extends HarnessPlugin
 */
@panel({ id: "agents.settings", pluginId: "agents", slot: "sidebar.settings", title: "settings.menu.agents", order: 20 })
export class AgentsPlugin extends HarnessPlugin {
  readonly id = "agents";
  override readonly settingsGroup = "agents";
  override readonly settings = AgentsSettings;
  override readonly texts = { en, pt };
  override readonly panels = [AgentsRunConversationPanel, AgentsTalkConversationPanel, AgentsTeamAtWorkPanel];
  override readonly layout = () => import("./layout/AgentsTabsLayoutModel").then((m) => m.AgentsTabsLayoutModel);

  /** Binds the callable agents to the chat's agent source while the plugin is on. */
  override start(): void {
    const destroyRef = inject(DestroyRef);
    const injector = inject(Injector);
    const source = inject(HARNESS_CHAT_AGENTS);
    destroyRef.onDestroy(
      source.bind(() => chatAgentLoaderOf(injector.get(AGENTS_TRANSPORT))())
    );
  }
}
