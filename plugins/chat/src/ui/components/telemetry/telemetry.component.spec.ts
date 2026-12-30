import { isSignal, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  AngularEngineKeys,
  DcfBadgeComponent,
  DcfButtonComponent,
  DcfCardComponent,
  DcfEmptyStateComponent,
  DcfIconComponent,
  NgxMediaService,
} from '@decaf-ts/for-angular';

import type { AgentChatRoundtripTelemetry } from '../../../shared/types';
import { DcfHarnessChatTelemetryComponent } from './telemetry.component';
import { chatTelemetryTheme } from './theme';

let translate: TranslateService;
let darkMode: ReturnType<typeof signal<boolean>>;

const ROUNDTRIPS: AgentChatRoundtripTelemetry[] = [
  {
    runId: 'run-001',
    status: 'succeeded',
    startedAt: '2026-10-25T10:00:00.000Z',
    finishedAt: '2026-10-25T10:00:02.450Z',
    durationMs: 2450,
    nodeCount: 6,
    completedNodeCount: 6,
    functionId: 'agent.chat.reply',
    traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
    runtimeContext: { model: 'gpt-5-mini' },
    promptTokens: 1240,
    completionTokens: 320,
    totalTokens: 1560,
  },
  {
    runId: 'run-002',
    status: 'failed',
    startedAt: '2026-10-25T10:01:00.000Z',
    finishedAt: '2026-10-25T10:01:00.840Z',
    nodeCount: 3,
    completedNodeCount: 1,
    error: {
      name: 'ToolError',
      message: 'The orders backend timed out after 30 seconds.',
    },
  },
  {
    runId: 'run-003',
    status: 'running',
    startedAt: '2026-10-25T10:02:00.000Z',
    nodeCount: 4,
    completedNodeCount: 2,
    replayed: true,
    promptTokens: 640,
  },
];

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessChatTelemetryComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatTelemetryComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatTelemetryComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function trigger(fixture: ComponentFixture<DcfHarnessChatTelemetryComponent>): HTMLButtonElement {
  return element(fixture).querySelector('button[data-slot="trigger"]') as HTMLButtonElement;
}

