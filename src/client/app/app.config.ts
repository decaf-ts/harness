import { provideAppInitializer, inject, type ApplicationConfig } from "@angular/core";
import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { provideRouter, withComponentInputBinding } from "@angular/router";
import { provideDecafDynamicComponents, provideDecafI18nConfig } from "@decaf-ts/for-angular";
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
      void registry.start();
      inject(ThemeService).start();
      inject(PluginI18nService).start();
    }),
  ],
};
