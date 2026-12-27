/**
 * @module harness-chat/ui/components/chat/two-chats.spec
 * @summary Two whole chats on one page, each made from `HARNESS_CHAT_PARTS` and bound to its own host.
 */
import { ApplicationRef, ElementRef, EnvironmentInjector, createComponent, createEnvironmentInjector, signal, type ComponentRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NgxMediaService, NgxTranslateService } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HarnessPreferencesService } from '@harness/ui';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { provideHarnessChat } from '../../provide';
import { AgentChatService } from '../../services/AgentChatService';
import { DcfHarnessClientCommandsService } from '../../services/harness-client-commands.service';
import { HARNESS_CHAT_PARTS } from '../../tokens/agent-chat.tokens';
import { DcfHarnessChatComponent } from './chat.component';
import type { HarnessChatHost } from './host';
import { fakeHost } from './testing';

class FakeTransport {
  send = vi.fn(async () => ({ runId: 'run' }));
  replay = vi.fn(async () => undefined);
  cancel = vi.fn(async () => undefined);
}

/** A catalogue with one command named after the conversation that asked for it. */
class FakeCommands {
  async list(sessionId?: string) {
    return [{ id: `only-${sessionId}`, name: `only-${sessionId}`, description: '', enabled: true, available: true }];
  }
  onCatalogChange = () => () => undefined;
}

class FakeSkills {
  catalog = async () => [];
  source = vi.fn();
}

interface Pane {
  readonly injector: EnvironmentInjector;
  readonly host: ReturnType<typeof fakeHost>;
  readonly view: ComponentRef<DcfHarnessChatComponent>;
  readonly element: HTMLElement;
}

const panes: Pane[] = [];

async function flush(): Promise<void> {
  for (let index = 0; index < 4; index += 1) {
    TestBed.tick();
    await new Promise((resolve) => setTimeout(resolve));
  }
}

/** One chat on the page, with its own injector and host. */
async function mount(sessionId: string): Promise<Pane> {
  const parent = TestBed.inject(EnvironmentInjector);
  const injector = createEnvironmentInjector([...TestBed.inject(HARNESS_CHAT_PARTS)], parent);
  const chat = injector.get(AgentChatService);
  chat.configure({ sessionId });
  chat.reset();
  const host = fakeHost(vi.fn as never);
  host.sessionId.set(sessionId);
  const view = createComponent(DcfHarnessChatComponent, { environmentInjector: injector });
  view.setInput('host', host as unknown as HarnessChatHost);
  TestBed.inject(ApplicationRef).attachView(view.hostView);
  const element = view.location.nativeElement as HTMLElement;
  document.body.appendChild(element);
  const pane = { injector, host, view, element };
  panes.push(pane);
  await flush();
  return pane;
}

function close(pane: Pane): void {
  panes.splice(panes.indexOf(pane), 1);
  pane.view.destroy();
  pane.element.remove();
  pane.injector.destroy();
}

async function type(pane: Pane, value: string): Promise<void> {
  const area = pane.element.querySelector<HTMLTextAreaElement>('ngx-decaf-text-area textarea')!;
  area.value = value;
  area.setSelectionRange(value.length, value.length);
  area.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
}

const rows = (pane: Pane): string[] =>
  [...pane.element.querySelectorAll('[data-testid^="chat-slash-command-only-"]')].map((row) =>
    row.getAttribute('data-testid')!.replace('chat-slash-command-', '')
  );

describe('two chats in one page', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatComponent, TranslateModule.forRoot()],
      providers: [
        // The application's three are provided in the root.
        FakeTransport,
        FakeCommands,
        FakeSkills,
        provideHarnessChat({ transport: FakeTransport as never, commands: FakeCommands as never, skills: FakeSkills as never, openSkill: () => undefined }),
        {
          provide: HarnessPreferencesService,
          useValue: {
            branding: signal({ heroHeadline: '', heroBadge: '' }),
            generalDefaults: GENERAL_VALUES,
            general: signal({ ...GENERAL_VALUES }),
            workspace: signal({ turnRailThreshold: 5 }),
          },
        },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: signal(false),
            toggleClass: (element: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              element.nativeElement.classList.toggle(name, enabled),
          },
        },
      ],
    });
  });

  afterEach(() => {
    for (const pane of [...panes]) close(pane);
    TestBed.resetTestingModule();
  });

  it('each chat has the commands of its own conversation', async () => {
    const a = await mount('s-a');
    const b = await mount('s-b');
    await type(a, '/');
    await type(b, '/');
    expect(rows(a)).toEqual(['only-s-a']);
    expect(rows(b)).toEqual(['only-s-b']);
  });

  it('/context goes to its own meter, also after the other chat is gone', async () => {
    const a = await mount('s-a');
    const b = await mount('s-b');
    for (const pane of [a, b]) pane.host.contextReading.set({ used: 10, window: 100 });
    await flush();
    const run = (pane: Pane) => {
      const command = pane.injector
        .get(DcfHarnessClientCommandsService)
        .commands()
        .find((entry) => entry.name === 'context')!;
      if (command.ui.kind === 'action') command.ui.run({ sessionId: null });
    };
    const meter = (pane: Pane) => pane.element.querySelector('[data-testid="chat-context-meter"]');
    run(a);
    expect(document.activeElement).toBe(meter(a));
    run(b);
    expect(document.activeElement).toBe(meter(b));

    close(a);
    (document.activeElement as HTMLElement).blur();
    run(b);
    expect(document.activeElement).toBe(meter(b));
  });
});
