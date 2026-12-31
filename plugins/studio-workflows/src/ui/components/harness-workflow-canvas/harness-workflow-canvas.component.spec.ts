/**
 * @module harness-ui/workflow/harness-workflow-canvas/harness-workflow-canvas.component.spec
 * @summary Unit and contract coverage for {@link HarnessWorkflowCanvas}: the auto-selection order
 * with its localStorage guards, the meta/cap and mix derivations, the `+ node` menu gestures,
 * the document mutations, validation, save/publish, the run lifecycle with its stream,
 * gate and history replay, the formatters, the `theme.ts` slots, the `IDecafComponent` surface and
 * the dark palette reaction.
 */
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import type { ParamMap } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { Subject, of, throwError } from 'rxjs';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessWorkflowCanvas } from './harness-workflow-canvas.component';
import { BLOCK_KINDS, HARNESS_PAGE_UPDATES, setActivePlugins } from '@decaf-ts/harness-core/ui/common';
import { WORKFLOWS_UPDATES, WORKFLOW_RUN_UPDATES } from '@decaf-ts/harness/shared';
import { DcfHarnessSettingsRowsComponent } from '@decaf-ts/harness-core/ui';
import type { WorkflowRunStatus } from '@decaf-ts/harness-core/ui/common';
import {
  agentProfileView,
  workflowBlock,
  workflowRunEvent,
  workflowRunView,
  workflowTriggerEventRow,
  workflowTriggerView,
  workflowValidation,
  workflowVersion,
  workflowView,
  projectView,
} from '@harness/testing/harness-fixtures';
import {
  buttonByText,
  componentStyles,
  createFakeHarnessApi,
  createTranslateStub,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  mountHarness,
  normalizeText,
  settleFixture,
} from '@harness/testing/harness-ui-testing';
import type { WorkflowLiveRun } from '../workflow-live-run';
import { liveRunFromView } from '../workflow-live-run';
import { harnessWorkflowCanvasTheme } from './theme';
import { harnessBlockInspectorTheme } from '../harness-block-inspector/theme';
import { HARNESS_WORKFLOW_CONFIRM } from './confirm';

const COMPONENT_DIR = '../../plugins/studio-workflows/src/ui/components/harness-workflow-canvas';
const WORKFLOW_STYLE = `${COMPONENT_DIR}/harness-workflow-canvas.component.scss`;
const WORKFLOW_TEMPLATE = `${COMPONENT_DIR}/harness-workflow-canvas.component.html`;
const LAST_WORKFLOW_KEY = 'decaf.harness.workflow.last';
const RUN_STATUSES: WorkflowRunStatus[] = [
  'pending',
  'running',
  'awaiting_human',
  'paused',
  'succeeded',
  'failed',
  'blocked',
  'cancelled',
];

function workflowBody(): ReturnType<typeof workflowView> {
  return workflowView({
    id: 'wf-1',
    name: 'Release gate',
    publishedRevision: 2,
    document: {
      nodes: [
        workflowBlock('trigger', 'trigger'),
        workflowBlock('llm', 'llm', {
          prompt: 'Summarise {{input}}',
          provider: 'deepseek',
          model: 'deepseek-chat',
        }),
        workflowBlock('human', 'human', { options: ['approve', 'reject'] }),
        workflowBlock('notify', 'notify', { message: '{{last}}' }),
      ],
      edges: [
        { from: 'trigger', to: 'llm' },
        { from: 'llm', to: 'human' },
        { from: 'human', to: 'notify' },
      ],
      entry: 'trigger',
    },
  });
}

/** One workflow covering every stage tone, both wire branches and seven run statuses. */
function themeWorkflow(): ReturnType<typeof workflowView> {
  return workflowView({
    id: 'wf-theme',
    name: 'Theme flow',
    publishedRevision: 1,
    document: {
      nodes: [
        workflowBlock('trigger', 'trigger'),
        workflowBlock('llm', 'llm', { prompt: 'x', provider: 'deepseek', model: 'deepseek-chat' }),
        workflowBlock('agent', 'agent', { agentId: 'a1' }),
        workflowBlock('human', 'human', { options: ['approve', 'reject'] }),
        workflowBlock('notify', 'notify', { message: '{{last}}' }),
        workflowBlock('command', 'command', { command: 'echo' }),
        workflowBlock('branch', 'branch', { condition: 'input' }),
        workflowBlock('merge', 'merge'),
      ],
      edges: [
        { from: 'trigger', to: 'llm' },
        { from: 'llm', to: 'agent', branch: 'true' },
        { from: 'agent', to: 'human', branch: 'false' },
        { from: 'agent', to: 'notify', branch: 'failed' },
      ],
      entry: 'trigger',
    },
  });
}

function expectSlotRendered(fixture: ComponentFixture<HarnessWorkflowCanvas>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement> | [ElementRef<HTMLElement>], name: string, enabled: boolean) =>
        [host].flat().forEach((ref) => ref.nativeElement.classList.toggle(name, enabled)),
    },
  };
}

