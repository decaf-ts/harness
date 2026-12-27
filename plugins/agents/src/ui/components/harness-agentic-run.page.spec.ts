import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { of, throwError } from 'rxjs';

import { HarnessAgenticRunPage } from './harness-agentic-run.page';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import type { AgenticSessionMeta } from '@decaf-ts/harness-core/ui/common';
import { en, pt } from '@harness/testing/catalogs';
import { agentProfileView, agenticRunView, agenticSessionEvent } from '@harness/testing/harness-fixtures';
import {
  createFakeHarnessApi,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
  settleFixture,
} from '@harness/testing/harness-ui-testing';

const EN = en as unknown as { harness: { studio: { agentic: unknown } } };
const PT = pt as unknown as { harness: { studio: { agentic: unknown } } };

function valueOf(catalog: { harness: { studio: { agentic: unknown } } }, path: string): string {
  return path.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], catalog) as string;
}

function t(path: string): string {
  return valueOf(EN, path);
}

const SESSIONS: AgenticSessionMeta[] = [
  {
    sessionId: 's-root',
    parentSessionId: null,
    agentId: 'agent-root',
    label: 'Orchestrator',
    depth: 0,
  },
  {
    sessionId: 's-child-a',
    parentSessionId: 's-root',
    agentId: 'agent-researcher',
    label: 'Researcher',
    depth: 1,
  },
  {
    sessionId: 's-child-b',
    parentSessionId: 's-root',
    agentId: 'agent-writer',
    label: 'Writer',
    depth: 1,
  },
];

