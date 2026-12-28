import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { I18nParser } from '@decaf-ts/for-angular';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import { firstValueFrom, of, throwError } from 'rxjs';

import { DcfHarnessAgentsRunComponent } from './run.component';
import { AGENTS_TRANSPORT } from '../../transport/agents.transport';
import { storyTransport } from '../../testing/story-transport';
import pluginEn from '../../i18n/en.json';
import pluginPt from '../../i18n/pt.json';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import type { AgenticSessionMeta } from '@decaf-ts/harness-core/ui/common';
import { HarnessError } from '@decaf-ts/harness/shared';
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

const appEn = en as any;
const appPt = pt as any;
const EN = { ...appEn, agents: pluginEn.agents };
const PT = { ...appPt, agents: pluginPt.agents };

const RouteStub = Component({
  selector: 'ngx-test-route',
  standalone: true,
  template: '',
})(class {});

function valueOf(catalog: unknown, path: string): string {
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

describe('DcfHarnessAgentsRunComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let approvals: Array<Record<string, unknown>>;
  let access: { secret: 'pin' | 'token' | null; pinLength?: number };
  let startRunSpy: ReturnType<typeof vi.fn>;
  let updates: {
    observed: Array<{ name: string; id: string; changed: (data?: unknown) => void }>;
    stop: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    api = createFakeHarnessApi();
    api.agents.mockReturnValue(of([agentProfileView({ id: 'agent-1', name: 'Orchestrator' })]));
    approvals = [];
    access = { secret: null };
    startRunSpy = vi.fn((body: unknown) => firstValueFrom(api.startAgenticRun(body as never)));
    const transport = storyTransport(api);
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
      imports: [DcfHarnessAgentsRunComponent],
      providers: [
        ...harnessTestProviders(api),
        {
          provide: AGENTS_TRANSPORT,
          useValue: {
            ...transport,
            startRun: startRunSpy,
            sessionApprovals: async () => approvals,
            approvalAccess: async () => access,
          },
        },
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([
          { path: 'settings/agents', component: RouteStub },
          { path: 'studio/team-run', component: RouteStub },
          { path: 'studio/team-run/:runId', component: RouteStub },
          { path: 'workspace/:workspaceId', component: RouteStub },
        ]),
      ],
    });

    const translate = TestBed.inject(TranslateService);
    translate.setDefaultLang('en');
    translate.use('en');
    translate.setTranslation('en', EN as never, true);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessAgentsRunComponent> {
    return mountHarness(DcfHarnessAgentsRunComponent, inputs);
  }

  /** Lets the updates read settle, then runs change detection. */
  async function settle(fixture: ComponentFixture<DcfHarnessAgentsRunComponent>): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
    fixture.detectChanges();
    await settleFixture(fixture);
  }

  function byTestId(fixture: ComponentFixture<DcfHarnessAgentsRunComponent>, id: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${id}"]`);
  }

  function innerButton(host: HTMLElement | null, label: string): HTMLButtonElement {
    expect(host, label).not.toBeNull();
    const control = host!.querySelector<HTMLButtonElement>('button');
    expect(control, `inner button of ${label}`).not.toBeNull();
    return control!;
  }

  function button(fixture: ComponentFixture<DcfHarnessAgentsRunComponent>, id: string): HTMLButtonElement {
    return innerButton(byTestId(fixture, id), id);
  }

  function delegationButton(fixture: ComponentFixture<DcfHarnessAgentsRunComponent>, sessionId: string): HTMLButtonElement {
    const item = harnessRoot(fixture).querySelector(`[role="treeitem"][data-session-id="${sessionId}"]`) as HTMLElement;
    const host = item.querySelector('[data-testid="agentic-delegation"]') as HTMLElement | null;
    return innerButton(host, 'agentic-delegation');
  }

  it('renders the idle team-run surface', async () => {
    const fixture = mount();

    expect(byTestId(fixture, 'studio-agentic-page')).not.toBeNull();
    const idle = byTestId(fixture, 'agentic-idle');
    expect(idle).not.toBeNull();
    expect(normalizeText(idle!.textContent)).toContain(t('agents.run.empty.title'));
    expect(normalizeText(idle!.textContent)).toContain(t('agents.run.empty.text'));
    // Before the first run there is no state line and no stream state.
    expect(byTestId(fixture, 'agentic-status')).toBeNull();

    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('starts a run and shows the running status', async () => {
    const fixture = mount();
    await settle(fixture);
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
    expect(normalizeText(status?.textContent)).toBe(t('agents.run.status.running'));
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
    const title = byTestId(fixture, 'agentic-conversation-title');
    expect(normalizeText(title?.textContent)).toContain('Researcher');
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
    await settle(fixture);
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
    expect(normalizeText(status?.textContent)).toBe(t('agents.run.status.stopped'));
    expect(normalizeText(status?.textContent)).not.toBe(t('agents.run.status.done'));
    expect(valueOf(PT, 'agents.run.status.stopped')).toBe('Interrompido');
    expect(valueOf(PT, 'agents.run.status.stopped')).not.toBe(
      valueOf(PT, 'agents.run.status.done')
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
    expect(normalizeText(marker?.textContent)).toBe(t('agents.run.status.stopped'));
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

  it('S5 translates the browser no-answer text when the run read fails', async () => {
    api.agenticRun.mockReturnValue(throwError(() => new TypeError('Failed to fetch')));
    const fixture = mount({ runId: 'run-offline' });
    await settle(fixture);
    expect(fixture.componentInstance.error()).toBe('The server did not answer.');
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
      t('agents.run.status.done')
    );
  });

  it('never renders a raw agents.run translation key', async () => {
    const fixture = mount({ runId: 'run-9' });
    await settle(fixture);
    const rendered = harnessRoot(fixture).textContent ?? '';

    expect(rendered).not.toContain('agents.run.');
    expect(rendered).toContain(t('agents.run.title'));
    expect(rendered).toContain(t('agents.run.agents'));
    expect(rendered).toContain('Orchestrator');
  });

  it('runs the team of the address', async () => {
    api.agents.mockReturnValue(
      of([
        agentProfileView({ id: 'agent-root', name: 'Orchestrator' }),
        agentProfileView({ id: 'agent-other', name: 'Other' }),
      ])
    );
    api.hierarchy.mockReturnValue(
      of({
        id: 'hierarchy-ops',
        name: 'Ops team',
        rootAgentId: 'agent-root',
        maxDepth: 2,
        maxNodes: 8,
        revision: 1,
        nodeCount: 1,
        createdAt: 0,
        updatedAt: 0,
        nodes: [],
      } as never)
    );
    api.workspaces.mockReturnValue(
      of([{ workspaceId: 'ws-1', title: 'Project one', path: '/tmp/project', sessionIds: [], createdAt: '', updatedAt: '' }])
    );
    const running = agenticRunView({
      runId: 'run-7',
      rootSessionId: 's-root',
      rootAgentId: 'agent-root',
      hierarchyId: 'hierarchy-ops',
      hierarchyName: 'Ops team',
      status: 'running',
      sessions: [SESSIONS[0]],
    });
    api.startAgenticRun.mockReturnValue(of(running));
    api.agenticRun.mockReturnValue(of(running));
    api.sessionEvents.mockReturnValue(of([]));
    approvals = [{ id: 'ap-1', tool: 'shell', reason: 'Runs a command', sessionId: 's-child-a', createdAt: 1 }];

    const fixture = mount({ team: 'hierarchy-ops' });
    await settle(fixture);

    expect(api.hierarchy).toHaveBeenCalledWith('hierarchy-ops');
    expect(normalizeText(byTestId(fixture, 'agentic-hierarchy')?.textContent)).toContain('Ops team');
    expect(byTestId(fixture, 'agentic-workspace')).not.toBeNull();
    fixture.componentInstance.request.set('Do the work');
    fixture.detectChanges();
    button(fixture, 'agentic-run').click();
    await settle(fixture);

    expect(api.startAgenticRun).toHaveBeenCalledWith({
      rootAgentId: 'agent-root',
      prompt: 'Do the work',
      hierarchyId: 'hierarchy-ops',
      workspaceId: 'ws-1',
    });
    const waiting = byTestId(fixture, 'agentic-approvals');
    expect(waiting).not.toBeNull();
    expect(normalizeText(waiting!.textContent)).toContain('shell');
    expect(normalizeText(waiting!.textContent)).toContain('Runs a command');
    const link = byTestId(fixture, 'agentic-approval-link')!.querySelector('button') as HTMLButtonElement | null;
    expect(link).not.toBeNull();
    link!.click();
    await settle(fixture);
    expect(TestBed.inject(Router).url).toBe('/workspace/ws-1?sessionId=s-child-a');
  });

  it('navigates back to the agents settings through the router', async () => {
    const fixture = mount();
    await settle(fixture);
    button(fixture, 'agentic-back-to-agents').click();
    await settle(fixture);
    expect(TestBed.inject(Router).url).toBe('/settings/agents');
  });

  it('refreshes the waiting approvals when frames arrive and clears them when the run is gone', async () => {
    const running = agenticRunView({
      runId: 'run-1',
      rootSessionId: 's-root',
      rootAgentId: 'agent-root',
      status: 'running',
      sessions: [SESSIONS[0]],
    });
    api.startAgenticRun.mockReturnValue(of(running));
    api.agenticRun.mockReturnValue(of(running));
    api.sessionEvents.mockReturnValue(of([]));

    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.request.set('Do the work');
    fixture.detectChanges();
    button(fixture, 'agentic-run').click();
    await settle(fixture);
    expect(byTestId(fixture, 'agentic-approvals')).toBeNull();

    approvals = [{ id: 'ap-live', tool: 'shell', reason: 'Runs a command', sessionId: 's-child-a', createdAt: 1 }];
    updates.observed[0].changed({
      runId: 'run-1',
      sessionId: 's-root',
      parentSessionId: null,
      agentId: 'agent-root',
      label: 'Orchestrator',
      depth: 0,
      type: 'agentic/warning',
      payload: { message: 'still running' },
      ts: 1,
    } as never);
    await settle(fixture);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'agentic-approvals')).not.toBeNull();
    }, 2000);

    api.agenticRun.mockReturnValue(throwError(() => ({ status: 404, error: 'Agentic run not found' })));
    updates.observed[0].changed();
    await settle(fixture);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'agentic-approvals')).toBeNull();
    }, 2000);
  });

  it('asks for the approval secret when the start is wider than the default', async () => {
    access = { secret: 'token' };
    api.startAgenticRun
      .mockReturnValueOnce(throwError(() => new HarnessError('Approval required', 'ApprovalUnauthorizedError', 401)))
      .mockReturnValue(of(agenticRunView({ runId: 'run-8', rootSessionId: 's-root', status: 'running' })));
    api.agenticRun.mockReturnValue(of(agenticRunView({ runId: 'run-8', rootSessionId: 's-root', status: 'running' })));
    api.sessionEvents.mockReturnValue(of([]));

    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.request.set('Wide run');
    fixture.detectChanges();
    button(fixture, 'agentic-run').click();
    await settle(fixture);

    const prompt = byTestId(fixture, 'agentic-approval');
    expect(prompt).not.toBeNull();
    const token = byTestId(fixture, 'agentic-approval-token')!.querySelector('input') as HTMLInputElement;
    token.value = 'the-secret';
    token.dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
    fixture.detectChanges();
    innerButton(byTestId(fixture, 'agentic-approval-submit'), 'agentic-approval-submit').click();
    await settle(fixture);

    expect(startRunSpy).toHaveBeenCalledTimes(2);
    expect(startRunSpy.mock.calls[1][1]).toEqual({ token: 'the-secret' });
    expect(byTestId(fixture, 'agentic-approval')).toBeNull();
  });
});

