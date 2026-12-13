import { provideAppInitializer, inject, type ApplicationConfig } from "@angular/core";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideRouter, withComponentInputBinding } from "@angular/router";
import { provideDecafDynamicComponents, provideDecafI18nConfig } from "@decaf-ts/for-angular";
import { FilesSettings } from "@decaf-ts/harness-files/ui";
import { GenuiSettings } from "@decaf-ts/harness-genui/ui";
import { MemorySettings } from "@decaf-ts/harness-memory/ui";
import { ModlensSettings } from "@decaf-ts/harness-modlens/ui";
import { TerminalSettings } from "@decaf-ts/harness-terminal/ui";
import { WorkflowSettings } from "@decaf-ts/harness-workflow/ui";
import {
  HARNESS_UI_API_BASE,
  HarnessAgentHierarchyPage,
  HarnessAgenticRunPage,
  HarnessAgentLibrary,
  HarnessBoardPage,
  HarnessProjectSettings,
  HarnessProjectsPage,
  HarnessProvidersPage,
  HarnessRunnersPage,
  HarnessUsagePage,
  HarnessWorkflowCanvas,
  HarnessWorkspacesPage,
} from "@decaf-ts/for-angular/harness-ui";
import { provideIonicAngular } from "@ionic/angular/standalone";
import { AGENT_CHAT_TRANSPORT } from "@decaf-ts/for-angular/agent";
import { HarnessAgentChatTransport } from "./transport/harness-agent-chat.transport";
import { ContributionRegistry } from "./plugins/contribution-registry";
import { DummyPluginPanelComponent } from "./plugins/dummy-plugin-panel.component";
import { MarketplacePanelComponent } from "./pages/plugins/marketplace-panel.component";
import { InboxPanelComponent } from "./pages/plugins/inbox-panel.component";
import { AuditPanelComponent } from "./pages/plugins/audit-panel.component";
import { PluginI18nService } from "./plugins/plugin-i18n.service";
import { PluginUiModuleLoader } from "./plugins/plugin-module-loader";
import { ThemeService } from "./plugins/theme.service";
import { harnessApiBaseInterceptor } from "./services/harness-api-base.interceptor";
import { resolveHarnessApiBase } from "./services/harness-api.client";
import { routes } from "./app.routes";
import {
  HARNESS_DYNAMIC_COMPONENTS,
  HARNESS_DYNAMIC_COMPONENTS_TOKEN,
} from "./dynamic-components";

const i18nFlag = (globalThis as Record<string, unknown>)["DECAF__I18N__ENABLED"];
const i18nEnabled = i18nFlag !== "false" && i18nFlag !== false;

/**
 * @description Application providers for the harness web client
 * @summary Configures Ionic in Material mode, the for-angular dynamic-component
 * registry (with the pinned harness component list), HTTP, router input binding,
 * decaf i18n loading from `./assets/i18n/`, the harness
 * `AgentChatTransport` override, and a non-blocking start of the client
 * contribution registry. i18n is disabled only when
 * `globalThis.DECAF__I18N__ENABLED` is the string `"false"` or the boolean
 * `false`.
 * @type {ApplicationConfig}
 * @const appConfig
 * @category Client
 */
export const appConfig: ApplicationConfig = {
  providers: [
    provideIonicAngular({ mode: "md" }),
    ...provideDecafDynamicComponents(),
    {
      provide: HARNESS_DYNAMIC_COMPONENTS_TOKEN,
      useValue: HARNESS_DYNAMIC_COMPONENTS,
    },
    provideHttpClient(withInterceptors([harnessApiBaseInterceptor])),
    { provide: HARNESS_UI_API_BASE, useValue: resolveHarnessApiBase() },
    provideRouter(routes, withComponentInputBinding()),
    provideDecafI18nConfig(
      { fallbackLang: "en", lang: "en" },
      [{ prefix: "./assets/i18n/", suffix: ".json" }],
      false,
      i18nEnabled,
    ),
    { provide: AGENT_CHAT_TRANSPORT, useClass: HarnessAgentChatTransport },
    provideAppInitializer(() => {
      const registry = inject(ContributionRegistry);
      const loader = inject(PluginUiModuleLoader);
      loader.registerStatic("dummy", { DummyPluginPanelComponent });
      loader.registerStatic("extensions.marketplace", {
        HarnessExtensionsMarketplace: MarketplacePanelComponent,
      });
      loader.registerStatic("inbox", {
        HarnessInboxPage: InboxPanelComponent,
      });
      loader.registerStatic("audit", {
        HarnessAuditPage: AuditPanelComponent,
      });
      loader.registerStatic("board", { HarnessBoardPage });
      // `HarnessProjectSettings` is the catalog-registered `settingsSection`
      // component for the projects plugin; the settings page mounts it through
      // the contribution renderer instead of a bespoke route.
      loader.registerStatic("projects", {
        HarnessProjectsPage,
        HarnessProjectSettings,
      });
      loader.registerStatic("providers", { HarnessProvidersPage });
      loader.registerStatic("runners", { HarnessRunnersPage });
      loader.registerStatic("workspaces", { HarnessWorkspacesPage });
      loader.registerStatic("cost", { HarnessUsagePage });
      loader.registerStatic("studio.agents", {
        HarnessAgentLibrary,
        HarnessAgentHierarchyPage,
        HarnessAgenticRunPage,
      });
      loader.registerStatic("studio.workflows", { HarnessWorkflowCanvas });
      // First-party `@panel` settings models ship in each plugin package's
      // `./ui` export. Registering them statically makes the contribution
      // catalog's `component` name resolve to the decorated model, so the panel
      // renders its real model form instead of the "could not be loaded"
      // fallback. This mirrors the other first-party build-time contributions
      // above; the server still serves the same `./ui` module for third-party
      // plugins that ship a browser bundle.
      loader.registerStatic("files", { FilesSettings });
      loader.registerStatic("genui", { GenuiSettings });
      loader.registerStatic("memory", { MemorySettings });
      loader.registerStatic("modlens", { ModlensSettings });
      loader.registerStatic("terminal", { TerminalSettings });
      loader.registerStatic("workflow", { WorkflowSettings });
      void registry.start();
      inject(ThemeService).start();
      inject(PluginI18nService).start();
    }),
  ],
};