describe('HarnessAgenticRunPage', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let updates: {
    observed: Array<{ name: string; id: string; changed: (data?: unknown) => void }>;
    stop: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    api = createFakeHarnessApi();
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Orchestrator' })]));
    updates = {
      observed: [],
      stop: vi.fn(),
      observe(name: string, id: string, changed: (data?: unknown) => void) {
        updates.observed.push({ name, id, changed });
        queueMicrotask(() => changed());
        return updates.stop;
      },
    } as never;

    TestBed.configureTestingModule({
      imports: [HarnessAgenticRunPage],
      providers: [
        ...harnessTestProviders(api),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        provideTranslateService(),
        provideRouter([]),
      ],
    });

    const translate = TestBed.inject(TranslateService);
    translate.setDefaultLang('en');
    translate.use('en');
    translate.setTranslation('en', en, true);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<HarnessAgenticRunPage> {
    return mountHarness(HarnessAgenticRunPage, inputs);
  }

  /** Lets the updates read settle, then runs change detection. */
  async function settle(fixture: ComponentFixture<HarnessAgenticRunPage>): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
    fixture.detectChanges();
    await settleFixture(fixture);
  }

  function byTestId(fixture: ComponentFixture<HarnessAgenticRunPage>, id: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${id}"]`);
  }

  function innerButton(host: HTMLElement | null, label: string): HTMLButtonElement {
    expect(host, label).not.toBeNull();
    const control = host!.querySelector<HTMLButtonElement>('button');
    expect(control, `inner button of ${label}`).not.toBeNull();
    return control!;
  }

  function button(fixture: ComponentFixture<HarnessAgenticRunPage>, id: string): HTMLButtonElement {
    return innerButton(byTestId(fixture, id), id);
  }

  function delegationButton(fixture: ComponentFixture<HarnessAgenticRunPage>, sessionId: string): HTMLButtonElement {
    const item = harnessRoot(fixture).querySelector(`[role="treeitem"][data-session-id="${sessionId}"]`) as HTMLElement;
    const host = item.querySelector('[data-testid="agentic-delegation"]') as HTMLElement | null;
    return innerButton(host, 'agentic-delegation');
  }

  it('renders the idle team-run surface', async () => {
    const fixture = mount();

    expect(byTestId(fixture, 'studio-agentic-page')).not.toBeNull();
    const idle = byTestId(fixture, 'agentic-idle');
    expect(idle).not.toBeNull();
    expect(normalizeText(idle!.textContent)).toBe(t('harness.studio.agentic.tree.empty'));
    const status = byTestId(fixture, 'agentic-status');
    expect(status?.getAttribute('data-status')).toBe('idle');
    expect(normalizeText(status?.textContent)).toBe(t('harness.studio.agentic.status.idle'));

    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('starts a run and shows the running status', async () => {
    const fixture = mount();
    fixture.componentInstance.request.set('Summarise the repository');
    fixture.detectChanges();

    const run = button(fixture, 'agentic-run');
    expect(run.disabled).toBe(false);
    run.click();
    await settle(fixture);

    expect(api.startAgenticRun).toHaveBeenCalledWith({
      rootAgentId: 'agent-1',
      prompt: 'Summarise the repository',
    });
    const status = byTestId(fixture, 'agentic-status');
    expect(status?.getAttribute('data-status')).toBe('running');
    expect(normalizeText(status?.textContent)).toBe(t('harness.studio.agentic.status.running'));
    expect(byTestId(fixture, 'agentic-error')).toBeNull();
  });

  it('renders the delegation tree from the run sessions (root plus two children)', async () => {
    api.agenticRun.mockReturnValue(
      of(
        agenticRunView({
          runId: 'run-9',
          rootSessionId: 's-root',
          rootAgentId: 'agent-root',
          sessions: SESSIONS,
        })
      )
    );

    const fixture = mount({ runId: 'run-9' });
    await settle(fixture);

    expect(api.agenticRun).toHaveBeenCalledWith('run-9');
    expect(byTestId(fixture, 'agentic-idle')).toBeNull();

    const items = Array.from(harnessRoot(fixture).querySelectorAll('[role="treeitem"]')) as HTMLElement[];
    expect(items).toHaveLength(3);

    const rows = items.map((item) => ({
      sessionId: item.getAttribute('data-session-id'),
      depth: item.getAttribute('data-depth'),
      agentId: item.getAttribute('data-agent-id'),
      level: item.getAttribute('aria-level'),
      label: normalizeText(item.querySelector('[data-slot="node-label"]')?.textContent),
    }));

    expect(rows[0]).toMatchObject({
      sessionId: 's-root',
      depth: '0',
      agentId: 'agent-root',
      level: '1',
      label: 'Orchestrator',
    });
    expect(rows[1]).toMatchObject({
      sessionId: 's-child-a',
      depth: '1',
      agentId: 'agent-researcher',
      level: '2',
      label: 'Researcher',
    });
    expect(rows[2]).toMatchObject({
      sessionId: 's-child-b',
      depth: '1',
      agentId: 'agent-writer',
      level: '2',
      label: 'Writer',
    });
  });

  it('opens a child conversation from its durable session events', async () => {
    api.agenticRun.mockReturnValue(
      of(
        agenticRunView({
          runId: 'run-9',
          rootSessionId: 's-root',
          sessions: SESSIONS,
        })
      )
    );
    api.sessionEvents.mockImplementation((sessionId: string) => {
      if (sessionId === 's-child-a') {
        return of([
          agenticSessionEvent({
            id: 's-child-a:1',
            sessionId: 's-child-a',
            seq: 1,
            type: 'user/message',
            payload: { content: 'Child question' },
          }),
          agenticSessionEvent({
            id: 's-child-a:2',
            sessionId: 's-child-a',
            seq: 2,
            type: 'assistant/message',
            payload: { message: { content: 'Child answer' } },
          }),
        ]);
      }
      return of([
        agenticSessionEvent({
          id: `${sessionId}:1`,
          sessionId,
          seq: 1,
          type: 'user/message',
          payload: { content: 'Root question' },
        }),
      ]);
    });

    const fixture = mount({ runId: 'run-9' });
    await settle(fixture);

    expect(api.sessionEvents).toHaveBeenCalledWith('s-root');
    expect(normalizeText(byTestId(fixture, 'agentic-transcript')!.textContent)).toContain('Root question');

    delegationButton(fixture, 's-child-a').click();
    await settle(fixture);

    expect(api.sessionEvents).toHaveBeenCalledWith('s-child-a');
    const meta = byTestId(fixture, 'agentic-conversation-meta');
    expect(normalizeText(meta?.textContent)).toContain('Researcher');
    const transcript = normalizeText(byTestId(fixture, 'agentic-transcript')!.textContent);
    expect(transcript).toContain('Child question');
    expect(transcript).toContain('Child answer');
    expect(transcript).not.toContain('Root question');

    const messages = Array.from(
      harnessRoot(fixture).querySelectorAll('[data-testid="agentic-message"]')
    ) as HTMLElement[];
    expect(messages.map((message) => message.getAttribute('data-role'))).toEqual(['user', 'assistant']);
  });

  it('cancels a running run through the stop button', async () => {
    const fixture = mount();
    fixture.componentInstance.request.set('Do the work');
    fixture.detectChanges();
    button(fixture, 'agentic-run').click();
    await settle(fixture);

    const stop = button(fixture, 'agentic-stop');
    expect(stop.disabled).toBe(false);
    stop.click();
    await settle(fixture);

    expect(api.cancelAgenticRun).toHaveBeenCalledTimes(1);
    expect(api.cancelAgenticRun).toHaveBeenCalledWith('run-1', expect.stringContaining('cancelled'));
    const status = byTestId(fixture, 'agentic-status');
    expect(status?.getAttribute('data-status')).toBe('cancelled');
    expect(normalizeText(status?.textContent)).toBe(t('harness.studio.agentic.status.stopped'));
    expect(normalizeText(status?.textContent)).not.toBe(t('harness.studio.agentic.status.done'));
    expect(valueOf(PT, 'harness.studio.agentic.status.stopped')).toBe('Interrompido');
    expect(valueOf(PT, 'harness.studio.agentic.status.stopped')).not.toBe(
      valueOf(PT, 'harness.studio.agentic.status.done')
    );
  });

  it('shows a stopped child as stopped in the delegation tree', async () => {
    api.agenticRun.mockReturnValue(
      of(
        agenticRunView({
          runId: 'run-9',
          rootSessionId: 's-root',
          sessions: SESSIONS,
        })
      )
    );

    const fixture = mount({ runId: 'run-9' });
    await settle(fixture);
    fixture.componentInstance.childStatus.set({ 's-child-a': 'cancelled' });
    fixture.detectChanges();

    const marker = byTestId(fixture, 'agentic-delegation-state-s-child-a');
    expect(marker?.getAttribute('data-status')).toBe('cancelled');
    expect(normalizeText(marker?.textContent)).toBe(t('harness.studio.agentic.status.stopped'));
  });

  it('renders an error state when the run view carries an error', async () => {
    api.agenticRun.mockReturnValue(
      of(
        agenticRunView({
          runId: 'run-err',
          rootSessionId: 's-root',
          status: 'error',
          error: 'Orchestrator crashed',
        })
      )
    );

    const fixture = mount({ runId: 'run-err' });
    await settle(fixture);

    const alert = byTestId(fixture, 'agentic-error');
    expect(alert).not.toBeNull();
    expect(normalizeText(alert?.textContent)).toContain('Orchestrator crashed');
    expect(byTestId(fixture, 'agentic-status')?.getAttribute('data-status')).toBe('error');

    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('shows the reason and stops following when the run read is refused', async () => {
    api.agenticRun.mockReturnValue(
      throwError(() => ({ status: 404, error: 'Agentic run not found' }))
    );

    const fixture = mount({ runId: 'run-missing' });
    await settle(fixture);

    expect(api.agenticRun).toHaveBeenCalledWith('run-missing');
    expect(fixture.componentInstance.error()).toBe('Agentic run not found');
    expect(fixture.componentInstance.streamState()).toBe('error');
    expect(updates.stop).toHaveBeenCalledTimes(1);
  });

  it('renders a finished run without an error alert', async () => {
    api.agenticRun.mockReturnValue(
      of(
        agenticRunView({
          runId: 'run-done',
          rootSessionId: 's-root',
          status: 'done',
          error: undefined,
        })
      )
    );

    const fixture = mount({ runId: 'run-done' });
    await settle(fixture);

    expect(byTestId(fixture, 'agentic-error')).toBeNull();
    expect(byTestId(fixture, 'agentic-status')?.getAttribute('data-status')).toBe('done');
    expect(normalizeText(byTestId(fixture, 'agentic-status')?.textContent)).toBe(
      t('harness.studio.agentic.status.done')
    );
  });

  it('never renders a raw harness.studio.agentic translation key', async () => {
    const fixture = mount({ runId: 'run-9' });
    await settle(fixture);
    const rendered = harnessRoot(fixture).textContent ?? '';

    expect(rendered).not.toContain('harness.studio.agentic.');
    expect(rendered).toContain(t('harness.studio.agentic.title'));
    expect(rendered).toContain(t('harness.studio.agentic.tree.title'));
    expect(rendered).toContain(t('harness.studio.agentic.conversation.title'));
  });
});