describe('HarnessWorkflowCanvas', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let confirmRestore: ReturnType<typeof vi.fn>;
  let translate: ReturnType<typeof createTranslateStub>;
  let languages: Subject<{ lang: string }>;
  let updates: {
    observed: Array<{ name: string; id: string; changed: (data?: unknown) => void }>;
    stop: ReturnType<typeof vi.fn>;
  };
  const confirmProvider = () => ({
    provide: HARNESS_WORKFLOW_CONFIRM,
    useValue: (translate: unknown, injector: unknown, revision: number) =>
      (confirmRestore as unknown as (...args: unknown[]) => Promise<boolean>)(
        translate,
        injector,
        revision
      ),
  });

  beforeEach(() => {
    window.localStorage.removeItem(LAST_WORKFLOW_KEY);
    api = createFakeHarnessApi();
    confirmRestore = vi.fn().mockResolvedValue(true);
    languages = new Subject<{ lang: string }>();
    translate = { ...createTranslateStub(), onLangChange: languages.asObservable() };
    updates = {
      observed: [],
      stop: vi.fn(),
      observe(name: string, id: string, changed: (data?: unknown) => void) {
        updates.observed.push({ name, id, changed });
        return updates.stop;
      },
    } as never;
    TestBed.configureTestingModule({
      imports: [HarnessWorkflowCanvas],
      providers: [
        mediaProvider(),
        ...harnessTestProviders(api),
        { provide: TranslateService, useValue: translate },
        confirmProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  });

  afterEach(() => {
    window.localStorage.removeItem(LAST_WORKFLOW_KEY);
    setActivePlugins(null);
    TestBed.resetTestingModule();
  });

  function mount(): ComponentFixture<HarnessWorkflowCanvas> {
    return mountHarness(HarnessWorkflowCanvas, {});
  }

  function nameInput(fixture: ComponentFixture<HarnessWorkflowCanvas>): HTMLInputElement {
    return harnessRoot(fixture).querySelector('[data-testid="workflow-name-input"] input') as HTMLInputElement;
  }

  async function selectFirst(fixture: ComponentFixture<HarnessWorkflowCanvas>): Promise<void> {
    fixture.componentInstance.select(workflowBody());
    await settleFixture(fixture);
  }

  function addFromMenu(fixture: ComponentFixture<HarnessWorkflowCanvas>, kind: string): void {
    const root = harnessRoot(fixture);
    const trigger = root.querySelector('[data-testid="workflow-add-block"] button') as HTMLButtonElement | null;
    expect(trigger, 'add block button').not.toBeNull();
    trigger!.click();
    fixture.detectChanges();
    const row = root.querySelector(`[data-testid="workflow-add-block-menu-${kind}"]`) as HTMLButtonElement | null;
    expect(row, `menu row ${kind}`).not.toBeNull();
    row!.click();
    fixture.detectChanges();
  }

  function versionsMenuItem(fixture: ComponentFixture<HarnessWorkflowCanvas>, selector: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="workflow-versions-${selector}"]`) as HTMLElement | null;
  }

  function stubBox(fixture: ComponentFixture<HarnessWorkflowCanvas>, width = 300, height = 200): HTMLElement {
    const scroll = harnessRoot(fixture).querySelector('[data-testid="workflow-stage-scroll"]') as HTMLElement;
    Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: width });
    Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: height });
    scroll.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: width, bottom: height, width, height, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    fixture.componentInstance.refreshBox();
    fixture.detectChanges();
    return scroll;
  }

  function clickButton(fixture: ComponentFixture<HarnessWorkflowCanvas>, testId: string): HTMLButtonElement {
    const button = harnessRoot(fixture).querySelector(`[data-testid="${testId}"] button`) as HTMLButtonElement | null;
    expect(button, `button ${testId}`).not.toBeNull();
    button!.click();
    fixture.detectChanges();
    return button!;
  }

  it('shows the loading state while the workflow list is in flight', async () => {
    const pending = new Subject<never>();
    api.workflows.mockReturnValue(pending.asObservable());

    const fixture = mount();
    const section = harnessRoot(fixture).querySelector('[data-testid="studio-workflows-page"]') as HTMLElement;

    expect(fixture.componentInstance.loading()).toBe(true);
    expect(section.getAttribute('aria-busy')).toBe('true');
    expect(api.workflows).toHaveBeenCalledTimes(1);
    expect(api.agents).toHaveBeenCalledTimes(1);
  });

  it('renders the error state when the workflow list fails and retries', async () => {
    api.workflows.mockReturnValue(throwError(() => ({ status: 500, error: 'kernel panic' })));

    const fixture = mount();
    const alert = harnessRoot(fixture).querySelector('[data-testid="workflow-alert"]') as HTMLElement;

    expect(alert.querySelector('[role="alert"]')).not.toBeNull();
    expect(normalizeText(alert.textContent)).toContain('kernel panic');
    const retry = alert.querySelector('[data-testid="workflow-retry"] button') as HTMLButtonElement | null;
    expect(retry, 'retry button').not.toBeNull();

    api.workflows.mockReturnValue(of([workflowBody()]));
    retry!.click();
    await settleFixture(fixture);
    expect(api.workflows).toHaveBeenCalledTimes(2);
    expect(fixture.componentInstance.error()).toBeUndefined();
    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-alert"]')).toBeNull();
  });

  it('renders workflow chips and selects one into the editor', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();

    const chip = harnessRoot(fixture).querySelector('[data-testid^="workflow-chip-"]') as HTMLButtonElement;
    expect(normalizeText(chip.textContent)).toContain('Release gate');
    expect(normalizeText(chip.textContent)).toContain('harness.workflow.trigger.kind.manual');

    chip.click();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');
    expect(fixture.componentInstance.doc().nodes).toHaveLength(4);
    expect(nameInput(fixture).value).toBe('Release gate');
  });

  it('auto-selects the first saved workflow when no route or last-used id exists (SAA-4568)', async () => {
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));

    const fixture = mount();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');
    expect(fixture.componentInstance.doc().nodes).toHaveLength(4);
    expect(nameInput(fixture).value).toBe('Release gate');
    expect(window.localStorage.getItem(LAST_WORKFLOW_KEY)).toBe('wf-1');
    expect(api.workflowRunsPage).toHaveBeenCalledWith('wf-1', 1);
  });

  it('auto-selects the last-used workflow from localStorage over the first saved (SAA-4568)', async () => {
    window.localStorage.setItem(LAST_WORKFLOW_KEY, 'wf-2');
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));

    const fixture = mount();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(nameInput(fixture).value).toBe('Second flow');
    expect(api.workflowRunsPage).toHaveBeenCalledWith('wf-2', 1);
  });

  it('falls back to the first saved workflow when the last-used id is stale (SAA-4568)', async () => {
    window.localStorage.setItem(LAST_WORKFLOW_KEY, 'wf-missing');
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));

    const fixture = mount();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');
    expect(window.localStorage.getItem(LAST_WORKFLOW_KEY)).toBe('wf-1');
    expect(api.workflowRunsPage).toHaveBeenCalledWith('wf-1', 1);
  });

  it('prefers the route workflowId over the last-used and first saved workflows (SAA-4568)', async () => {
    window.localStorage.setItem(LAST_WORKFLOW_KEY, 'wf-1');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HarnessWorkflowCanvas],
      providers: [
        mediaProvider(),
        ...harnessTestProviders(api),
        confirmProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ workflowId: 'wf-2' }),
            },
          },
        },
      ],
    });
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));

    const fixture = mount();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(api.workflowRunsPage).toHaveBeenCalledWith('wf-2', 1);
    expect(window.localStorage.getItem(LAST_WORKFLOW_KEY)).toBe('wf-2');
  });

  it('remembers a workflow selected from the chips as last used (SAA-4568)', async () => {
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));
    const fixture = mount();
    await settleFixture(fixture);
    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');

    const chips = Array.from(
      harnessRoot(fixture).querySelectorAll('[data-testid^="workflow-chip-"]')
    ) as HTMLButtonElement[];
    expect(chips).toHaveLength(2);
    chips[1].click();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(window.localStorage.getItem(LAST_WORKFLOW_KEY)).toBe('wf-2');
  });

  it('renders the workflow meta line with node/gate counts and the declared cap', async () => {
    const capped = workflowView({
      id: 'wf-meta',
      name: 'Capped flow',
      document: {
        nodes: [
          workflowBlock('trigger', 'trigger'),
          workflowBlock('llm', 'llm'),
          workflowBlock('human', 'human', { options: ['approve'] }),
          workflowBlock('notify', 'notify'),
        ],
        edges: [],
        entry: 'trigger',
        variables: { cap: 25 },
      },
    });
    api.workflows.mockReturnValue(of([capped]));
    const fixture = mount();
    fixture.componentInstance.select(capped);
    await settleFixture(fixture);

    const meta = harnessRoot(fixture).querySelector('[data-testid="workflow-meta"]') as HTMLElement;
    expect(meta).toBeTruthy();
    const text = normalizeText(meta.textContent);
    expect(text).toContain('4');
    expect(text).toContain('1');
    expect(text).toContain('harness.workflow.meta.nodes');
    expect(text).toContain('harness.workflow.meta.gates');

    const cap = harnessRoot(fixture).querySelector('[data-testid="workflow-meta-cap"]') as HTMLElement;
    expect(cap).toBeTruthy();
    expect(normalizeText(cap.textContent)).toContain('$25.00');
  });

  it('omits the cap line when no cap is declared', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);

    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-meta"]')).toBeTruthy();
    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-meta-cap"]')).toBeNull();
  });

  it('writes the cap of a run', async () => {
    const capped = workflowView({
      id: 'wf-cap',
      name: 'Cap flow',
      document: {
        nodes: [workflowBlock('trigger', 'trigger'), workflowBlock('notify', 'notify')],
        edges: [{ from: 'trigger', to: 'notify' }],
        entry: 'trigger',
        variables: { cap: 25 },
      },
    });
    api.workflows.mockReturnValue(of([capped]));
    api.updateWorkflow.mockImplementation((id: string, body: Record<string, unknown>) =>
      of(workflowView({ id, name: 'Cap flow', document: body['document'] as never }))
    );
    const fixture = mount();
    await settleFixture(fixture);
    fixture.componentInstance.select(capped);
    await settleFixture(fixture);

    const input = byTestId(fixture, 'workflow-cap-input')?.querySelector('input') as HTMLInputElement;
    expect(input.type).toBe('number');
    expect(input.value).toBe('25');

    input.value = '2.5';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.componentInstance.doc().capUsd).toBe(2.5);

    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);
    const saved = api.updateWorkflow.mock.calls.at(-1)?.[1] as { document: { capUsd?: number } };
    expect(saved.document.capUsd).toBe(2.5);

    // A document with only an older declared cap shows it and Save writes it.
    const legacy = workflowView({
      id: 'wf-legacy',
      name: 'Legacy cap',
      document: {
        nodes: [workflowBlock('trigger', 'trigger'), workflowBlock('notify', 'notify')],
        edges: [{ from: 'trigger', to: 'notify' }],
        entry: 'trigger',
        variables: { perRunCap: '$6.50' },
      },
    });
    fixture.componentInstance.select(legacy);
    await settleFixture(fixture);
    const legacyInput = byTestId(fixture, 'workflow-cap-input')?.querySelector('input') as HTMLInputElement;
    expect(legacyInput.value).toBe('6.5');
    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);
    const legacySaved = api.updateWorkflow.mock.calls.at(-1)?.[1] as { document: { capUsd?: number } };
    expect(legacySaved.document.capUsd).toBe(6.5);
  });

  it('shows the try and an unknown price', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    api.workflowRunEvents.mockReturnValue(of([]));
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-attempts',
          workflowId: 'wf-1',
          status: 'failed',
          results: [
            {
              nodeId: 'llm',
              kind: 'llm',
              status: 'failed',
              attempts: 2,
              error: 'provider exploded',
            },
            {
              nodeId: 'agent',
              kind: 'agent',
              status: 'succeeded',
              attempts: 1,
              output: 'once',
            },
          ],
          capUnknown: true,
        })
      )
    );
    fixture.componentInstance.openRun('run-attempts');
    await settleLive(fixture);

    const badge = byTestId(fixture, 'workflow-block-attempts-llm');
    expect(badge).not.toBeNull();
    expect(normalizeText(badge?.textContent)).toContain('harness.workflow.run.attempts');
    expect(normalizeText(badge?.textContent)).toContain('n=2');
    expect(byTestId(fixture, 'workflow-block-attempts-agent')).toBeNull();

    const alert = byTestId(fixture, 'workflow-run-cap-unknown');
    expect(alert).not.toBeNull();
    expect(normalizeText(alert?.textContent)).toContain('harness.workflow.run.capUnknown');
  });

  it('derives and renders the mix badge as blocks are added', async () => {
    const fixture = mount();
    buttonByText(fixture, 'harness.workflow.action.new')!.click();
    fixture.detectChanges();
    const mix = harnessRoot(fixture).querySelector('[data-testid="workflow-mix"]') as HTMLElement;

    expect(mix.dataset['mix']).toBe('deterministic');

    addFromMenu(fixture, 'llm');
    await settleFixture(fixture);

    expect(fixture.componentInstance.mix().badge).toBe('mixed');
    expect((harnessRoot(fixture).querySelector('[data-testid="workflow-mix"]') as HTMLElement).dataset['mix']).toBe(
      'mixed'
    );
  });

  it('adds a block from the menu and removes it through the inspector', async () => {
    const fixture = mount();
    buttonByText(fixture, 'harness.workflow.action.new')!.click();
    fixture.detectChanges();
    const before = fixture.componentInstance.doc().nodes.length;

    addFromMenu(fixture, 'command');
    await settleFixture(fixture);

    const doc = fixture.componentInstance.doc();
    expect(doc.nodes).toHaveLength(before + 1);
    const added = doc.nodes[doc.nodes.length - 1];
    expect(added.kind).toBe('command');
    expect(fixture.componentInstance.selectedNodeId()).toBe(added.id);
    expect(harnessRoot(fixture).querySelectorAll('li[data-testid^="workflow-node-"]')).toHaveLength(before + 1);

    (harnessRoot(fixture).querySelector('[data-testid="inspector-remove"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.doc().nodes).toHaveLength(before);
    expect(fixture.componentInstance.doc().nodes.find((node) => node.id === added.id)).toBeUndefined();
  });

  it('adds each of the nine kinds from the menu', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const trigger = root.querySelector('[data-testid="workflow-add-block"] button') as HTMLButtonElement;
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');

    trigger.click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-testid^="workflow-add-block-menu-"]'));
    expect(rows.map((row) => row.dataset['row'])).toEqual(
      BLOCK_KINDS.flatMap((kind) => (kind === 'agent' ? [kind, 'agent-cards'] : [kind]))
    );
    trigger.click();
    fixture.detectChanges();

    for (const kind of BLOCK_KINDS) {
      const before = fixture.componentInstance.doc().nodes.length;
      addFromMenu(fixture, kind);
      await settleFixture(fixture);
      const doc = fixture.componentInstance.doc();
      expect(doc.nodes).toHaveLength(before + 1);
      const added = doc.nodes[doc.nodes.length - 1];
      expect(added.kind).toBe(kind);
      expect(fixture.componentInstance.selectedNodeId()).toBe(added.id);
      expect(root.querySelector(`li[data-block-kind="${kind}"][aria-pressed="true"]`)).not.toBeNull();
    }
    expect(fixture.componentInstance.doc().nodes).toHaveLength(13);
    expect(normalizeText(root.querySelector('[data-testid="inspector-id"]')?.textContent)).toBe(
      fixture.componentInstance.selectedNodeId()
    );
  });

  it('adds a block that makes cards, and leads to the cards it made', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const trigger = root.querySelector('[data-testid="workflow-add-block"] button') as HTMLButtonElement;
    trigger.click();
    fixture.detectChanges();
    const cardsRow = root.querySelector('[data-testid="workflow-add-block-menu-agent-cards"]') as HTMLElement;
    expect(cardsRow, 'cards menu row').not.toBeNull();
    expect(normalizeText(cardsRow.textContent)).toBe('harness.workflow.toolbar.addCards');
    cardsRow.click();
    fixture.detectChanges();
    await settleFixture(fixture);

    const doc = fixture.componentInstance.doc();
    const agent = doc.nodes[doc.nodes.length - 1];
    expect(agent.kind).toBe('agent');
    expect(agent.label).toBe('harness.workflow.toolbar.addCards');
    expect(agent.config).toMatchObject({ makesCards: true });
    const stage = root.querySelector('[data-slot="node-makes-cards"]') as HTMLElement | null;
    expect(stage, 'makes cards stage marker').not.toBeNull();
    expect(normalizeText(stage!.textContent)).toBe('harness.workflow.stage.makesCards');

    const cards = Array.from({ length: 12 }, (_, index) => ({
      id: `c${index + 1}`,
      title: `Card ${index + 1}`,
    }));
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-cards',
          workflowId: 'wf-1',
          status: 'succeeded',
          results: [{ nodeId: agent.id, kind: 'agent', status: 'succeeded', cards }],
        })
      )
    );
    api.workflowRunEvents.mockReturnValue(of([]));
    fixture.componentInstance.openRun('run-cards');
    await settleLive(fixture);

    const group = byTestId(fixture, `workflow-cards-${agent.id}`) as HTMLElement | null;
    expect(group, 'cards group').not.toBeNull();
    expect(group!.getAttribute('aria-label')).toBe('harness.workflow.run.cards');
    expect(group!.querySelectorAll('[data-testid^="workflow-card-"]')).toHaveLength(10);
    expect(normalizeText(byTestId(fixture, 'workflow-cards-more')?.textContent)).toBe(
      'harness.workflow.run.moreCards n=2'
    );
    const router = TestBed.inject(Router);
    (byTestId(fixture, 'workflow-card-c1')!.querySelector('button') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/orchestration'], { queryParams: { task: 'c1' } });

    setActivePlugins([]);
    fixture.detectChanges();
    expect(byTestId(fixture, `workflow-cards-${agent.id}`)).toBeNull();
    setActivePlugins(null);
  });

  it('selects a node by click and Enter and keeps one selection', async () => {
    const fixture = mount();
    await selectFirst(fixture);
    fixture.componentInstance.addBlock('llm');
    fixture.componentInstance.addBlock('notify');
    fixture.detectChanges();
    const root = harnessRoot(fixture);
    const ids = fixture.componentInstance.doc().nodes.map((node) => node.id);
    const cards = () => Array.from(root.querySelectorAll('li[data-testid^="workflow-node-"]')) as HTMLElement[];

    // A direct click moves the selection and updates the pressed state.
    const first = cards()[0];
    first.click();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selectedNodeId()).toBe(ids[0]);
    expect(first.getAttribute('aria-pressed')).toBe('true');
    expect(first.querySelector('[data-testid="workflow-node-selected"]')).not.toBeNull();
    expect(cards().filter((card) => card.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
    expect(normalizeText(root.querySelector('[data-testid="inspector-id"]')?.textContent)).toBe(ids[0]);

    // Enter on another card selects it as well.
    const last = cards()[cards().length - 1];
    last.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await settleFixture(fixture);
    expect(fixture.componentInstance.selectedNodeId()).toBe(
      fixture.componentInstance.doc().nodes[fixture.componentInstance.doc().nodes.length - 1].id
    );
    expect(last.getAttribute('aria-pressed')).toBe('true');
    expect(cards().filter((card) => card.getAttribute('aria-pressed') === 'true')).toHaveLength(1);
  });

  it('makes the page and canvas stage scrollable and keeps every section reachable (SAA-4568)', async () => {
    const fixture = mount();
    await selectFirst(fixture);
    const root = harnessRoot(fixture);

    expect(root.querySelector('[data-testid="workflow-stage-scroll-hint"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="workflow-edges"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="workflow-runs"]')).not.toBeNull();

    const css = componentStyles(WORKFLOW_STYLE);
    const hostBlock = css.match(/:host\s*\{([^}]*)\}/)?.[1] ?? '';
    expect(hostBlock).toMatch(/display:\s*block/);
    expect(hostBlock).toMatch(/flex:\s*1 1 auto/);
    expect(hostBlock).toMatch(/width:\s*100%/);
    expect(hostBlock).toMatch(/height:\s*100%/);
    expect(hostBlock).toMatch(/max-height:\s*100%/);
    expect(hostBlock).toMatch(/min-height:\s*0/);
    expect(hostBlock).toMatch(/overflow-y:\s*auto/);
    expect(hostBlock).toMatch(/overflow-x:\s*hidden/);
    expect(hostBlock).toMatch(/overscroll-behavior:\s*contain/);
    expect(css).not.toContain('@media');
    expect(css).not.toContain('@keyframes');
    expect(css).not.toContain('harness-workflow__');

    // The stage-scroll overflow contract now lives in the theme slot.
    const stageScroll = harnessWorkflowCanvasTheme.stagescroll;
    expect(stageScroll).toContain('overflow-auto');
    expect(stageScroll).toMatch(/max-h-\d+/);
    expect(stageScroll).toContain('scrollbar-gutter-stable');

    // The validation, run and log sections all live inside the same scrolling
    // page; they are present in the template even when not yet populated.
    const template = componentStyles(WORKFLOW_TEMPLATE);
    for (const marker of [
      'theme.edges',
      'theme.validation',
      'data-testid="workflow-runs"',
      'data-testid="workflow-run-logs"',
    ]) {
      expect(template).toContain(marker);
    }
  });

  it('adds and removes an edge between blocks', async () => {
    const fixture = mount();
    buttonByText(fixture, 'harness.workflow.action.new')!.click();
    fixture.detectChanges();
    fixture.componentInstance.addBlock('llm');
    fixture.componentInstance.addBlock('notify');
    fixture.detectChanges();

    const ids = fixture.componentInstance.doc().nodes.map((node) => node.id);
    const from = ids[0];
    const to = ids[ids.length - 1];

    fixture.componentInstance.edgeFrom.set(from);
    fixture.componentInstance.edgeTo.set(to);
    fixture.detectChanges();

    buttonByText(fixture, 'harness.workflow.edges.add')!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.doc().edges).toEqual([{ from, to }]);
    const edgeItem = harnessRoot(fixture).querySelector('[data-testid^="workflow-edge-"]') as HTMLElement;
    expect(normalizeText(edgeItem.textContent)).toContain(`${from} → ${to}`);

    (harnessRoot(fixture).querySelector('[data-testid="workflow-remove-edge"]') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(fixture.componentInstance.doc().edges).toEqual([]);
  });

  it('shows the warnings and still publishes', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);

    api.validateWorkflowDocument.mockReturnValue(
      of(
        workflowValidation({
          valid: true,
          warnings: [
            {
              code: 'command.gate',
              message: '"Run it" runs with nobody to approve it',
            },
          ],
        })
      )
    );
    buttonByText(fixture, 'harness.workflow.action.validate')!.click();
    fixture.detectChanges();

    const validation = harnessRoot(fixture).querySelector(
      '[data-testid="workflow-validation"]'
    ) as HTMLElement;
    expect(validation.dataset['valid']).toBe('true');
    expect(normalizeText(validation.textContent)).toContain('harness.workflow.validation.warnings');
    expect(
      normalizeText(harnessRoot(fixture).querySelector('[data-testid="workflow-validation-warnings"]')?.textContent)
    ).toContain('"Run it" runs with nobody to approve it');

    (harnessRoot(fixture).querySelector('[data-testid="workflow-publish"]') as HTMLButtonElement).click();
    await settleFixture(fixture);
    expect(api.publishWorkflow).toHaveBeenCalledWith('wf-1');
  });

  it('renders validation issues and the valid state', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);

    api.validateWorkflowDocument.mockReturnValue(
      of(
        workflowValidation({
          valid: false,
          issues: [
            {
              code: 'trigger.missing',
              message: 'A workflow requires exactly one trigger block',
            },
          ],
        })
      )
    );
    buttonByText(fixture, 'harness.workflow.action.validate')!.click();
    fixture.detectChanges();

    const invalid = harnessRoot(fixture).querySelector('[data-testid="workflow-validation"]') as HTMLElement;
    expect(invalid.dataset['valid']).toBe('false');
    expect(normalizeText(invalid.textContent)).toContain('harness.workflow.validation.invalid');
    expect(normalizeText(invalid.textContent)).toContain('A workflow requires exactly one trigger block');

    api.validateWorkflowDocument.mockReturnValue(of(workflowValidation()));
    buttonByText(fixture, 'harness.workflow.action.validate')!.click();
    fixture.detectChanges();
    expect(
      (harnessRoot(fixture).querySelector('[data-testid="workflow-validation"]') as HTMLElement).dataset['valid']
    ).toBe('true');
  });

  function byTestId(fixture: ComponentFixture<HarnessWorkflowCanvas>, testId: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  }

  type StreamOptions = {
    onEvent: (event: ReturnType<typeof workflowRunEvent>) => void;
  };

  function captureStream(): { current: StreamOptions | undefined } {
    return {
      get current() {
        const entry = updates.observed.at(-1);
        return entry
          ? { onEvent: (event: ReturnType<typeof workflowRunEvent>) => entry.changed(event) }
          : undefined;
      },
    };
  }

  async function settleLive(fixture: ComponentFixture<HarnessWorkflowCanvas>): Promise<void> {
    for (let turn = 0; turn < 6; turn += 1) await Promise.resolve();
    fixture.detectChanges();
  }

  async function startRun(
    fixture: ComponentFixture<HarnessWorkflowCanvas>,
    run = workflowRunView({
      id: 'run-1',
      workflowId: 'wf-1',
      status: 'running',
      startedAt: Date.now() - 5000,
    })
  ): Promise<void> {
    api.runWorkflow.mockReturnValue(of(run));
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-start"]') as HTMLButtonElement).click();
    await settleLive(fixture);
  }

  it('starts the run with wait:false and renders the live run id, status, and elapsed time', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();

    await startRun(fixture);

    expect(api.runWorkflow).toHaveBeenCalledWith('wf-1', {
      input: '',
      wait: false,
    });
    expect(api.workflowRunEvents).toHaveBeenCalledWith('run-1', -1);
    expect(updates.observed.at(-1)).toMatchObject({ name: WORKFLOW_RUN_UPDATES, id: 'run-1' });
    expect(stream.current).toBeDefined();

    expect(normalizeText(byTestId(fixture, 'workflow-run-id')?.textContent)).toBe('run-1');
    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('running');
    expect(byTestId(fixture, 'workflow-run-live')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-run-elapsed')).not.toBeNull();
  });

  it('asks for the approval credential when the start is wider than the default', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.runWorkflow
      .mockReturnValueOnce(
        throwError(() => ({
          status: 401,
          error: '[ApprovalRequiredError][401] approval required',
        }))
      )
      .mockReturnValue(of(workflowRunView({ id: 'run-2', workflowId: 'wf-1', status: 'running' })));
    const fixture = mount();
    await selectFirst(fixture);

    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-start"]') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(byTestId(fixture, 'workflow-approval')).not.toBeNull();
    const input = byTestId(fixture, 'workflow-approval-token')!.querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settleLive(fixture);
    byTestId(fixture, 'workflow-approval-submit')!.querySelector('button')!.click();
    await settleLive(fixture);

    expect(api.runWorkflow).toHaveBeenCalledTimes(2);
    expect(api.runWorkflow).toHaveBeenLastCalledWith(
      'wf-1',
      { input: '', wait: false },
      { token: 'the-token' }
    );
    expect(byTestId(fixture, 'workflow-approval')).toBeNull();
  });

  it('applies streamed block statuses, chunks, and logs to the live detail', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'trigger',
        payload: { nodeId: 'trigger', kind: 'trigger' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 2,
        type: 'workflow/block-end',
        blockId: 'trigger',
        payload: { nodeId: 'trigger', status: 'succeeded', output: 'go' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 3,
        type: 'workflow/block-start',
        blockId: 'llm',
        payload: { nodeId: 'llm', kind: 'llm' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 4,
        type: 'workflow/chunk',
        blockId: 'llm',
        payload: { nodeId: 'llm', text: 'Partial ' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 5,
        type: 'workflow/chunk',
        blockId: 'llm',
        payload: { nodeId: 'llm', text: 'answer' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 6,
        type: 'workflow/log',
        blockId: 'llm',
        payload: { nodeId: 'llm', message: 'thinking hard' },
      })
    );
    fixture.detectChanges();

    expect(byTestId(fixture, 'workflow-block-trigger')?.dataset['status']).toBe('succeeded');
    expect(byTestId(fixture, 'workflow-block-llm')?.dataset['status']).toBe('running');
    expect(normalizeText(byTestId(fixture, 'workflow-log-output-llm')?.textContent)).toContain('Partial answer');
    expect(normalizeText(harnessRoot(fixture).textContent)).toContain('thinking hard');
  });

  it('pauses and goes on', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'llm',
        payload: { nodeId: 'llm', kind: 'llm' },
      })
    );
    fixture.detectChanges();

    api.pauseWorkflowRun.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: 'This run is not going' }))
    );
    const pause = byTestId(fixture, 'workflow-run-pause')!.querySelector('button') as HTMLButtonElement;
    expect(pause).not.toBeNull();
    pause.click();
    await settleLive(fixture);
    expect(api.pauseWorkflowRun).toHaveBeenCalledWith('run-1');
    expect(normalizeText(byTestId(fixture, 'workflow-alert')?.textContent)).toContain(
      'This run is not going'
    );
    expect(
      (byTestId(fixture, 'workflow-run-pause')!.querySelector('button') as HTMLButtonElement).disabled
    ).toBe(false);

    api.pauseWorkflowRun.mockReturnValue(
      of(workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'running', pausing: true }))
    );
    (byTestId(fixture, 'workflow-run-pause')!.querySelector('button') as HTMLButtonElement).click();
    await settleLive(fixture);
    const pausing = byTestId(fixture, 'workflow-run-pause') as HTMLElement;
    expect((pausing.querySelector('button') as HTMLButtonElement).disabled).toBe(true);
    expect(normalizeText(pausing.textContent)).toContain('harness.workflow.run.pausing');

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 2,
        type: 'workflow/run-end',
        payload: { status: 'paused' },
      })
    );
    await settleLive(fixture);
    expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe('paused');
    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('paused');
    expect(normalizeText(byTestId(fixture, 'workflow-run-status')?.textContent)).toContain(
      'harness.workflow.run.paused'
    );
    expect(byTestId(fixture, 'workflow-run-pause')).toBeNull();
    const goOn = byTestId(fixture, 'workflow-run-go-on')!.querySelector('button') as HTMLButtonElement;
    expect(goOn).not.toBeNull();
    expect(normalizeText(goOn.textContent)).toContain('harness.workflow.run.goOn');

    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'paused',
          pendingNodeIds: ['human'],
          pendingNodeId: 'human',
          pendingOptions: ['approve'],
        })
      )
    );
    api.resumeWorkflowRun.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: 'Already resumed' }))
    );
    goOn.click();
    await settleLive(fixture);
    expect(api.resumeWorkflowRun).toHaveBeenCalledWith('run-1');
    expect(fixture.componentInstance.error()).toBe('Already resumed');
    expect(normalizeText(byTestId(fixture, 'workflow-alert')?.textContent)).toContain(
      'Already resumed'
    );
    expect(byTestId(fixture, 'workflow-run-pending-human')).toBeNull();

    api.resumeWorkflowRun.mockReturnValue(
      of(workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'succeeded' }))
    );
    (byTestId(fixture, 'workflow-run-go-on')!.querySelector('button') as HTMLButtonElement).click();
    await settleLive(fixture);
    expect(api.resumeWorkflowRun).toHaveBeenLastCalledWith('run-1');
    expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe('succeeded');
    expect(byTestId(fixture, 'workflow-run-go-on')).toBeNull();
  });

  it('cancels a live run through cancelWorkflowRun and reaches cancelled', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'llm',
        payload: { nodeId: 'llm', kind: 'llm' },
      })
    );
    fixture.detectChanges();

    const cancelled = workflowRunView({
      id: 'run-1',
      workflowId: 'wf-1',
      status: 'cancelled',
      startedAt: Date.now() - 4000,
      finishedAt: Date.now(),
    });
    api.cancelWorkflowRun.mockReturnValue(of({ runId: 'run-1', cancelled: true, status: 'cancelled' as const }));
    api.workflowRun.mockReturnValue(of(cancelled));

    (byTestId(fixture, 'workflow-run-cancel') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(api.cancelWorkflowRun).toHaveBeenCalledWith('run-1');
    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('cancelled');
    expect(byTestId(fixture, 'workflow-run-live')).toBeNull();
    expect(byTestId(fixture, 'workflow-run-cancel')).toBeNull();
  });

  it('clears the live indicator on a terminal failed run and shows the error', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'failed',
          startedAt: Date.now() - 3000,
          finishedAt: Date.now(),
          error: 'provider exploded',
        })
      )
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/run-end',
        payload: { status: 'failed', error: 'provider exploded' },
      })
    );
    await settleLive(fixture);

    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('failed');
    expect(byTestId(fixture, 'workflow-run-live')).toBeNull();
    expect(normalizeText(byTestId(fixture, 'workflow-run-error')?.textContent)).toContain('provider exploded');
  });

  it('reaches a terminal succeeded state and clears the live indicator', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'succeeded',
          startedAt: Date.now() - 3000,
          finishedAt: Date.now(),
          totalCost: 0.3,
          results: [{ nodeId: 'llm', kind: 'llm', status: 'succeeded' }],
        })
      )
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/run-end',
        payload: { status: 'succeeded', totalCost: 0.3 },
      })
    );
    await settleLive(fixture);

    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('succeeded');
    expect(byTestId(fixture, 'workflow-run-live')).toBeNull();
    expect(normalizeText(byTestId(fixture, 'workflow-run-total')?.textContent)).toContain('0.3');
  });

  it('resumes a human gate delivered over the stream', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'human',
        payload: { nodeId: 'human', kind: 'human' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 2,
        type: 'workflow/gate',
        blockId: 'human',
        payload: { nodeId: 'human', options: ['approve', 'reject'] },
      })
    );
    fixture.detectChanges();

    const gate = harnessRoot(fixture).querySelector('[data-testid="workflow-run-pending-human"]') as HTMLElement;
    expect(gate.getAttribute('role')).toBe('group');
    expect(normalizeText(gate.textContent)).toContain('human');

    api.resumeWorkflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'succeeded',
          totalCost: 0.25,
          results: [{ nodeId: 'llm', kind: 'llm', status: 'succeeded' }],
        })
      )
    );
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-human-approve"]') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(api.resumeWorkflowRun).toHaveBeenCalledWith('run-1', 'approve', 'human');
    expect(fixture.componentInstance.run()?.status).toBe('succeeded');
    expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe('succeeded');
  });

  it('answers each gate that waits, also while the run goes on', async () => {
    const flow = workflowView({
      id: 'wf-1',
      name: 'Two gates',
      publishedRevision: 1,
      document: {
        nodes: [
          workflowBlock('trigger', 'trigger'),
          workflowBlock('llm', 'llm', { prompt: 'x', provider: 'deepseek', model: 'deepseek-chat' }),
          workflowBlock('human', 'human', { label: 'Approve', options: ['approve', 'reject'] }),
          workflowBlock('review', 'human', { label: 'Review', options: ['approve', 'reject'] }),
        ],
        edges: [
          { from: 'trigger', to: 'llm' },
          { from: 'trigger', to: 'human' },
          { from: 'trigger', to: 'review' },
        ],
        entry: 'trigger',
      },
    });
    api.workflows.mockReturnValue(of([flow]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'human',
        payload: { nodeId: 'human', kind: 'human' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 2,
        type: 'workflow/gate',
        blockId: 'human',
        payload: { nodeId: 'human', options: ['approve', 'reject'] },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 3,
        type: 'workflow/block-start',
        blockId: 'llm',
        payload: { nodeId: 'llm', kind: 'llm' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 4,
        type: 'workflow/block-start',
        blockId: 'review',
        payload: { nodeId: 'review', kind: 'human' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 5,
        type: 'workflow/gate',
        blockId: 'review',
        payload: { nodeId: 'review', options: ['approve', 'reject'] },
      })
    );
    await settleLive(fixture);

    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('running');
    expect(byTestId(fixture, 'workflow-run-pending-human')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-run-pending-review')).not.toBeNull();
    expect(
      harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-review-reject"]')
    ).not.toBeNull();

    api.resumeWorkflowRun.mockReturnValueOnce(
      throwError(() => ({ status: 409, error: 'This gate is not waiting' }))
    );
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'running',
          pendingNodeIds: ['human', 'review'],
          pendingNodeId: 'human',
          pendingOptions: ['approve', 'reject'],
        })
      )
    );
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-human-approve"]') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(api.resumeWorkflowRun).toHaveBeenLastCalledWith('run-1', 'approve', 'human');
    expect(fixture.componentInstance.error()).toBe('This gate is not waiting');
    expect(normalizeText(byTestId(fixture, 'workflow-alert')?.textContent)).toContain(
      'This gate is not waiting'
    );
    expect(api.workflowRun).toHaveBeenCalledWith('run-1');
    expect(byTestId(fixture, 'workflow-run-pending-human')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-run-pending-review')).not.toBeNull();

    api.resumeWorkflowRun.mockReturnValueOnce(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'running',
          pendingNodeIds: ['review'],
          pendingNodeId: 'review',
          pendingOptions: ['approve', 'reject'],
        })
      )
    );
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-human-approve"]') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(api.resumeWorkflowRun).toHaveBeenLastCalledWith('run-1', 'approve', 'human');
    expect(byTestId(fixture, 'workflow-run-pending-human')).toBeNull();
    expect(byTestId(fixture, 'workflow-run-pending-review')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-run-status')?.dataset['status']).toBe('running');

    api.resumeWorkflowRun.mockReturnValueOnce(
      of(workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'succeeded' }))
    );
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-review-reject"]') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(api.resumeWorkflowRun).toHaveBeenLastCalledWith('run-1', 'reject', 'review');
    expect(byTestId(fixture, 'workflow-run-pending-human')).toBeNull();
    expect(byTestId(fixture, 'workflow-run-pending-review')).toBeNull();
    expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe('succeeded');
  });

  it.each(['succeeded', 'failed', 'cancelled', 'blocked'] as const)(
    'clears the pending human gate and resume controls when resume resolves to %s',
    async (status) => {
      api.workflows.mockReturnValue(of([workflowBody()]));
      const fixture = mount();
      await selectFirst(fixture);
      const stream = captureStream();
      await startRun(fixture);

      stream.current!.onEvent(
        workflowRunEvent({
          seq: 1,
          type: 'workflow/block-start',
          blockId: 'human',
          payload: { nodeId: 'human', kind: 'human' },
        })
      );
      stream.current!.onEvent(
        workflowRunEvent({
          seq: 2,
          type: 'workflow/gate',
          blockId: 'human',
          payload: { nodeId: 'human', options: ['approve', 'reject'] },
        })
      );
      fixture.detectChanges();

      expect(byTestId(fixture, 'workflow-run-pending-human')).not.toBeNull();
      expect(harnessRoot(fixture).querySelectorAll('[data-testid^="workflow-run-resume-"]')).toHaveLength(2);

      api.resumeWorkflowRun.mockReturnValue(
        of(
          workflowRunView({
            id: 'run-1',
            workflowId: 'wf-1',
            status,
            startedAt: Date.now() - 4000,
            finishedAt: Date.now(),
            results: [{ nodeId: 'human', kind: 'human', status }],
          })
        )
      );

      (harnessRoot(fixture).querySelector('[data-testid="workflow-run-resume-human-approve"]') as HTMLButtonElement).click();
      await settleLive(fixture);

      expect(api.resumeWorkflowRun).toHaveBeenCalledWith('run-1', 'approve', 'human');
      expect(harnessRoot(fixture).querySelector('[data-testid^="workflow-run-resume-"]')).toBeNull();
      expect(byTestId(fixture, 'workflow-run-pending-human')).toBeNull();
      expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe(status);
    }
  );

  it("shows history chips and replays a past run's events into blocks and logs", async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const startedAt = Date.now() - 60_000;
    const finishedAt = Date.now() - 57_000;
    api.workflowRunsPage.mockReturnValue(
      of({
        runs: [
          workflowRunView({
            id: 'run-old',
            workflowId: 'wf-1',
            status: 'succeeded',
            totalCost: 0.12,
            currency: 'USD',
            startedAt,
            finishedAt,
          }),
          workflowRunView({
            id: 'run-fail',
            workflowId: 'wf-1',
            status: 'failed',
            totalCost: 0.05,
            startedAt: startedAt - 10_000,
            finishedAt: startedAt - 8_000,
          }),
        ],
        total: 2,
      })
    );
    const fixture = mount();
    await selectFirst(fixture);

    const chip = byTestId(fixture, 'workflow-run-run-old') as HTMLElement;
    expect(chip.dataset['status']).toBe('succeeded');
    const chipText = normalizeText(chip.textContent);
    expect(chipText).toContain('run-old');
    expect(chipText).toContain('succeeded');
    expect(chipText).toContain('0.12');
    expect(chipText).toContain('3s');

    const past = workflowRunView({
      id: 'run-old',
      workflowId: 'wf-1',
      status: 'succeeded',
      totalCost: 0.12,
      startedAt,
      finishedAt,
      results: [
        { nodeId: 'trigger', kind: 'trigger', status: 'succeeded' },
        {
          nodeId: 'llm',
          kind: 'llm',
          status: 'succeeded',
          output: 'historical answer',
        },
      ],
    });
    api.workflowRun.mockReturnValue(of(past));
    api.workflowRunEvents.mockReturnValue(
      of([
        workflowRunEvent({
          runId: 'run-old',
          seq: 1,
          type: 'workflow/block-start',
          blockId: 'llm',
          payload: { nodeId: 'llm', kind: 'llm' },
        }),
        workflowRunEvent({
          runId: 'run-old',
          seq: 2,
          type: 'workflow/log',
          blockId: 'llm',
          payload: { nodeId: 'llm', message: 'history note' },
        }),
        workflowRunEvent({
          runId: 'run-old',
          seq: 3,
          type: 'workflow/run-end',
          payload: { status: 'succeeded' },
        }),
      ])
    );

    chip.click();
    await settleLive(fixture);

    expect(api.workflowRun).toHaveBeenCalledWith('run-old');
    expect(api.workflowRunEvents).toHaveBeenCalledWith('run-old', -1);
    expect(byTestId(fixture, 'workflow-block-llm')?.dataset['status']).toBe('succeeded');
    expect(normalizeText(byTestId(fixture, 'workflow-log-output-llm')?.textContent)).toContain('historical answer');
    expect(normalizeText(harnessRoot(fixture).textContent)).toContain('history note');
  });

  it('shows the reason and stops following when the events read is refused', async () => {
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-missing',
          workflowId: 'wf-1',
          status: 'running',
          startedAt: Date.now(),
        })
      )
    );
    api.workflowRunEvents.mockReturnValue(
      throwError(() => ({ status: 404, error: 'Run not found' }))
    );
    const fixture = mount();
    fixture.componentInstance.openRun('run-missing');
    await settleLive(fixture);

    expect(api.workflowRunEvents).toHaveBeenCalledWith('run-missing', -1);
    expect(fixture.componentInstance.error()).toBe('Run not found');
    expect(fixture.componentInstance.streaming()).toBe(false);
    expect(updates.stop).toHaveBeenCalledTimes(1);
  });

  it('is accessible while a run is live and once it is terminal', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);
    const stream = captureStream();
    await startRun(fixture);

    stream.current!.onEvent(
      workflowRunEvent({
        seq: 1,
        type: 'workflow/block-start',
        blockId: 'llm',
        payload: { nodeId: 'llm', kind: 'llm' },
      })
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 2,
        type: 'workflow/chunk',
        blockId: 'llm',
        payload: { nodeId: 'llm', text: 'streaming' },
      })
    );
    fixture.detectChanges();
    await expectNoAxeViolations(harnessRoot(fixture));

    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-1',
          workflowId: 'wf-1',
          status: 'succeeded',
          startedAt: Date.now() - 2000,
          finishedAt: Date.now(),
          results: [
            {
              nodeId: 'llm',
              kind: 'llm',
              status: 'succeeded',
              output: 'streaming',
            },
          ],
        })
      )
    );
    stream.current!.onEvent(
      workflowRunEvent({
        seq: 3,
        type: 'workflow/run-end',
        payload: { status: 'succeeded' },
      })
    );
    await settleLive(fixture);
    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('publishes the selected workflow and reports the new revision', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await selectFirst(fixture);

    api.publishWorkflow.mockReturnValue(of(workflowVersion({ id: 'wf-1:v3', workflowId: 'wf-1', revision: 3 })));
    buttonByText(fixture, 'harness.workflow.action.publish')!.click();
    await settleFixture(fixture);

    expect(api.publishWorkflow).toHaveBeenCalledWith('wf-1');
    expect(api.workflow).toHaveBeenCalledWith('wf-1');
    expect(normalizeText(harnessRoot(fixture).querySelector('[data-testid="workflow-status"]')?.textContent)).toContain(
      'Published v3'
    );
  });

  it('creates a new workflow through save', async () => {
    const fixture = mount();
    const created = workflowView({ id: 'wf-new', name: 'Untitled workflow' });
    api.createWorkflow.mockReturnValue(of(created));

    fixture.componentInstance.name.set('New flow');
    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);

    expect(api.createWorkflow).toHaveBeenCalledTimes(1);
    expect(api.createWorkflow.mock.calls[0][0]).toMatchObject({
      name: 'New flow',
      document: { entry: 'trigger-1' },
    });
    expect(normalizeText(harnessRoot(fixture).querySelector('[data-testid="workflow-status"]')?.textContent)).toBe(
      'Saved'
    );
  });

  it('resets the editor for a new workflow', async () => {
    const fixture = mount();
    await selectFirst(fixture);
    expect(fixture.componentInstance.selected()).toBeDefined();

    buttonByText(fixture, 'harness.workflow.action.new')!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selected()).toBeUndefined();
    expect(fixture.componentInstance.name()).toBe('Untitled workflow');
    expect(fixture.componentInstance.doc().nodes).toHaveLength(1);
  });

  it('is accessible with a workflow loaded', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.agents.mockReturnValue(of([agentProfileView({ id: 'a1', name: 'Reviewer' })]));
    const fixture = mount();
    await selectFirst(fixture);

    await expectNoAxeViolations(harnessRoot(fixture));
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const fixture = mount();
    const host = harnessRoot(fixture);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('renders every theme slot and keyed record entry through the DOM', async () => {
    const flow = themeWorkflow();
    const second = workflowView({ id: 'wf-second', name: 'Second flow' });
    api.workflows.mockReturnValue(of([flow, second]));
    const fixture = mount();
    await settleFixture(fixture);

    // Loaded state: header, chips, toolbar, stage, edges, wired run panel.
    for (const slot of [
      harnessWorkflowCanvasTheme.root,
      harnessWorkflowCanvasTheme.header,
      harnessWorkflowCanvasTheme.heading,
      harnessWorkflowCanvasTheme.title,
      harnessWorkflowCanvasTheme.mix,
      harnessWorkflowCanvasTheme.counts,
      harnessWorkflowCanvasTheme.meta,
      harnessWorkflowCanvasTheme.actions,
      harnessWorkflowCanvasTheme.button,
      harnessWorkflowCanvasTheme.list,
      harnessWorkflowCanvasTheme.chip,
      harnessWorkflowCanvasTheme.chipActive,
      harnessWorkflowCanvasTheme.chipMeta,
      harnessWorkflowCanvasTheme.body,
      harnessWorkflowCanvasTheme.side,
      harnessWorkflowCanvasTheme.canvas,
      harnessWorkflowCanvasTheme.inspector,
      harnessWorkflowCanvasTheme.field,
      harnessWorkflowCanvasTheme.input,
      harnessWorkflowCanvasTheme.bar,
      harnessWorkflowCanvasTheme.canvasframe,
      harnessWorkflowCanvasTheme.stagescroll,
      harnessWorkflowCanvasTheme.stage,
      harnessWorkflowCanvasTheme.wires,
      harnessWorkflowCanvasTheme.wireLabel,
      harnessWorkflowCanvasTheme.nodes,
      harnessWorkflowCanvasTheme.node,
      harnessWorkflowCanvasTheme.nodeHead,
      harnessWorkflowCanvasTheme.nodeKind,
      harnessWorkflowCanvasTheme.nodeLabel,
      harnessWorkflowCanvasTheme.nodeIo,
      harnessWorkflowCanvasTheme.nodeCommand,
      harnessWorkflowCanvasTheme.port,
      harnessWorkflowCanvasTheme.portIn,
      harnessWorkflowCanvasTheme.portOut,
      harnessWorkflowCanvasTheme.legend,
      harnessWorkflowCanvasTheme.zoom,
      harnessWorkflowCanvasTheme.zoomGroup,
      harnessWorkflowCanvasTheme.toolbarHint,
      harnessWorkflowCanvasTheme.stageBox,
      harnessWorkflowCanvasTheme.swatch,
      harnessWorkflowCanvasTheme.stageHint,
      harnessWorkflowCanvasTheme.edges,
      harnessWorkflowCanvasTheme.edgeForm,
      harnessWorkflowCanvasTheme.edgeList,
      harnessWorkflowCanvasTheme.edge,
      harnessWorkflowCanvasTheme.subtitle,
      harnessWorkflowCanvasTheme.link,
      harnessWorkflowCanvasTheme.linkNeutral,
      harnessWorkflowCanvasTheme.run,
      harnessWorkflowCanvasTheme.runForm,
      harnessWorkflowCanvasTheme.runs,
      harnessWorkflowCanvasTheme.runsHead,
      harnessWorkflowCanvasTheme.hint,
      harnessWorkflowCanvasTheme.empty,
    ]) {
      expectSlotRendered(fixture, slot);
    }
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.badge.mixed);
    for (const entry of Object.values(harnessWorkflowCanvasTheme.wire)) expectSlotRendered(fixture, entry);
    for (const entry of Object.values(harnessWorkflowCanvasTheme.nodeTone)) expectSlotRendered(fixture, entry);
    for (const entry of Object.values(harnessWorkflowCanvasTheme.swatchTone)) expectSlotRendered(fixture, entry);

    // Message, error and validation states.
    fixture.componentInstance.message.set('Saved');
    api.validateWorkflowDocument.mockReturnValue(of(workflowValidation()));
    fixture.componentInstance.validate();
    fixture.componentInstance.error.set('Boom');
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.status);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.validation.valid);
    api.validateWorkflowDocument.mockReturnValue(of(workflowValidation({ valid: false, issues: [] })));
    fixture.componentInstance.validate();
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.validation.invalid);

    // Selected node state.
    fixture.componentInstance.selectedNodeId.set('trigger');
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.nodeActive);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.nodeKindActive);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.nodeSelected);
    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-node-selected"]')).not.toBeNull();

    // Recorded runs and the open run chip.
    const recorded = workflowRunView({
      id: 'run-theme',
      workflowId: 'wf-theme',
      status: 'running',
      startedAt: Date.now() - 1000,
    });
    fixture.componentInstance.runs.set([recorded]);
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runList);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runChip);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runChipId);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runChipStatus);
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runChipCost);
    fixture.componentInstance.run.set(recorded);
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.runChipActive);

    // Live run: seven statuses on the stage nodes, the cost table and the log.
    const nodeIds = flow.document.nodes.map((node) => node.id);
    const statusByNode: Record<string, WorkflowRunStatus> = {
      trigger: 'pending',
      llm: 'running',
      agent: 'awaiting_human',
      human: 'awaiting_human', // parked at the gate; the node shows the held badge instead
      notify: 'succeeded',
      command: 'failed',
      branch: 'blocked',
      merge: 'cancelled',
    };
    const statused = nodeIds.map((nodeId, index) => ({
      nodeId,
      kind: 'llm',
      status: statusByNode[nodeId] ?? 'pending',
      output: index === 0 ? 'go' : '',
      logs: [],
      ...(index === 1 ? { error: 'boom' } : {}),
      ...(index === 6 ? { cards: [{ id: 'c1', title: 'One' }] } : {}),
    }));
    const live: WorkflowLiveRun = {
      runId: 'run-theme',
      workflowId: 'wf-theme',
      status: 'awaiting_human',
      error: 'run failed',
      startedAt: Date.now() - 5000,
      pendingNodeId: 'human',
      pendingOptions: ['approve', 'reject'],
      totalCost: 0.5,
      totalTokens: 10,
      currency: 'USD',
      lastSeq: 3,
      blocks: statused,
      logs: [
        { seq: 1, ts: Date.now(), type: 'workflow/run-end', text: 'done' },
        { seq: 2, ts: Date.now(), type: 'workflow/cancel', error: 'stopped' },
        { seq: 3, ts: Date.now(), type: 'workflow/log', text: 'thinking' },
      ],
    };
    fixture.componentInstance.streaming.set(true);
    fixture.componentInstance.live.set(live);
    fixture.detectChanges();

    for (const slot of [
      harnessWorkflowCanvasTheme.live,
      harnessWorkflowCanvasTheme.liveDot,
      harnessWorkflowCanvasTheme.runResult,
      harnessWorkflowCanvasTheme.runHead,
      harnessWorkflowCanvasTheme.runSummary,
      harnessWorkflowCanvasTheme.runId,
      harnessWorkflowCanvasTheme.runTime,
      harnessWorkflowCanvasTheme.gate,
      harnessWorkflowCanvasTheme.nodeHeld,
      harnessWorkflowCanvasTheme.nodeGate,
      harnessWorkflowCanvasTheme.costs,
      harnessWorkflowCanvasTheme.costsRowActive,
      harnessWorkflowCanvasTheme.logs,
      harnessWorkflowCanvasTheme.logList,
      harnessWorkflowCanvasTheme.logEntry,
      harnessWorkflowCanvasTheme.logHead,
      harnessWorkflowCanvasTheme.logEvent,
      harnessWorkflowCanvasTheme.logLine,
      harnessWorkflowCanvasTheme.logLineError,
      harnessWorkflowCanvasTheme.log,
      harnessWorkflowCanvasTheme.cards,
      harnessWorkflowCanvasTheme.buttonDanger,
      harnessWorkflowCanvasTheme.alert,
    ]) {
      expectSlotRendered(fixture, slot);
    }
    for (const status of RUN_STATUSES) expectSlotRendered(fixture, harnessWorkflowCanvasTheme.nodeStatus[status]);
    for (const status of RUN_STATUSES) expectSlotRendered(fixture, harnessWorkflowCanvasTheme.state[status]);
    for (const entry of Object.values(harnessWorkflowCanvasTheme.logEntryEvent)) expectSlotRendered(fixture, entry);

    // Badge variants by document composition.
    fixture.componentInstance.doc.set({ nodes: [workflowBlock('trigger', 'trigger')], edges: [], entry: 'trigger' });
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.badge.deterministic);
    fixture.componentInstance.doc.set({ nodes: [workflowBlock('llm', 'llm')], edges: [], entry: 'llm' });
    fixture.detectChanges();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.badge.llm);
  });

  function mountAt(params: {
    snapshot?: Record<string, string>;
    stream?: Subject<ParamMap>;
  } = {}): ComponentFixture<HarnessWorkflowCanvas> {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [HarnessWorkflowCanvas],
      providers: [
        mediaProvider(),
        ...harnessTestProviders(api),
        confirmProvider(),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap(params.snapshot ?? {}),
            },
            ...(params.stream ? { paramMap: params.stream.asObservable() } : {}),
          },
        },
      ],
    });
    return mount();
  }

  it('a new address loads its workflow', async () => {
    const params = new Subject<ParamMap>();
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));
    const fixture = mountAt({ stream: params });
    await settleFixture(fixture);
    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');

    params.next(convertToParamMap({ workflowId: 'wf-2' }));
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(api.workflowRunsPage).toHaveBeenCalledWith('wf-2', 1);
  });

  it('choosing another one changes the address', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));
    const fixture = mount();
    await settleFixture(fixture);

    const chip = harnessRoot(fixture).querySelector('[data-testid="workflow-chip-wf-2"]') as HTMLElement;
    chip.click();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(navigate).toHaveBeenCalledWith(['/studio/workflows', 'wf-2'], { replaceUrl: true });
  });

  it('saves the project of the workflow', async () => {
    api.projects.mockReturnValue(
      of([
        projectView({ id: 'p1', name: 'Alpha', key: 'ALP' }),
        projectView({ id: 'p2', name: 'Beta', key: 'BET' }),
      ])
    );
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.updateWorkflow.mockImplementation((id: string, body: Record<string, unknown>) =>
      of(workflowView({ id, name: 'Release gate', projectId: (body?.['projectId'] as string | null) ?? undefined }))
    );
    const fixture = mount();
    await selectFirst(fixture);

    const select = harnessRoot(fixture).querySelector('[data-testid="workflow-project-select"]') as HTMLElement;
    expect(select).not.toBeNull();
    expect(fixture.componentInstance.projectOptions().map((option) => option.value)).toEqual(['', 'p1', 'p2']);
    fixture.componentInstance.projectId.set('p2');
    fixture.detectChanges();
    expect(fixture.componentInstance.selectedProjectName()).toBe('Beta');

    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);

    expect(api.updateWorkflow).toHaveBeenCalledWith(
      'wf-1',
      expect.objectContaining({ projectId: 'p2' })
    );

    fixture.componentInstance.projectId.set('');
    fixture.detectChanges();
    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);
    expect(api.updateWorkflow).toHaveBeenLastCalledWith(
      'wf-1',
      expect.objectContaining({ projectId: null })
    );
  });

  it('saving after choosing another one stays on it', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));
    api.updateWorkflow.mockReturnValue(of(second));
    const fixture = mount();
    await settleFixture(fixture);

    (harnessRoot(fixture).querySelector('[data-testid="workflow-chip-wf-2"]') as HTMLElement).click();
    await settleFixture(fixture);
    const navigations = navigate.mock.calls.length;
    expect(navigations).toBe(1);

    buttonByText(fixture, 'harness.workflow.action.save')!.click();
    await settleFixture(fixture);

    expect(api.updateWorkflow).toHaveBeenCalledWith('wf-2', expect.anything());
    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(navigate.mock.calls.length).toBe(navigations);
  });

  it('a new workflow that is not saved keeps the address', async () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([workflowBody(), second]));
    const fixture = mountAt({ snapshot: { workflowId: 'wf-2' } });
    await settleFixture(fixture);
    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');

    buttonByText(fixture, 'harness.workflow.action.new')!.click();
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()).toBeUndefined();
    expect(navigate).not.toHaveBeenCalled();
  });

  it('an address of no workflow says so', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mountAt({ snapshot: { workflowId: 'wf-missing' } });
    await settleFixture(fixture);

    expect(fixture.componentInstance.selected()).toBeUndefined();
    const alert = harnessRoot(fixture).querySelector('[data-testid="workflow-alert"]') as HTMLElement;
    expect(alert).not.toBeNull();
    expect(normalizeText(alert.textContent)).toContain('harness.workflow.error.notFound');
  });

  it('draws the nine kinds of block', async () => {
    const nodes = BLOCK_KINDS.map((kind) => workflowBlock(kind, kind));
    const document = {
      nodes,
      edges: BLOCK_KINDS.slice(1).map((kind, index) => ({
        from: BLOCK_KINDS[index],
        to: kind,
      })),
      entry: 'trigger',
    };
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-nine', name: 'Nine', document })]));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    const menuRows = fixture.componentInstance.blockMenuItems.map((item) => item.id);
    expect(menuRows).toHaveLength(10);
    expect(new Set(menuRows)).toEqual(new Set([...BLOCK_KINDS, 'agent-cards']));
    const drawn = Array.from(
      root.querySelectorAll<HTMLElement>('li[data-testid^="workflow-node-"]')
    ).map((item) => item.getAttribute('data-block-kind'));
    expect(drawn).toHaveLength(9);
    expect(new Set(drawn)).toEqual(new Set(BLOCK_KINDS));
  });

  it('the block says its model, its limit and its form', async () => {
    const document = {
      nodes: [
        { id: 'trigger', kind: 'trigger' as const, label: 'Start' },
        {
          id: 'llm',
          kind: 'llm' as const,
          label: 'Classify',
          prompt: 'Classify the ticket',
          provider: 'deepseek',
          model: 'deepseek-chat',
          config: {
            maxOutputTokens: 2000,
            schema: '{"type":"object","properties":{"size":{"type":"string"}}}',
          },
        },
        { id: 'notify', kind: 'notify' as const, label: 'Done', message: '{{last}}' },
      ],
      edges: [
        { from: 'trigger', to: 'llm' },
        { from: 'llm', to: 'notify' },
      ],
      entry: 'trigger',
    };
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-answer', name: 'Answer', document })]));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const llm = root.querySelector('li[data-testid="workflow-node-llm"]') as HTMLElement;
    expect(llm, 'llm stage node').not.toBeNull();
    expect(normalizeText(llm.querySelector('[data-slot="node-model"]')?.textContent)).toBe(
      'deepseek-chat'
    );
    expect(normalizeText(llm.querySelector('[data-slot="node-max-out"]')?.textContent)).toContain(
      'harness.workflow.stage.maxOut'
    );
    expect(normalizeText(llm.querySelector('[data-slot="node-max-out"]')?.textContent)).toContain(
      'n=2k'
    );
    expect(normalizeText(llm.querySelector('[data-slot="node-form"]')?.textContent)).toBe(
      'harness.workflow.stage.form'
    );
    expect(root.querySelectorAll('[data-slot="node-form"]')).toHaveLength(1);

    const noForm = {
      ...document,
      nodes: document.nodes.map((node) =>
        node.id === 'llm' ? { ...node, config: { maxOutputTokens: 500 } } : node
      ),
    };
    api.workflows.mockReturnValue(of([workflowView({ id: 'wf-plain', name: 'Plain', document: noForm })]));
    const plain = mount();
    await settleFixture(plain);
    const plainRoot = harnessRoot(plain);
    expect(plainRoot.querySelector('li[data-testid="workflow-node-llm"] [data-slot="node-form"]')).toBeNull();
    expect(
      normalizeText(plainRoot.querySelector('li[data-testid="workflow-node-llm"] [data-slot="node-max-out"]')?.textContent)
    ).toContain('n=500');
  });

  it('the page has the regions of its map in order', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);
    const checkOrder = (): void => {
      const root = harnessRoot(fixture);
      const side = root.querySelector('[data-testid="workflow-side"]') as HTMLElement;
      const canvas = root.querySelector('[data-testid="workflow-canvas-region"]') as HTMLElement;
      const inspector = root.querySelector('[data-testid="workflow-inspector-region"]') as HTMLElement;
      expect(side).not.toBeNull();
      expect(canvas).not.toBeNull();
      expect(inspector).not.toBeNull();
      expect(side.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(canvas.compareDocumentPosition(inspector) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(side.contains(root.querySelector('[data-testid="workflow-runs"]'))).toBe(true);
      expect(canvas.contains(root.querySelector('[data-testid="workflow-canvas-bar"]'))).toBe(true);
      expect(side.contains(root.querySelector('[data-testid="workflow-list"]'))).toBe(true);
      expect(inspector.contains(root.querySelector('[data-testid="inspector-empty"]'))).toBe(true);
    };
    checkOrder();

    const width = window.innerWidth;
    try {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 });
      window.dispatchEvent(new Event('resize'));
      fixture.detectChanges();
      checkOrder();
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
      window.dispatchEvent(new Event('resize'));
    }
  });

  it('draws the parts of the map in order', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowVersions.mockReturnValue(
      of([workflowVersion({ id: 'wf-1:v2', workflowId: 'wf-1', revision: 2, document: flow.document })])
    );
    api.workflowTriggers.mockReturnValue(
      of({
        triggers: [
          {
            workflowId: 'wf-1',
            name: 'Release gate',
            trigger: { kind: 'schedule', timing: { kind: 'every', everySeconds: 60, startAt: 0 } },
            on: false,
            atOnce: 3,
            perHour: 20,
            waiting: 0,
          },
        ],
        waitingRuns: [],
      })
    );
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const ids = Array.from(root.querySelectorAll<HTMLElement>('[data-testid]')).map(
      (element) => element.dataset['testid'] ?? ''
    );
    const at = (testId: string): number => ids.indexOf(testId);

    // Header: name, mix badge, versions, New, Save, Validate, Run test, Publish last.
    const heading = byTestId(fixture, 'workflow-heading') as HTMLElement;
    expect(normalizeText(heading.textContent)).toBe('Release gate');
    expect(heading.compareDocumentPosition(byTestId(fixture, 'workflow-mix')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(at('workflow-versions-button')).toBeLessThan(at('workflow-new'));
    expect(at('workflow-new')).toBeLessThan(at('workflow-save'));
    expect(at('workflow-save')).toBeLessThan(at('workflow-validate'));
    expect(at('workflow-validate')).toBeLessThan(at('workflow-run-start'));
    expect(at('workflow-run-start')).toBeLessThan(at('workflow-publish'));
    const headerButtons = Array.from(
      root.querySelectorAll<HTMLElement>('header [data-testid]')
    ).map((element) => element.dataset['testid']);
    expect(headerButtons.at(-1)).toBe('workflow-publish');

    // Left: list with filter and trigger kind chip, then runs.
    expect(byTestId(fixture, 'workflow-list')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'workflow-list')!.textContent)).toContain('harness.workflow.list.title');
    const filter = byTestId(fixture, 'workflow-list-filter')!.querySelector('input') as HTMLInputElement;
    expect(filter.getAttribute('type')).toBe('search');
    expect(normalizeText(byTestId(fixture, 'workflow-chip-wf-1')!.textContent)).toContain(
      'harness.workflow.trigger.kind.schedule'
    );
    expect(normalizeText(byTestId(fixture, 'workflow-runs')!.textContent)).toContain('harness.workflow.runs.title');

    filter.value = 'nothing matches';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'workflow-list-none')?.textContent)).toContain('harness.workflow.list.none');
    filter.value = '';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    // Bar over the canvas: meta left, held and add node right.
    const bar = byTestId(fixture, 'workflow-canvas-bar') as HTMLElement;
    expect(bar.contains(byTestId(fixture, 'workflow-meta'))).toBe(true);
    expect(bar.contains(byTestId(fixture, 'workflow-add-block'))).toBe(true);
    expect(byTestId(fixture, 'workflow-held')).toBeNull();
    expect(byTestId(fixture, 'workflow-run-input')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-stage-scroll')).not.toBeNull();
    expect(byTestId(fixture, 'workflow-inspector-region')).not.toBeNull();

    // Three columns in order: side, canvas, inspector.
    const side = byTestId(fixture, 'workflow-side') as HTMLElement;
    const canvas = byTestId(fixture, 'workflow-canvas-region') as HTMLElement;
    const inspector = byTestId(fixture, 'workflow-inspector-region') as HTMLElement;
    expect(side.compareDocumentPosition(canvas) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(canvas.compareDocumentPosition(inspector) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('the runs say what started them and come by page', async () => {
    const startedAt = Date.now() - 60_000;
    const runTask = workflowRunView({
      id: 'run-task',
      workflowId: 'wf-1',
      status: 'succeeded',
      cause: { kind: 'task', text: 'From card OPS-1' },
      startedAt,
      finishedAt: startedAt + 3000,
    });
    const runSchedule = workflowRunView({
      id: 'run-schedule',
      workflowId: 'wf-1',
      status: 'failed',
      cause: { kind: 'schedule' },
      draft: true,
      startedAt: startedAt - 10_000,
    });
    const runOlder = workflowRunView({
      id: 'run-older',
      workflowId: 'wf-1',
      status: 'cancelled',
      cause: { kind: 'person' },
      startedAt: startedAt - 20_000,
    });
    api.workflowRunsPage.mockReturnValueOnce(of({ runs: [runTask, runSchedule], total: 3 }));
    const fixture = mount();
    await selectFirst(fixture);
    const root = harnessRoot(fixture);

    const taskText = normalizeText(byTestId(fixture, 'workflow-run-run-task')?.textContent);
    expect(taskText).toContain('From card OPS-1');
    expect(taskText).not.toContain('harness.workflow.cause.person');
    const scheduleText = normalizeText(byTestId(fixture, 'workflow-run-run-schedule')?.textContent);
    expect(scheduleText).toContain('harness.workflow.cause.schedule');
    expect(scheduleText).toContain('harness.workflow.runs.test');

    const more = byTestId(fixture, 'workflow-runs-more') as HTMLElement;
    expect(more).not.toBeNull();
    expect(normalizeText(more.textContent)).toContain('harness.workflow.runs.more');

    api.workflowRunsPage.mockReturnValueOnce(of({ runs: [runOlder], total: 3 }));
    (more.querySelector('button') as HTMLButtonElement).click();
    await settleFixture(fixture);
    expect(api.workflowRunsPage).toHaveBeenLastCalledWith('wf-1', 2);
    expect(root.querySelectorAll('li [data-testid^="workflow-run-run-"]')).toHaveLength(3);
    expect(byTestId(fixture, 'workflow-runs-more')).toBeNull();

    const refreshed = workflowRunView({ id: 'run-new', workflowId: 'wf-1', status: 'running', startedAt });
    api.workflowRunsPage.mockReturnValueOnce(of({ runs: [refreshed, runTask], total: 5 }));
    const workflowsUpdate = updates.observed.find((entry) => entry.name === WORKFLOWS_UPDATES);
    expect(workflowsUpdate?.id).toBe('all');
    workflowsUpdate!.changed();
    await settleFixture(fixture);
    expect(api.workflowRunsPage).toHaveBeenLastCalledWith('wf-1', 1);
    const shown = Array.from(root.querySelectorAll<HTMLElement>('li [data-testid^="workflow-run-run-"]')).map(
      (element) => element.dataset['testid']
    );
    expect(shown).toEqual([
      'workflow-run-run-new',
      'workflow-run-run-task',
      'workflow-run-run-schedule',
      'workflow-run-run-older',
    ]);
    expect(normalizeText(byTestId(fixture, 'workflow-runs-more')?.textContent)).toContain('harness.workflow.runs.more');
  });

  it('leads to what waits for the person', async () => {
    const first = workflowBody();
    const second = workflowView({ id: 'wf-2', name: 'Second flow' });
    api.workflows.mockReturnValue(of([first, second]));
    api.workflowTriggers.mockReturnValue(
      of({
        triggers: [],
        waitingRuns: [
          { runId: 'run-newer', workflowId: 'wf-1', name: 'Release gate', since: 200 },
          { runId: 'run-oldest', workflowId: 'wf-2', name: 'Second flow', since: 100 },
        ],
      })
    );
    api.workflowRun.mockReturnValue(
      of(
        workflowRunView({
          id: 'run-oldest',
          workflowId: 'wf-2',
          status: 'awaiting_human',
          pendingNodeId: 'human',
          pendingOptions: ['approve', 'reject'],
          startedAt: Date.now() - 1000,
        })
      )
    );
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    expect(fixture.componentInstance.selected()?.id).toBe('wf-1');

    const held = byTestId(fixture, 'workflow-held') as HTMLElement;
    expect(held).not.toBeNull();
    expect(normalizeText(held.textContent)).toContain('2');
    expect(normalizeText(held.textContent)).toContain('harness.workflow.held');

    (held.querySelector('button') as HTMLButtonElement).click();
    await settleLive(fixture);

    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/studio/workflows', 'wf-2'], { replaceUrl: true });
    expect(fixture.componentInstance.selected()?.id).toBe('wf-2');
    expect(api.workflowRun).toHaveBeenCalledWith('run-oldest');
    expect(byTestId(fixture, 'workflow-run-detail')?.dataset['status']).toBe('awaiting_human');
    expect(normalizeText(byTestId(fixture, 'workflow-run-pending-human')?.textContent)).toContain('human');
    expect(root.querySelector('[data-testid="workflow-run-resume-human-approve"]')).not.toBeNull();
  });

  it('relabels the versions menu when the language changes', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowVersions.mockReturnValue(
      of([
        workflowVersion({ id: 'wf-1:v1', workflowId: 'wf-1', revision: 1, document: flow.document }),
        workflowVersion({ id: 'wf-1:v2', workflowId: 'wf-1', revision: 2, document: flow.document }),
      ])
    );
    let language = 'en';
    translate.instant.mockImplementation((key: string, params?: Record<string, unknown>) =>
      params ? `${language}:${key}:${String(params['n'])}` : `${language}:${key}`
    );
    const fixture = mount();
    await settleFixture(fixture);
    const button = byTestId(fixture, 'workflow-versions-button')!.querySelector('button') as HTMLButtonElement;
    button.click();
    fixture.detectChanges();
    const label = (): string => normalizeText(versionsMenuItem(fixture, '2')?.textContent);
    expect(label()).toContain('en:harness.workflow.versions.row:2');

    language = 'pt';
    languages.next({ lang: 'pt' });
    fixture.detectChanges();
    expect(label()).toContain('pt:harness.workflow.versions.row:2');
  });

  it('restores a version, asking when something would be lost', async () => {
    const flow = workflowBody();
    const document = flow.document;
    const previousDocument = {
      nodes: [workflowBlock('trigger-1', 'trigger')],
      edges: [],
      entry: 'trigger-1',
    };
    api.workflows.mockReturnValue(of([flow]));
    api.workflowVersions.mockReturnValue(
      of([
        workflowVersion({ id: 'wf-1:v1', workflowId: 'wf-1', revision: 1, document: previousDocument }),
        workflowVersion({ id: 'wf-1:v2', workflowId: 'wf-1', revision: 2, document }),
      ])
    );
    api.restoreWorkflowVersion.mockReturnValue(of(flow));
    api.workflow.mockReturnValue(of(flow));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    const button = byTestId(fixture, 'workflow-versions-button')!.querySelector('button') as HTMLButtonElement;
    expect(normalizeText(button.textContent)).toContain('harness.workflow.versions.published');
    expect(normalizeText(button.textContent)).toContain('n=2');

    button.click();
    fixture.detectChanges();
    const rows = Array.from(root.querySelectorAll<HTMLElement>('[data-testid^="workflow-versions-"]'))
      .filter((element) => /^workflow-versions-\d+$/.test(element.dataset['testid'] ?? ''))
      .map((element) => element.dataset['testid']);
    expect(rows).toEqual(['workflow-versions-2', 'workflow-versions-1']);

    (versionsMenuItem(fixture, '1') as HTMLButtonElement).click();
    await settleFixture(fixture);
    expect(confirmRestore).not.toHaveBeenCalled();
    expect(api.restoreWorkflowVersion).toHaveBeenCalledWith('wf-1', 1);
    expect(api.workflow).toHaveBeenCalledWith('wf-1');
    const status = byTestId(fixture, 'workflow-status') as HTMLElement;
    expect(normalizeText(status.textContent)).toContain('harness.workflow.versions.restored');
    expect(normalizeText(status.textContent)).toContain('n=1');

    // A draft that differs from the last published version asks first.
    fixture.componentInstance.doc.update((current) => ({
      ...current,
      nodes: [...current.nodes, workflowBlock('extra', 'notify')],
    }));
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'workflow-versions-button')!.textContent)).toContain(
      'harness.workflow.versions.draft'
    );
    confirmRestore.mockResolvedValueOnce(false);
    (byTestId(fixture, 'workflow-versions-button')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (versionsMenuItem(fixture, '2') as HTMLButtonElement).click();
    await settleFixture(fixture);
    expect(confirmRestore).toHaveBeenCalledTimes(1);
    expect(api.restoreWorkflowVersion).toHaveBeenCalledTimes(1);

    (byTestId(fixture, 'workflow-versions-button')!.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    (versionsMenuItem(fixture, '2') as HTMLButtonElement).click();
    await settleFixture(fixture);
    expect(confirmRestore).toHaveBeenCalledTimes(2);
    expect(api.restoreWorkflowVersion).toHaveBeenLastCalledWith('wf-1', 2);
  });

  it('with no workflow it offers to make one', async () => {
    api.workflows.mockReturnValue(of([]));
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    const empty = byTestId(fixture, 'workflow-empty') as HTMLElement;
    expect(empty).not.toBeNull();
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.emptyActions);
    const text = normalizeText(empty.textContent);
    expect(text).toContain('harness.workflow.list.empty');
    expect(text).toContain('harness.workflow.list.emptyHint');
    expect(normalizeText(byTestId(fixture, 'workflow-heading')?.textContent)).toContain('harness.workflow.title');
    const create = empty.querySelector('[data-testid="workflow-empty-new"] button') as HTMLButtonElement | null;
    expect(create).not.toBeNull();
    expect(normalizeText(create!.textContent)).toContain('harness.workflow.action.new');

    create!.click();
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-empty')).toBeNull();
    expect(byTestId(fixture, 'workflow-name-input')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'workflow-heading')?.textContent)).toContain('Untitled workflow');
    expect(root.querySelector('[data-testid="workflow-stage-scroll"]')).not.toBeNull();
  });

  const SCHEDULE_TRIGGER = {
    kind: 'schedule' as const,
    timing: { kind: 'cron' as const, expression: '0 9 * * *', timeZone: 'UTC' },
  };

  function switchInput(fixture: ComponentFixture<HarnessWorkflowCanvas>): HTMLInputElement {
    const input = byTestId(fixture, 'workflow-trigger-switch')?.querySelector(
      'input[type="checkbox"]'
    ) as HTMLInputElement | null;
    expect(input, 'trigger switch input').not.toBeNull();
    return input!;
  }

  function moveSwitch(fixture: ComponentFixture<HarnessWorkflowCanvas>, checked: boolean): void {
    const input = switchInput(fixture);
    input.checked = checked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  it('turns the trigger on and says which version starts', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: false }))
    );
    api.setWorkflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: true }))
    );
    const fixture = mount();
    await selectFirst(fixture);

    expect(switchInput(fixture).checked).toBe(false);
    expect(switchInput(fixture).disabled).toBe(false);
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.off'
    );
    expect(normalizeText(byTestId(fixture, 'workflow-node-trigger')?.textContent)).toContain(
      'harness.workflow.trigger.says.manual'
    );

    byTestId(fixture, 'workflow-node-trigger')!.click();
    fixture.detectChanges();
    await settleFixture(fixture);
    expect(normalizeText(byTestId(fixture, 'inspector-trigger-publish-first')?.textContent)).toContain(
      'harness.workflow.trigger.publishFirst'
    );

    moveSwitch(fixture, true);
    await settleFixture(fixture);

    expect(api.setWorkflowTrigger).toHaveBeenCalledTimes(1);
    expect(api.setWorkflowTrigger).toHaveBeenCalledWith('wf-1', { on: true, atOnce: 3, perHour: 20 });
    expect(switchInput(fixture).checked).toBe(true);
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.on'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-trigger-publish-first')?.textContent)).toContain(
      'harness.workflow.trigger.publishFirst'
    );
  });

  it('a wide agent asks for the credential and the switch goes on after it', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: false }))
    );
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.setWorkflowTrigger
      .mockReturnValueOnce(
        throwError(() => ({
          status: 401,
          error: '[ApprovalRequiredError][401] approval required',
        }))
      )
      .mockReturnValue(
        of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: true }))
      );
    const fixture = mount();
    await selectFirst(fixture);

    moveSwitch(fixture, true);
    await settleLive(fixture);

    expect(api.setWorkflowTrigger).toHaveBeenCalledTimes(1);
    expect(byTestId(fixture, 'workflow-approval')).not.toBeNull();
    const input = byTestId(fixture, 'workflow-approval-token')!.querySelector('input') as HTMLInputElement;
    input.value = 'the-token';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await settleLive(fixture);
    byTestId(fixture, 'workflow-approval-submit')!.querySelector('button')!.click();
    await settleLive(fixture);

    expect(api.setWorkflowTrigger).toHaveBeenCalledTimes(2);
    expect(api.setWorkflowTrigger).toHaveBeenLastCalledWith(
      'wf-1',
      { on: true, atOnce: 3, perHour: 20 },
      { token: 'the-token' }
    );
    expect(byTestId(fixture, 'workflow-approval')).toBeNull();
    expect(switchInput(fixture).checked).toBe(true);
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.on'
    );
  });

  it('reads the triggers again when it is told', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: false }))
    );
    const fixture = mount();
    await selectFirst(fixture);
    const reads = api.workflowTrigger.mock.calls.length;
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.off'
    );

    const workflowsUpdate = updates.observed.find((entry) => entry.name === WORKFLOWS_UPDATES);
    expect(workflowsUpdate?.id).toBe('all');
    api.workflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: true }))
    );
    workflowsUpdate!.changed();
    await settleFixture(fixture);

    expect(api.workflowTrigger).toHaveBeenCalledTimes(reads + 1);
    expect(api.workflowTrigger).toHaveBeenLastCalledWith('wf-1');
    expect(switchInput(fixture).checked).toBe(true);
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.on'
    );
  });

  it('reads the averages again when an update brings a finished run', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.workflowRunsPage.mockReturnValue(of({ runs: [], total: 0 }));
    const fixture = mount();
    await selectFirst(fixture);
    const reads = api.workflowAverages.mock.calls.length;
    expect(reads).toBeGreaterThanOrEqual(1);

    const workflowsUpdate = updates.observed.find((entry) => entry.name === WORKFLOWS_UPDATES);
    expect(workflowsUpdate?.id).toBe('all');
    api.workflowRunsPage.mockReturnValueOnce(
      of({
        runs: [workflowRunView({ id: 'run-running', workflowId: 'wf-1', status: 'running', startedAt: Date.now() })],
        total: 1,
      })
    );
    workflowsUpdate!.changed();
    await settleFixture(fixture);
    expect(api.workflowAverages).toHaveBeenCalledTimes(reads);

    api.workflowRunsPage.mockReturnValueOnce(
      of({
        runs: [workflowRunView({ id: 'run-ended', workflowId: 'wf-1', status: 'succeeded', startedAt: Date.now() })],
        total: 1,
      })
    );
    workflowsUpdate!.changed();
    await settleFixture(fixture);
    expect(api.workflowAverages).toHaveBeenCalledTimes(reads + 1);
    expect(api.workflowAverages).toHaveBeenLastCalledWith('wf-1');
  });

  it('shows what the trigger received, by page, and opens its run', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowTrigger.mockReturnValue(
      of(workflowTriggerView({ workflowId: 'wf-1', name: 'Release gate', trigger: SCHEDULE_TRIGGER, on: true }))
    );
    api.workflowTriggerEvents
      .mockReturnValueOnce(
        of({
          rows: [workflowTriggerEventRow({ id: 'trg-1', text: 'A card was created', outcome: 'started', runId: 'run-1' })],
          total: 1,
        })
      )
      .mockReturnValue(
        of({
          rows: [
            workflowTriggerEventRow({
              id: 'trg-2',
              text: 'A later card was skipped',
              outcome: 'skipped',
              runId: 'run-2',
            }),
          ],
          total: 2,
        })
      );
    api.workflowRun.mockReturnValue(
      of(workflowRunView({ id: 'run-2', workflowId: 'wf-1', status: 'succeeded' }))
    );
    const fixture = mount();
    await selectFirst(fixture);
    byTestId(fixture, 'workflow-node-trigger')!.click();
    fixture.detectChanges();
    await settleFixture(fixture);

    byTestId(fixture, 'inspector-events-open')!.querySelector('button')!.click();
    fixture.detectChanges();
    await settleFixture(fixture);

    expect(api.workflowTriggerEvents).toHaveBeenLastCalledWith('wf-1', 1, 60);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'inspector-event-trg-1')).not.toBeNull();
    });
    expect(normalizeText(byTestId(fixture, 'inspector-event-trg-1')?.textContent)).toContain(
      'A card was created'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-event-trg-1')?.textContent)).toContain(
      'harness.workflow.trigger.events.started'
    );
    expectSlotRendered(fixture, harnessBlockInspectorTheme.event);
    expect(byTestId(fixture, 'inspector-event-trg-2')).toBeNull();

    const rows = fixture.debugElement.query(By.directive(DcfHarnessSettingsRowsComponent))
      .componentInstance as DcfHarnessSettingsRowsComponent;
    rows.moreEvent.emit();
    fixture.detectChanges();
    await settleFixture(fixture);

    expect(api.workflowTriggerEvents).toHaveBeenLastCalledWith('wf-1', 2, 60);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'inspector-event-trg-2')).not.toBeNull();
    });
    expect(byTestId(fixture, 'inspector-event-trg-1')).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'inspector-event-trg-2')?.textContent)).toContain(
      'A later card was skipped'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-event-trg-2')?.textContent)).toContain(
      'harness.workflow.trigger.events.skipped'
    );

    byTestId(fixture, 'inspector-event-run-trg-2')!.querySelector('button')!.click();
    await settleLive(fixture);

    expect(api.workflowRun).toHaveBeenCalledWith('run-2');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(byTestId(fixture, 'inspector-events-modal')).toBeNull();
    });
  });

  it('says that the project is paused', async () => {
    const flow = workflowBody();
    api.workflows.mockReturnValue(of([flow]));
    api.workflowTrigger.mockReturnValue(
      of(
        workflowTriggerView({
          workflowId: 'wf-1',
          name: 'Release gate',
          trigger: SCHEDULE_TRIGGER,
          on: true,
          paused: 'The project is paused',
          note: 'The project is paused',
          waiting: 2,
        })
      )
    );
    const fixture = mount();
    await selectFirst(fixture);

    expect(switchInput(fixture).checked).toBe(true);
    expect(normalizeText(byTestId(fixture, 'workflow-trigger-badge')?.textContent)).toBe(
      'harness.workflow.trigger.paused'
    );

    byTestId(fixture, 'workflow-node-trigger')!.click();
    fixture.detectChanges();
    await settleFixture(fixture);

    const stop = byTestId(fixture, 'inspector-trigger-stop') as HTMLElement | null;
    expect(stop).not.toBeNull();
    expect(normalizeText(stop!.textContent)).toContain('The project is paused');
  });

  it('says what is left, who approved and what is missing', async () => {
    const now = 1_800_000_000_000;
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      const timed = workflowView({
        id: 'wf-1',
        name: 'Timed gate',
        publishedRevision: 1,
        document: {
          nodes: [
            workflowBlock('trigger', 'trigger'),
            workflowBlock('human', 'human', {
              label: 'Release',
              options: ['approve', 'reject'],
              config: { deadlineHours: 4, approvals: 2 },
            }),
            workflowBlock('notify', 'notify', { message: '{{last}}' }),
          ],
          edges: [
            { from: 'trigger', to: 'human' },
            { from: 'human', to: 'notify' },
          ],
          entry: 'trigger',
        },
      });
      api.workflows.mockReturnValue(of([timed]));
      const fixture = mount();
      fixture.componentInstance.select(timed);
      await settleFixture(fixture);

      const node = byTestId(fixture, 'workflow-node-human')!;
      const deadline = node.querySelector('[data-slot="node-deadline"]');
      const approvals = node.querySelector('[data-slot="node-approvals"]');
      expect(normalizeText(deadline?.textContent)).toBe(
        'harness.workflow.stage.deadline n=4'
      );
      expect(normalizeText(approvals?.textContent)).toBe(
        'harness.workflow.stage.approvals n=2'
      );

      const plain = workflowView({
        id: 'wf-2',
        name: 'Plain gate',
        publishedRevision: 1,
        document: {
          nodes: [
            workflowBlock('trigger', 'trigger'),
            workflowBlock('human', 'human', { label: 'Plain', options: ['approve', 'reject'] }),
          ],
          edges: [{ from: 'trigger', to: 'human' }],
          entry: 'trigger',
        },
      });
      fixture.componentInstance.select(plain);
      await settleFixture(fixture);
      const plainNode = byTestId(fixture, 'workflow-node-human')!;
      expect(plainNode.querySelector('[data-slot="node-deadline"]')).toBeNull();
      expect(plainNode.querySelector('[data-slot="node-approvals"]')).toBeNull();

      fixture.componentInstance.select(timed);
      await settleFixture(fixture);
      const view = workflowRunView({
        id: 'run-1',
        workflowId: 'wf-1',
        status: 'awaiting_human',
        pendingNodeIds: ['human'],
        pendingNodeId: 'human',
        pendingOptions: ['approve', 'reject'],
        gates: [
          {
            nodeId: 'human',
            since: now - 60_000,
            due: now + 2 * 3_600_000,
            approvals: [{ name: 'Phone', at: now - 30_000 }],
            needed: 2,
            mine: false,
          },
        ],
      });
      fixture.componentInstance.run.set(view);
      fixture.componentInstance.live.set(liveRunFromView(view));
      fixture.detectChanges();
      await settleFixture(fixture);

      expect(
        normalizeText(byTestId(fixture, 'workflow-gate-due-human')?.textContent)
      ).toContain('harness.workflow.run.gateDue time=2h 0m');
      expect(
        normalizeText(byTestId(fixture, 'workflow-gate-approvals-human')?.textContent)
      ).toBe('harness.workflow.run.gateApprovals done=1 names=Phone needed=2');
      expect(byTestId(fixture, 'workflow-gate-mine-human')).toBeNull();
      expect(
        (harnessRoot(fixture).querySelector(
          '[data-testid="workflow-run-resume-human-approve"] button'
        ) as HTMLButtonElement).disabled
      ).toBe(false);

      const late = workflowRunView({
        ...view,
        gates: [
          {
            nodeId: 'human',
            since: now - 4 * 3_600_000,
            due: now - 3_600_000,
            late: true,
            approvals: [
              { name: 'Phone', at: now - 3_500_000 },
              { name: 'Laptop', at: now - 3_400_000 },
            ],
            needed: 3,
            mine: true,
          },
        ],
      });
      fixture.componentInstance.run.set(late);
      fixture.componentInstance.live.set(liveRunFromView(late));
      fixture.detectChanges();
      await settleFixture(fixture);

      expect(
        normalizeText(byTestId(fixture, 'workflow-gate-late-human')?.textContent)
      ).toContain('harness.workflow.run.gateLate time=1h 0m');
      expect(byTestId(fixture, 'workflow-gate-due-human')).toBeNull();
      expect(
        normalizeText(byTestId(fixture, 'workflow-gate-approvals-human')?.textContent)
      ).toBe(
        'harness.workflow.run.gateApprovals done=2 names=Phone, Laptop needed=3'
      );
      expect(
        normalizeText(byTestId(fixture, 'workflow-gate-mine-human')?.textContent)
      ).toBe('harness.workflow.run.gateMine');
      expect(
        (harnessRoot(fixture).querySelector(
          '[data-testid="workflow-run-resume-human-approve"] button'
        ) as HTMLButtonElement).disabled
      ).toBe(true);
      expect(
        (harnessRoot(fixture).querySelector(
          '[data-testid="workflow-run-resume-human-reject"] button'
        ) as HTMLButtonElement).disabled
      ).toBe(false);
    } finally {
      nowSpy.mockRestore();
    }
  });


  it('zooms in steps, by button and keyboard, and fits', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);
    const scroll = stubBox(fixture);
    const component = fixture.componentInstance;
    component.select(workflowBody());
    await settleFixture(fixture);

    expect(component.zoom()).toBe(0.35);
    expect(scroll.scrollLeft).toBe(0);
    expect(component.canZoomOut()).toBe(true);

    clickButton(fixture, 'workflow-zoom-reset');
    await settleFixture(fixture);
    expect(component.zoom()).toBe(1);

    clickButton(fixture, 'workflow-zoom-in');
    await settleFixture(fixture);
    expect(component.zoom()).toBe(1.25);

    scroll.scrollLeft = 100;
    scroll.scrollTop = 50;
    scroll.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    clickButton(fixture, 'workflow-zoom-in');
    await settleFixture(fixture);
    expect(component.zoom()).toBe(1.5);
    expect(scroll.scrollLeft).toBeCloseTo(150);
    expect(scroll.scrollTop).toBeCloseTo(80);

    clickButton(fixture, 'workflow-fit');
    await settleFixture(fixture);
    expect(component.zoom()).toBe(0.35);
    expect(scroll.scrollLeft).toBe(0);
    expect(scroll.scrollTop).toBe(0);

    clickButton(fixture, 'workflow-zoom-reset');
    await settleFixture(fixture);
    clickButton(fixture, 'workflow-zoom-out');
    await settleFixture(fixture);
    expect(component.zoom()).toBe(0.9);

    clickButton(fixture, 'workflow-zoom-reset');
    await settleFixture(fixture);
    for (let step = 0; step < 2; step += 1) {
      clickButton(fixture, 'workflow-zoom-in');
      await settleFixture(fixture);
    }
    expect(component.zoom()).toBe(1.5);

    const key = async (name: string, extra: KeyboardEventInit = {}): Promise<void> => {
      scroll.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, ...extra }));
      fixture.detectChanges();
      await settleFixture(fixture);
    };
    await key('+');
    expect(component.zoom()).toBe(2);
    expect(clickButton(fixture, 'workflow-zoom-in').disabled).toBe(true);
    await key('-');
    expect(component.zoom()).toBe(1.5);
    await key('0');
    expect(component.zoom()).toBe(0.35);
    expect(scroll.scrollLeft).toBe(0);
    expect(scroll.scrollTop).toBe(0);
    await key('+', { ctrlKey: true });
    expect(component.zoom()).toBe(0.35);
    await key('ArrowRight');
    expect(scroll.scrollLeft).toBeGreaterThan(0);
    const stage = scroll.firstElementChild as HTMLElement;
    expect(Number(stage.style.zoom)).toBeCloseTo(0.35);
  });

  it('the small map shows the place and leads to another', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);
    const scroll = stubBox(fixture);
    const component = fixture.componentInstance;
    component.select(workflowBody());
    await settleFixture(fixture);

    const mini = byTestId(fixture, 'workflow-mini');
    expect(mini).not.toBeNull();
    expect(mini!.classList.contains('absolute')).toBe(true);
    expect(mini!.getAttribute('aria-hidden')).toBe('true');
    expectSlotRendered(fixture, harnessWorkflowCanvasTheme.mini);
    const svg = mini!.querySelector('[data-testid="run-graph-mini-svg"]') as SVGSVGElement;
    expect(svg).not.toBeNull();
    expect(svg.querySelectorAll('[data-slot="node"]')).toHaveLength(4);
    const frameBefore = Number(
      (svg.querySelector('[data-slot="frame"]') as SVGRectElement).getAttribute('x')
    );
    expect(Number.isFinite(frameBefore)).toBe(true);

    scroll.scrollLeft = 150;
    scroll.scrollTop = 60;
    scroll.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();
    const frameAfter = Number(
      (svg.querySelector('[data-slot="frame"]') as SVGRectElement).getAttribute('x')
    );
    expect(frameAfter).toBeGreaterThan(frameBefore);

    component.resetZoom();
    fixture.detectChanges();
    await settleFixture(fixture);
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 144, bottom: 96, width: 144, height: 96, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    svg.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 110, clientY: 50 }));
    fixture.detectChanges();
    expect(scroll.scrollLeft).toBeGreaterThan(0);
    expect(scroll.scrollTop).toBeGreaterThan(0);

    component.zoomIn();
    fixture.detectChanges();
    await settleFixture(fixture);
    expect(byTestId(fixture, 'workflow-mini')).not.toBeNull();
  });

  it('a small workflow has no map', async () => {
    const small = workflowView({
      id: 'wf-small',
      name: 'One step',
      document: {
        nodes: [workflowBlock('trigger', 'trigger')],
        edges: [],
        entry: 'trigger',
      },
    });
    api.workflows.mockReturnValue(of([small]));
    const fixture = mount();
    await settleFixture(fixture);
    stubBox(fixture, 100, 100);
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-mini')).toBeNull();

    const scroll = stubBox(fixture, 300, 200);
    fixture.componentInstance.select(workflowBody());
    await settleFixture(fixture);
    expect(byTestId(fixture, 'workflow-mini')).not.toBeNull();

    Object.defineProperty(scroll, 'clientWidth', { configurable: true, value: 1000 });
    Object.defineProperty(scroll, 'clientHeight', { configurable: true, value: 1000 });
    scroll.getBoundingClientRect = () =>
      ({ left: 0, top: 0, right: 1000, bottom: 1000, width: 1000, height: 1000, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    window.dispatchEvent(new Event('resize'));
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-mini')).toBeNull();
  });

  it('each block says what it usually costs', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.workflowAverages.mockReturnValue(
      of({
        llm: {
          runs: 3,
          tokens: 2100,
          cost: { amount: 0.004, currency: 'USD' },
          price: { inputPerMillion: 0.8, currency: 'USD' },
        },
      })
    );
    const fixture = mount();
    await settleFixture(fixture);

    expect(api.workflowAverages).toHaveBeenCalledWith('wf-1');
    const io = harnessRoot(fixture).querySelector(
      '[data-testid="workflow-node-llm"] [data-slot="node-io"]'
    ) as HTMLElement;
    expect(normalizeText(io.textContent)).toContain('harness.workflow.stage.usualTokens n=2.1k');
    expect(normalizeText(io.textContent)).toContain('harness.workflow.stage.usualCost amount=$0.004');

    api.workflowAverages.mockReturnValue(throwError(() => ({ status: 500 })));
    fixture.componentInstance.select(workflowBody());
    await settleFixture(fixture);
    fixture.detectChanges();
    const hiddenIo = harnessRoot(fixture).querySelector(
      '[data-testid="workflow-node-llm"] [data-slot="node-io"]'
    ) as HTMLElement;
    expect(hiddenIo).not.toBeNull();
    expect(normalizeText(hiddenIo.textContent)).not.toContain('harness.workflow.stage.usualCost');
    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-meta"]')).not.toBeNull();
  });

  it('lists the agents and the last run', async () => {
    const flow = workflowView({
      ...workflowBody(),
      updatedAt: Date.now() - 120_000,
    });
    api.workflows.mockReturnValue(of([flow]));
    api.agents.mockReturnValue(
      of(
        Array.from({ length: 6 }, (_, index) =>
          agentProfileView({
            id: `a${index}`,
            name: index === 0 ? 'Release Reviewer' : `Agent Builder ${index}`,
            description: `Does thing ${index}`,
            role: 'role',
          })
        )
      )
    );
    api.workflowRunsPage.mockReturnValue(
      of({
        runs: [workflowRunView({ id: 'run-1', workflowId: 'wf-1', status: 'succeeded' })],
        total: 1,
      })
    );
    const fixture = mount();
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    const agentsSection = root.querySelector('[data-testid="workflow-agents"]') as HTMLElement;
    expect(agentsSection).not.toBeNull();
    expect(normalizeText(agentsSection.textContent)).toContain('harness.workflow.list.agents');
    const rows = Array.from(root.querySelectorAll('[data-testid^="workflow-agent-a"]'));
    expect(rows).toHaveLength(5);
    for (const slot of [
      harnessWorkflowCanvasTheme.agentRow,
      harnessWorkflowCanvasTheme.agentName,
      harnessWorkflowCanvasTheme.agentMeta,
    ]) {
      expectSlotRendered(fixture, slot);
    }
    const first = root.querySelector('[data-testid="workflow-agent-a0"]') as HTMLElement;
    expect(normalizeText(first.textContent)).toContain('RR');
    expect(normalizeText(first.textContent)).toContain('Release Reviewer');
    expect(normalizeText(first.textContent)).toContain('Does thing 0');
    const more = byTestId(fixture, 'workflow-agents-more') as HTMLElement;
    expect(normalizeText(more.textContent)).toContain('harness.workflow.list.moreAgents');

    const router = TestBed.inject(Router);
    (router.navigate as unknown as ReturnType<typeof vi.fn>).mockClear();
    (first.querySelector('button') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledWith(['/settings/agents']);
    (more.querySelector('button') as HTMLButtonElement).click();
    expect(router.navigate).toHaveBeenCalledTimes(2);

    const filter = root.querySelector('[data-testid="workflow-list-filter"] input') as HTMLInputElement;
    filter.value = 'nothing keeps';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-agents')).toBeNull();
    filter.value = '';
    filter.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-agents')).not.toBeNull();

    const badge = byTestId(fixture, 'workflow-last-run') as HTMLElement;
    expect(normalizeText(badge.textContent)).toContain('harness.workflow.lastRun.succeeded');
    fixture.componentInstance.runs.set([
      workflowRunView({ id: 'run-2', workflowId: 'wf-1', status: 'failed' }),
    ]);
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'workflow-last-run')!.textContent)).toContain(
      'harness.workflow.lastRun.failed'
    );
    fixture.componentInstance.runs.set([
      workflowRunView({ id: 'run-3', workflowId: 'wf-1', status: 'running' }),
    ]);
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'workflow-last-run')!.textContent)).toContain(
      'harness.workflow.lastRun.other state=running'
    );
    expect(normalizeText(byTestId(fixture, 'workflow-saved-ago')!.textContent)).toContain(
      'harness.workflow.savedAgo'
    );
    expect(normalizeText(byTestId(fixture, 'workflow-saved-ago')!.textContent)).toMatch(/time=\d+m/);

    fixture.componentInstance.agents.set([]);
    fixture.detectChanges();
    expect(byTestId(fixture, 'workflow-agents')).toBeNull();
  });

  it('says whether it calls a model', async () => {
    api.workflows.mockReturnValue(of([workflowBody()]));
    const fixture = mount();
    await settleFixture(fixture);

    const note = byTestId(fixture, 'workflow-note') as HTMLElement;
    expect(normalizeText(note.textContent)).toBe('harness.workflow.note.models');
    const side = byTestId(fixture, 'workflow-side') as HTMLElement;
    expect(side.lastElementChild).toBe(note);

    fixture.componentInstance.doc.set({
      nodes: [workflowBlock('trigger', 'trigger'), workflowBlock('command', 'command')],
      edges: [{ from: 'trigger', to: 'command' }],
      entry: 'trigger',
    });
    fixture.detectChanges();
    expect(normalizeText(byTestId(fixture, 'workflow-note')!.textContent)).toBe(
      'harness.workflow.note.commands'
    );
  });
});