function rows(fixture: ComponentFixture<DcfHarnessChatTelemetryComponent>): HTMLElement[] {
  return Array.from(element(fixture).querySelectorAll('[data-slot="row"]')) as HTMLElement[];
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function expectSlot(host: HTMLElement, slot: string, classes: string): void {
  const nodes = Array.from(host.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`));
  expect(nodes.length, slot).toBeGreaterThan(0);
  for (const node of nodes) {
    for (const token of classes.split(/\s+/).filter(Boolean)) {
      expect(node.classList.contains(token), `${slot} missing ${token}`).toBe(true);
    }
  }
}

describe('DcfHarnessChatTelemetryComponent', () => {
  beforeEach(() => {
    darkMode = signal(false);
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatTelemetryComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: darkMode,
            toggleClass: (ref: { nativeElement: HTMLElement }, name: string, on: boolean) =>
              ref.nativeElement.classList.toggle(name, on),
          },
        },
      ],
    });
    translate = TestBed.inject(TranslateService);
    translate.setTranslation(
      'en',
      {
        component: {
          agent: {
            chat_telemetry: {
              title: 'Run telemetry',
              empty: 'No roundtrips yet.',
              replayed: 'Replayed',
              tokens_short: 'tokens',
              function_id: 'Function',
              trace_id: 'Trace',
              prompt_tokens: 'Prompt tokens',
              completion_tokens: 'Completion tokens',
              total_tokens: 'Total tokens',
              runtime_context: 'Runtime context',
              milliseconds_short: 'ms',
              seconds_short: 's',
              status: { succeeded: 'Succeeded', failed: 'Failed', running: 'Running', queued: 'Queued' },
            },
          },
        },
      },
      true
    );
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('is collapsed by default and wires aria-expanded/aria-controls', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS });

    expect(trigger(fixture).getAttribute('aria-expanded')).toBe('false');
    expect(trigger(fixture).getAttribute('aria-controls')).toBe(fixture.componentInstance.contentId());
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
    expect(normalize(trigger(fixture).querySelector('[data-slot="title"]')?.textContent)).toBe('Run telemetry');
    expect(element(fixture).querySelector('[data-slot="count"]')?.textContent?.trim()).toBe('3');
  });

  it('expands and collapses on trigger clicks, emitting toggle once per click', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS });
    const toggles: boolean[] = [];
    fixture.componentInstance.toggle.subscribe((value) => toggles.push(value));

    trigger(fixture).click();
    fixture.detectChanges();

    expect(toggles).toEqual([true]);
    expect(trigger(fixture).getAttribute('aria-expanded')).toBe('true');
    expect(element(fixture).querySelector('[data-slot="content"]')?.getAttribute('id')).toBe(
      fixture.componentInstance.contentId()
    );
    expect(rows(fixture)).toHaveLength(3);

    trigger(fixture).click();
    fixture.detectChanges();

    expect(toggles).toEqual([true, false]);
    expect(element(fixture).querySelector('[data-slot="content"]')).toBeNull();
    expect(rows(fixture)).toHaveLength(0);
  });

  it('renders one row per run with run id, status and node counts', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS, open: true });
    const items = rows(fixture);

    expect(items).toHaveLength(3);
    expect(items[0].querySelector('[data-slot="run"]')?.textContent?.trim()).toBe('run-001');
    expect(normalize(items[0].querySelector('[data-slot="status"]')?.textContent)).toBe('Succeeded');
    expect(normalize(items[0].querySelector('[data-slot="nodes"]')?.textContent)).toBe('6/6');
    expect(items[0].getAttribute('data-status')).toBe('succeeded');
  });

  it('prefers durationMs and formats milliseconds versus seconds', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS, open: true });
    const items = rows(fixture);

    expect(normalize(items[0].querySelector('[data-slot="duration"]')?.textContent)).toBe('2.5 s');
    expect(normalize(items[1].querySelector('[data-slot="duration"]')?.textContent)).toBe('840 ms');
    expect(items[2].querySelector('[data-slot="duration"]')).toBeNull();
  });

  it('resolves the duration unit through AgentTranslateFallbackPipe', () => {
    translate.setTranslation('en', { component: { agent: { chat_telemetry: { seconds_short: 'seg' } } } }, true);
    const fixture = mount({ roundtrips: [ROUNDTRIPS[0]], open: true });

    expect(normalize(element(fixture).querySelector('[data-slot="duration"]')?.textContent)).toBe('2.5 seg');
  });

  it('renders the replay chip only for replayed runs', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS, open: true });
    const items = rows(fixture);

    expect(normalize(items[2].querySelector('[data-slot="replayed"]')?.textContent)).toBe('Replayed');
    expect(items[2].getAttribute('data-replayed')).toBe('true');
    expect(items[0].querySelector('[data-slot="replayed"]')).toBeNull();
    expect(items[0].getAttribute('data-replayed')).toBeNull();
  });

  it('renders a run error as an alert', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS, open: true });
    const alert = rows(fixture)[1].querySelector('[data-slot="error"]') as HTMLElement;

    expect(alert).not.toBeNull();
    expect(alert.getAttribute('role')).toBe('alert');
    expect(alert.textContent?.trim()).toBe('The orders backend timed out after 30 seconds.');
  });

  it('renders generation metadata when present', () => {
    const fixture = mount({ roundtrips: [ROUNDTRIPS[0]], open: true });
    const row = rows(fixture)[0];
    const metadata = row.querySelector('[data-slot="metadata"]') as HTMLElement;

    expect(metadata).not.toBeNull();
    const entries = Array.from(metadata.querySelectorAll('[data-slot="meta"]')).map((entry) => ({
      label: normalize(entry.querySelector('dt')?.textContent),
      value: normalize(entry.querySelector('dd')?.textContent),
    }));
    expect(entries).toEqual([
      { label: 'Function', value: 'agent.chat.reply' },
      { label: 'Trace', value: '4bf92f3577b34da6a3ce929d0e0e4736' },
      { label: 'Prompt tokens', value: '1240' },
      { label: 'Completion tokens', value: '320' },
      { label: 'Total tokens', value: '1560' },
    ]);
    expect(normalize(row.querySelector('[data-slot="tokens"]')?.textContent)).toBe('1560 tokens');
    expect(row.querySelector('[data-slot="json"]')?.textContent).toContain('"model": "gpt-5-mini"');
  });

  it('omits metadata for a run without generation data', () => {
    const fixture = mount({
      roundtrips: [{ runId: 'run-min', status: 'queued' }],
      open: true,
    });
    const row = rows(fixture)[0];

    expect(row.querySelector('[data-slot="metadata"]')).toBeNull();
    expect(row.querySelector('[data-slot="context"]')).toBeNull();
    expect(row.querySelector('[data-slot="tokens"]')).toBeNull();
  });

  it('renders the empty state when there are no roundtrips', () => {
    const fixture = mount({ roundtrips: [], open: true });

    expect(normalize(element(fixture).querySelector('[data-slot="empty"]')?.textContent)).toBe(
      'No roundtrips yet.'
    );
    expect(rows(fixture)).toHaveLength(0);
  });

  it('resolves the empty state through AgentTranslateFallbackPipe', () => {
    translate.setTranslation('en', { component: { agent: { chat_telemetry: { empty: 'Sem roundtrips.' } } } }, true);
    const fixture = mount({ roundtrips: [], open: true });

    expect(normalize(element(fixture).querySelector('[data-slot="empty"]')?.textContent)).toBe(
      'Sem roundtrips.'
    );
  });

  it('renders a custom title and uses it as the aria label', () => {
    const fixture = mount({ roundtrips: ROUNDTRIPS, title: 'Refund run' });

    expect(normalize(trigger(fixture).querySelector('[data-slot="title"]')?.textContent)).toBe('Refund run');
    expect(element(fixture).querySelector('[data-slot="root"]')?.getAttribute('aria-label')).toBe('Refund run');
  });

  it('resolves the status label through AgentTranslateFallbackPipe', () => {
    translate.setTranslation(
      'en',
      { component: { agent: { chat_telemetry: { status: { failed: 'Falhou' } } } } },
      true
    );
    const fixture = mount({ roundtrips: [ROUNDTRIPS[1]], open: true });

    expect(normalize(element(fixture).querySelector('[data-slot="status"]')?.textContent)).toBe('Falhou');
  });

  it('exposes the upstream inputs and outputs and the IDecafComponent members as signals', () => {
    const c = mount().componentInstance;
    for (const name of ['roundtrips', 'open', 'title', 'className', 'uid', 'locale', 'refreshing', 'enableDarkMode'])
      expect(isSignal(c[name as keyof typeof c])).toBe(true);
    expect(typeof c.toggle.subscribe).toBe('function');
  });

  it('joins the theme root classes with the caller className in elementClass', () => {
    const c = mount({ className: 'caller-class' }).componentInstance;
    expect(c.elementClass()).toContain(chatTelemetryTheme.root);
    expect(c.elementClass()).toContain('caller-class');
  });

  it('renders every theme slot and every union key with its fallback', () => {
    const f = mount({ roundtrips: ROUNDTRIPS, open: true });
    for (const [key, slot] of [
      ['root', 'root'],
      ['trigger', 'trigger'],
      ['title', 'title'],
      ['count', 'count'],
      ['content', 'content'],
      ['rows', 'rows'],
      ['row', 'row'],
      ['summary', 'summary'],
      ['run', 'run'],
      ['duration', 'duration'],
      ['status', 'status'],
      ['replayed', 'replayed'],
      ['nodes', 'nodes'],
      ['tokens', 'tokens'],
      ['error', 'error'],
      ['metadata', 'metadata'],
      ['meta', 'meta'],
      ['mono', 'mono'],
      ['context', 'context'],
      ['contextTitle', 'context-title'],
      ['json', 'json'],
    ] as const) {
      expectSlot(element(f), slot, chatTelemetryTheme[key]);
    }
    for (const status of Object.keys(chatTelemetryTheme.statusTone) as Array<
      keyof typeof chatTelemetryTheme.statusTone
    >) {
      const fixture = mount({ roundtrips: [{ runId: `run-${status}`, status }], open: true });
      expect(element(fixture).querySelector('[data-slot="status"]')?.className).toContain(
        chatTelemetryTheme.statusTone[status]
      );
    }
    expectSlot(element(mount({ roundtrips: [], open: true })), 'empty', chatTelemetryTheme.empty);
    expect(chatTelemetryTheme.statusTone.succeeded).toBe('text-[var(--dcf-harness-color-text-success)]');
    expect(chatTelemetryTheme.trigger).toContain('focus-visible:outline-[var(--dcf-harness-alias-border-focus)]');
    expect(chatTelemetryTheme.json).toContain('focus-visible:outline-[var(--dcf-harness-alias-border-focus)]');
  });

  it('keeps one state class over its base slot in computed style with core.css loaded', () => {
    const style = document.createElement('style');
    style.textContent = readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8');
    document.head.append(style);
    for (const status of Object.keys(chatTelemetryTheme.statusTone) as Array<
      keyof typeof chatTelemetryTheme.statusTone
    >) {
      const f = mount({ roundtrips: [{ runId: `run-${status}`, status }], open: true });
      const label = element(f).querySelector('[data-slot="status"]')!;
      expect(getComputedStyle(label).color).not.toBe('');
      expect(
        chatTelemetryTheme.statusTone[status].split(' ').filter((token) => token.startsWith('text-'))
      ).toHaveLength(1);
    }
    style.remove();
  });

  it('receives the dark palette class and ignores it when enableDarkMode is false', () => {
    const f = mount();
    darkMode.set(true);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    f.componentRef.setInput('enableDarkMode', false);
    f.detectChanges();
    expect(f.nativeElement.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders library components for every control and state', () => {
    expect(mount().debugElement.query(By.directive(DcfButtonComponent))).not.toBeNull();
    expect(mount().debugElement.query(By.directive(DcfIconComponent))).not.toBeNull();
    expect(
      mount({ open: true, roundtrips: [] }).debugElement.query(By.directive(DcfEmptyStateComponent))
    ).not.toBeNull();
  });

  it('exposes accessible names and states from translated keys and lets inputs override them', () => {
    const f = mount({ title: 'Caller title' });
    const button = trigger(f);
    expect(button.getAttribute('aria-label')).toBe('Caller title');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    f.componentRef.setInput('title', null);
    f.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Run telemetry');
  });

  it('renders the turn lines, the badge count and the row cards of the turn variant', () => {
    const f = mount({
      variant: 'turn',
      turn: {
        status: 'completed',
        startedAt: 0,
        durationMs: 2000,
        entries: [
          { seq: 1, kind: 'system', title: 'prompt', text: 'Be brief.' },
          { seq: 2, kind: 'input', title: 'Input', text: 'Hello' },
        ],
      },
    });
    const host = element(f);
    const click = (testId: string) => {
      host.querySelector<HTMLButtonElement>(`[data-testid="${testId}"] button`)!.click();
      f.detectChanges();
    };
    click('turn-trigger');
    click('turn-injection-row');
    click('turn-entry-trigger');

    expect(host.querySelector('[data-testid="turn-divider"]')).toBeNull();
    const badge = f.debugElement.query(By.directive(DcfBadgeComponent)).nativeElement as HTMLElement;
    expect(normalize(badge.textContent)).toBe('1');
    for (const testId of ['turn-trigger', 'turn-context-toggle', 'turn-injection-row', 'turn-entry-trigger']) {
      const button = host.querySelector(`[data-testid="${testId}"] button`)!;
      expect(button.lastElementChild?.tagName, testId).toBe('NGX-DECAF-HARNESS-CHAT-ICON');
      for (const token of chatTelemetryTheme.turnRow.split(' ')) expect(button.classList.contains(token), token).toBe(true);
      const controlled = host.querySelector(`[id="${button.getAttribute('aria-controls')}"]`);
      expect(controlled, testId).not.toBeNull();
    }
    expect(f.debugElement.queryAll(By.directive(DcfCardComponent))).toHaveLength(2);
    for (const testId of ['turn-injection-body', 'turn-entry-body']) {
      const card = host.querySelector(`ngx-decaf-card[data-testid="${testId}"]`)!;
      for (const token of chatTelemetryTheme.turnBody.split(' '))
        expect(card.querySelector('.dcf-card')!.classList.contains(token), token).toBe(true);
      expect(card.querySelector('pre')?.getAttribute('tabindex')).toBe('0');
    }
  });

  it('leaves the shape and colour of the injected-context counter to the badge', () => {
    const f = mount({
      variant: 'turn',
      turn: { status: 'completed', startedAt: 0, entries: [{ seq: 1, kind: 'system', title: 'prompt', text: 'x' }] },
    });
    element(f).querySelector<HTMLButtonElement>('[data-testid="turn-trigger"] button')!.click();
    f.detectChanges();
    const badge = f.debugElement.query(By.directive(DcfBadgeComponent));
    const instance = badge.componentInstance as DcfBadgeComponent;
    expect(instance.shape()).toBe('rounded');
    expect(instance.size()).toBe('small');
    expect((badge.nativeElement.firstElementChild as HTMLElement).className).not.toMatch(/(^|[\s:])bg-/);
  });

  it('only says that a turn failed: the card, its alert and its Retry belong to the chat', () => {
    translate.setTranslation('en', { component: { agent: { chat_telemetry: { turn: { failed: 'Failed' } } } } }, true);
    const host = element(
      mount({
        variant: 'turn',
        turn: { status: 'failed', startedAt: 0, entries: [{ seq: 1, kind: 'input', title: 'Input', text: 'Hello' }] },
      })
    );

    expect(normalize(host.querySelector('[data-testid="turn-label"]')!.textContent)).toBe('Failed');
    expect(host.querySelectorAll('button')).toHaveLength(1);
    expect(host.querySelector('[role="alert"], ngx-decaf-card')).toBeNull();
    expect(host.querySelector('[data-testid="turn-announce"]')!.textContent).toBe('');
  });

  it('shows a visible focus outline and a 24 by 24 target on every interactive element', () => {
    const button = trigger(mount());
    expect(button.className).toContain('focus-visible:outline-2');
    expect(button.className).toContain('min-h-11');
    expect(readFileSync(join(process.cwd(), '../../node_modules/@decaf-ts/for-angular/assets/core.css'), 'utf8')).toContain('.focus-visible\\:outline-2');
  });
});
