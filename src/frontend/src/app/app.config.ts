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
  DcfHarnessComposerInsertService,
  HARNESS_PREFERENCES_API,
  SKILL_LIBRARY_TRANSPORT,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_API,
  ThemePaletteService,
  requestRightPanelEntry,
} from '@harness/ui';
import { WORKSPACE_FILES_CHAT, WORKSPACE_FILES_EXTRAS, WORKSPACE_FILES_TABS } from '@decaf-ts/harness-files/ui/shell';
import type { IFilesExtrasTransport } from '@decaf-ts/harness-files/ui/shell';
import { FILES_TABS } from './plugins/files-tabs.provider';
import { DcfHarnessFilesChatService } from './plugins/files-chat.provider';
import { provideProvidersChat } from './plugins/providers-chat.provider';
import { BROWSER_PICK_CHAT } from '@decaf-ts/harness-browser/ui/shell';
import { DcfHarnessTerminalPanelService } from '@decaf-ts/harness-terminal/ui/shell';
import { DcfHarnessPluginActivity } from './plugins/plugin-activity.provider';
import { DcfHarnessGitHostService, provideGitHost } from './plugins/git.registration';
import { GENUI_ENGINE_SOURCE, provideGenui } from '@harness/gen-ui';
import { SLOT_REGISTRY } from '@harness/slots';
import { SHELL_SLOTS } from './components/shell/slot.directive';
import { PageSlotsService } from './services/page-slots.service';
import {
  AGENT_CHAT_TRANSPORT,
  AGENT_COMMAND_TRANSPORT,
  AGENT_SKILL_PREVIEW_OPENER,
  AGENT_SKILL_TRANSPORT,
  AgentChatService,
} from '@harness/agent';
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
    {
      provide: GENUI_ENGINE_SOURCE,
      useFactory: (extras: IFilesExtrasTransport) => ({
        async resolve(engine: string): Promise<string | null> {
          if (engine !== 'mermaid') return null;
          try {
            const list = await extras.list();
            if (!list.some((extra) => extra.id === 'mermaid' && extra.state === 'installed')) {
              return null;
            }
            const blob = await extras.file('mermaid', 'mermaid.min.js');
            return URL.createObjectURL(new Blob([blob], { type: 'text/javascript' }));
          } catch {
            return null;
          }
        },
      }),
      deps: [WORKSPACE_FILES_EXTRAS],
    },
    { provide: HARNESS_WORKSPACE_API, useExisting: HarnessApiClient },
    { provide: HARNESS_PREFERENCES_API, useExisting: HarnessApiClient },
    { provide: SKILL_LIBRARY_TRANSPORT, useExisting: HarnessApiClient },
    // Which providers the chat and the preferences see: asked through the providers plugin.
    provideProvidersChat(),
    { provide: AGENT_CHAT_TRANSPORT, useExisting: HarnessAgentChatTransport },
    { provide: AGENT_COMMAND_TRANSPORT, useExisting: HarnessAgentCommandTransport },
    { provide: AGENT_SKILL_TRANSPORT, useExisting: HarnessApiClient },
    // Built at start, so the chips of a session come back with no files tab open.
    provideAppInitializer(() => void inject(DcfHarnessFilesChatService)),
    // Built at start, so the right panel knows which plugins are off before a card opens.
    provideAppInitializer(() => void inject(DcfHarnessPluginActivity)),
    // Built at start, so terminals of the agent and pinned ones get tabs with no terminal tab open.
    provideAppInitializer(() => void inject(DcfHarnessTerminalPanelService)),
    { provide: WORKSPACE_FILES_CHAT, useExisting: DcfHarnessFilesChatService },
    { provide: WORKSPACE_FILES_TABS, useValue: FILES_TABS },
    { provide: BROWSER_PICK_CHAT, useExisting: DcfHarnessComposerInsertService },
    // What the git screens ask of the application: files, diffs and worktree sessions.
    provideGitHost(),
    // Built at start: a new session asks it first (`autoIsolate`), whether or not a git screen loaded.
    provideAppInitializer(() => void inject(DcfHarnessGitHostService)),
    {
      provide: AGENT_SKILL_PREVIEW_OPENER,
      useValue: (name: string) => requestRightPanelEntry('skill.source', { name }),
    },
    AgentChatService,
  ],
};
