import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import {
  CPTKN,
  provideDecafDarkMode,
  provideDecafDynamicComponents,
  provideDecafI18nConfig,
  provideDecafMenu,
  provideDecafPageTransition,
  provideDecafRoutes,
} from '@decaf-ts/for-angular';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HARNESS_CHAT_ENGINE,
  HARNESS_PREFERENCES_API,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_API,
  ThemePaletteService,
  requestRightPanelEntry,
} from '@harness/ui';
import { provideHarnessFiles } from '@decaf-ts/harness-files/ui/shell';
import { provideHarnessProviders } from '@decaf-ts/harness-providers/ui/shell';
import { provideHarnessPlugins } from '@decaf-ts/harness-core/ui/shell';
import { HARNESS_PLUGINS } from './plugins/plugins.generated';
import { DcfHarnessPluginActivity } from './plugins/plugin-activity.provider';
import { provideGenui } from '@harness/gen-ui';
import { SLOT_REGISTRY } from '@harness/slots';
import { SHELL_SLOTS } from './components/shell/slot.directive';
import { PageSlotsService } from './services/page-slots.service';
import {
  AGENT_CHAT_TRANSPORT,
  AGENT_COMMAND_TRANSPORT,
  AGENT_SKILL_PREVIEW_OPENER,
  AGENT_SKILL_TRANSPORT,
  AgentChatService,
} from '@decaf-ts/harness-chat/ui/shell';
import { AppRoutes } from './AppRoutes';
import { IonicRouteStrategy } from '@ionic/angular';
import { harnessApiBaseInterceptor } from './services/harness-api-base.interceptor';
import { resolveHarnessApiBase, resolveHarnessApiToken } from './services/harness-api.client';
import { HarnessAgentChatTransport } from './transport/harness-agent-chat.transport';
import { HarnessAgentCommandTransport } from './transport/harness-agent-command.transport';
import { HarnessApiClient } from './services/harness-api.client';

export const AppName = 'Harness';

export const appConfig: ApplicationConfig = {
  providers: [
    // ponytail: no provideDecafEnvironment/provideDecafDbAdapter yet; add them with src/environments and the data layer.
    { provide: CPTKN, useValue: provideDecafDynamicComponents() },
    provideAppInitializer(() => {
      const registry = inject(SLOT_REGISTRY);
      for (const slot of SHELL_SLOTS) {
        const key = `shell.${slot}`;
        if (!registry.spec(key)) {
          registry.declare(key, { kind: slot === 'right' ? 'list' : 'single' }, 'app-root-shell');
        }
      }
      inject(PageSlotsService);
      inject(ThemePaletteService);
    }),
    provideDecafPageTransition(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideDecafDarkMode(),
    ...provideDecafI18nConfig({ fallbackLang: 'en', lang: 'en' }, [{ prefix: './assets/i18n/', suffix: '.json' }]),
    provideDecafMenu(),
    provideDecafRoutes(AppRoutes, { reuseStrategy: IonicRouteStrategy }),
    provideHttpClient(withInterceptors([harnessApiBaseInterceptor])),
    { provide: HARNESS_UI_API_BASE, useFactory: () => resolveHarnessApiBase() },
    { provide: HARNESS_UI_API_TOKEN, useValue: resolveHarnessApiToken },
    ...provideGenui({
      actionUrl: `${resolveHarnessApiBase()}/genui/actions`,
      assetBaseUrl: `${resolveHarnessApiBase()}/genui/assets`,
    }),
    { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
    { provide: HARNESS_PREFERENCES_API, useExisting: HarnessApiClient },
    provideHarnessProviders(),
    provideHarnessFiles(),
    { provide: AGENT_CHAT_TRANSPORT, useExisting: HarnessAgentChatTransport },
    { provide: AGENT_COMMAND_TRANSPORT, useExisting: HarnessAgentCommandTransport },
    { provide: AGENT_SKILL_TRANSPORT, useExisting: HarnessApiClient },
    // Built at start, so the right panel knows which plugins are off before a card opens.
    provideAppInitializer(() => void inject(DcfHarnessPluginActivity)),
    provideHarnessPlugins(HARNESS_PLUGINS),
    {
      provide: AGENT_SKILL_PREVIEW_OPENER,
      useValue: (name: string) => requestRightPanelEntry('skill.source', { name }),
    },
    AgentChatService,
    { provide: HARNESS_CHAT_ENGINE, useExisting: AgentChatService },
  ],
};