describe('the run address', () => {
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
        return updates.stop;
      },
    } as never;
    TestBed.configureTestingModule({
      providers: [
        ...harnessTestProviders(api),
        { provide: AGENTS_TRANSPORT, useValue: storyTransport(api) },
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([
          { path: 'studio/team-run', component: DcfHarnessAgentsRunComponent },
          { path: 'studio/team-run/:runId', component: DcfHarnessAgentsRunComponent },
        ]),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setDefaultLang('en');
    translate.use('en');
    translate.setTranslation('en', EN as never, true);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  async function flush(harness: RouterTestingHarness): Promise<void> {
    for (let turn = 0; turn < 12; turn += 1) {
      await Promise.resolve();
      harness.detectChanges();
    }
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  it('follows the run named in the address after a reload', async () => {
    api.agenticRun.mockReturnValue(
      of(agenticRunView({ runId: 'run-9', rootSessionId: 's-root', rootAgentId: 'agent-1', status: 'running', sessions: [SESSIONS[0]] }))
    );
    api.sessionEvents.mockReturnValue(of([]));

    const harness = await RouterTestingHarness.create('/studio/team-run/run-9');
    await flush(harness);

    expect(api.agenticRun).toHaveBeenCalledWith('run-9');
    const root = harness.fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="agentic-status"]')?.getAttribute('data-status')).toBe('running');
  });

  it('puts the run id in the address when a run starts', async () => {
    const view = agenticRunView({ runId: 'run-1', rootSessionId: 's-root', rootAgentId: 'agent-1', status: 'running', sessions: [SESSIONS[0]] });
    api.startAgenticRun.mockReturnValue(of(view));
    api.agenticRun.mockReturnValue(of(view));
    api.sessionEvents.mockReturnValue(of([]));

    const harness = await RouterTestingHarness.create('/studio/team-run');
    await flush(harness);
    const component = harness.routeDebugElement?.componentInstance as DcfHarnessAgentsRunComponent;
    component.request.set('Do the work');
    harness.detectChanges();
    (harness.fixture.nativeElement as HTMLElement)
      .querySelector<HTMLButtonElement>('[data-testid="agentic-run"] button')!
      .click();
    await flush(harness);
    await flush(harness);

    expect(TestBed.inject(Router).url).toBe('/studio/team-run/run-1');
  });
});
