/**
 * @module harness-ui/workflow/harness-block-inspector/harness-block-inspector.component.spec
 * @summary Unit and contract coverage for {@link HarnessBlockInspector}: the empty state, the
 * label patch, the llm/agent fields, the routing summary, the execution group and config
 * merge, the comma parsing, the kind-specific fields, the `remove` output, the 25 data-testids,
 * every `theme.ts` slot, the `IDecafComponent` surface and the dark palette reaction.
 */
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfCronBuilderComponent } from '@decaf-ts/for-angular/cron';
import { HarnessBlockInspector } from './harness-block-inspector.component';
import {
  HARNESS_PROVIDERS_API,
  type BoardColumnView,
  type WorkflowBlock,
  type WorkflowTrigger,
} from '@decaf-ts/harness-core/ui/common';
import type { LlmProviderDescriptor } from '@decaf-ts/harness/shared';
import { agentProfileView, workflowTriggerView } from '@harness/testing/harness-fixtures';
import { expectNoAxeViolations, harnessRoot, harnessTestProviders, mountHarness, normalizeText, settleFixture } from '@harness/testing/harness-ui-testing';
import { harnessBlockInspectorTheme } from './theme';

function expectSlotRendered<T>(fixture: ComponentFixture<T>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const root = fixture.nativeElement as HTMLElement;
  const rendered = Array.from(root.querySelectorAll<HTMLElement>('*')).find((candidate) =>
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

describe('HarnessBlockInspector', () => {
  let providersImpl: {
    aiProviders: () => Promise<LlmProviderDescriptor[]>;
    providerDefault: () => Promise<{ provider: string; model: string } | null>;
  };

  beforeEach(() => {
    providersImpl = {
      aiProviders: async () => [
        { id: 'deepseek', models: ['deepseek-chat', 'deepseek-mini'] },
        { id: 'openai', models: ['gpt-5'] },
      ],
      providerDefault: async () => ({ provider: 'openai', model: 'gpt-5' }),
    };
    TestBed.configureTestingModule({
      imports: [HarnessBlockInspector],
      providers: [
        ...harnessTestProviders(undefined as never),
        mediaProvider(),
        {
          provide: HARNESS_PROVIDERS_API,
          useValue: {
            aiProviders: () => providersImpl.aiProviders(),
            providerDefault: () => providersImpl.providerDefault(),
            setProviderDefault: async (provider: string, model?: string) => ({ provider, model }),
          },
        },
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(
    block: WorkflowBlock | undefined,
    agents = [] as ReturnType<typeof agentProfileView>[],
    extra: Record<string, unknown> = {}
  ): ComponentFixture<HarnessBlockInspector> {
    const fixture = mountHarness(HarnessBlockInspector, { block, agents, ...extra });
    fixture.detectChanges();
    return fixture;
  }

  function byTestId(fixture: ComponentFixture<HarnessBlockInspector>, testId: string): HTMLElement | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`) as HTMLElement | null;
  }

  async function chooseOption(
    fixture: ComponentFixture<HarnessBlockInspector>,
    testId: string,
    optionText: string
  ): Promise<void> {
    const host = byTestId(fixture, testId) as HTMLElement;
    const combobox = host.querySelector('[role="combobox"]') as HTMLElement;
    combobox.click();
    fixture.detectChanges();
    const option = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (candidate) => normalizeText(candidate.textContent) === optionText
    );
    expect(option, `option ${optionText} of ${testId}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
    await settleFixture(fixture);
  }

  function typeIn(fixture: ComponentFixture<HarnessBlockInspector>, testId: string, value: string): HTMLInputElement {
    const input = byTestId(fixture, testId)?.querySelector('input') as HTMLInputElement;
    expect(input, `input of ${testId}`).toBeTruthy();
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    return input;
  }

  it('shows the empty state when no block is selected', async () => {
    const fixture = mount(undefined);
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    const empty = root.querySelector('[data-testid="inspector-empty"]') as HTMLElement;
    expect(normalizeText(empty.textContent)).toBe('harness.workflow.inspector.empty');
    expect(empty.getAttribute('role')).toBe('status');
    expect(root.querySelector('[data-testid="inspector-remove"]')).toBeNull();

    await expectNoAxeViolations(root);
  });

  it('renders the label field for every block and emits a patch', async () => {
    const fixture = mount({ id: 'cmd-1', kind: 'command', label: 'Run' });
    await settleFixture(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const root = harnessRoot(fixture);
    expect(normalizeText(root.querySelector('[data-testid="inspector-kind"]')?.textContent)).toBe('command');
    expect(normalizeText(root.querySelector('[data-testid="inspector-id"]')?.textContent)).toBe('cmd-1');

    const label = root.querySelector('[data-testid="inspector-label-input"] input') as HTMLInputElement;
    label.value = 'Deploy';
    label.dispatchEvent(new Event('input'));

    expect(patches).toEqual([{ id: 'cmd-1', patch: { label: 'Deploy' } }]);
  });

  it('renders prompt and model fields for llm blocks', async () => {
    const fixture = mount({
      id: 'llm-1',
      kind: 'llm',
      label: 'Summarise',
      prompt: 'Say hi',
      model: 'deepseek-chat',
    });
    await fixture.whenStable();
    await Promise.resolve();
    fixture.detectChanges();
    const root = harnessRoot(fixture);

    const prompt = root.querySelector('[data-testid="inspector-prompt-input"] textarea') as HTMLTextAreaElement;
    expect(prompt).toBeTruthy();
    expect(prompt.value).toBe('Say hi');
    expect(
      root.querySelectorAll('[data-testid="inspector-label-input"], [data-testid="inspector-model-input"]')
    ).toHaveLength(2);
  });

  it('renders the execution & governance group and patches config', async () => {
    const fixture = mount({
      id: 'llm-exec',
      kind: 'llm',
      label: 'Plan',
      config: {
        maxOutputTokens: 512,
        exit: 'json',
        cap: 5,
        tools: ['search', 'calc'],
        runner: 'cli',
        persona: 'reviewer',
      },
    });
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    // The execution plane has its own testids, so the prompt/model input set stays
    // untouched (label + model only) even though the group adds six more fields.
    expect(
      root.querySelectorAll('[data-testid="inspector-label-input"], [data-testid="inspector-model-input"]')
    ).toHaveLength(2);
    const exec = root.querySelector('[data-testid="inspector-exec"]') as HTMLElement;
    const legendId = exec.getAttribute('aria-labelledby');
    const legend = legendId ? root.querySelector(`[id="${legendId}"]`) : null;
    expect(legend).toBeTruthy();
    expect(exec.getAttribute('role')).toBe('group');

    const execInputs = Array.from(
      root.querySelectorAll('[data-testid^="inspector-exec-"] input')
    ) as HTMLInputElement[];
    expect(execInputs).toHaveLength(5);
    expect(execInputs.map((input) => input.value)).toEqual([
      '512',
      '5',
      'json',
      '0',
      '30',
    ]);

    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    // Editing a scalar exec field emits a config patch that keeps siblings.
    execInputs[0].value = '1024';
    execInputs[0].dispatchEvent(new Event('input'));
    expect(patches.at(-1)).toEqual({
      id: 'llm-exec',
      patch: {
        config: {
          maxOutputTokens: 1024,
          exit: 'json',
          cap: 5,
          tools: ['search', 'calc'],
          runner: 'cli',
          persona: 'reviewer',
        },
      },
    });

    // Clearing a field drops its config key instead of storing an empty string.
    // Patches are computed against the currently bound block, so siblings keep
    // their original values until the parent applies the emitted patches.
    execInputs[1].value = '';
    execInputs[1].dispatchEvent(new Event('input'));
    const cleared = patches.at(-1)!.patch.config as Record<string, unknown>;
    expect('cap' in cleared).toBe(false);
    expect(cleared['maxOutputTokens']).toBe(512);
  });

  it('writes the limits of a block and says where a failure goes', async () => {
    const fixture = mount(
      {
        id: 'llm-limits',
        kind: 'llm',
        label: 'Limits',
        config: { maxOutputTokens: '2,000', cap: '$0.05', exit: 'last != ""' },
      },
      [],
      { failureTarget: 'Review' }
    );
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    expect(
      normalizeText(root.querySelector('[data-testid="inspector-exec-on-cap"]')?.textContent)
    ).toContain('harness.workflow.inspector.exec.onCap');
    expect(
      normalizeText(root.querySelector('[data-testid="inspector-exec-exit-help"]')?.textContent)
    ).toContain('harness.workflow.inspector.exec.exitHelp');
    expect(
      normalizeText(root.querySelector('[data-testid="inspector-exec-on-failure"]')?.textContent)
    ).toContain('harness.workflow.inspector.exec.onFailure');
    expect(
      normalizeText(root.querySelector('[data-testid="inspector-exec-on-failure"]')?.textContent)
    ).toContain('name=Review');

    const maxOut = root.querySelector('[data-testid="inspector-exec-max-out"] input') as HTMLInputElement;
    const cap = root.querySelector('[data-testid="inspector-exec-cap"] input') as HTMLInputElement;
    const retries = root.querySelector('[data-testid="inspector-exec-retries"] input') as HTMLInputElement;
    const retrySeconds = root.querySelector('[data-testid="inspector-exec-retry-seconds"] input') as HTMLInputElement;
    const timeout = root.querySelector('[data-testid="inspector-timeout-minutes"] input') as HTMLInputElement;
    expect(maxOut.type).toBe('number');
    expect(maxOut.value).toBe('2000');
    expect(cap.type).toBe('number');
    expect(cap.value).toBe('0.05');
    expect(retries.value).toBe('0');
    expect(retrySeconds.value).toBe('30');
    expect(timeout.value).toBe('');

    retries.value = '2';
    retries.dispatchEvent(new Event('input'));
    expect((patches.at(-1)!.patch.config as Record<string, unknown>)['retries']).toBe(2);
    retrySeconds.value = '45';
    retrySeconds.dispatchEvent(new Event('input'));
    expect((patches.at(-1)!.patch.config as Record<string, unknown>)['retrySeconds']).toBe(45);
    timeout.value = '5';
    timeout.dispatchEvent(new Event('input'));
    expect((patches.at(-1)!.patch.config as Record<string, unknown>)['timeoutMinutes']).toBe(5);

    const noRoute = mount({ id: 'llm-end', kind: 'llm' });
    await settleFixture(noRoute);
    expect(
      normalizeText(
        harnessRoot(noRoute).querySelector('[data-testid="inspector-exec-on-failure"]')?.textContent
      )
    ).toContain('harness.workflow.inspector.exec.onFailureEnds');
  });

  it('offers only fields that are read', async () => {
    const fixture = mount({
      id: 'llm-read',
      kind: 'llm',
      label: 'Plan',
      config: {
        maxOutputTokens: 512,
        cap: 5,
        exit: 'json',
        retries: 1,
        retrySeconds: 30,
        timeoutMinutes: 5,
        tools: ['search'],
        runner: 'cli',
        persona: 'reviewer',
      },
    });
    await settleFixture(fixture);
    const root = harnessRoot(fixture);

    for (const name of ['tools', 'runner', 'persona']) {
      expect(
        root.querySelector(`[data-testid="inspector-exec-${name}"]`),
        `inspector-exec-${name}`
      ).toBeNull();
    }
    expect(fixture.componentInstance.exec()).not.toHaveProperty('tools');
    expect(fixture.componentInstance.exec()).not.toHaveProperty('runner');
    expect(fixture.componentInstance.exec()).not.toHaveProperty('persona');
    expect('patchTools' in fixture.componentInstance).toBe(false);
    expect(
      Array.from(root.querySelectorAll('[data-testid^="inspector-exec-"] input')).map(
        (input) => (input as HTMLInputElement).value
      )
    ).toEqual(['512', '5', 'json', '1', '30']);

    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));
    typeIn(fixture, 'inspector-exec-retries', '2');
    expect(patches.at(-1)).toEqual({
      id: 'llm-read',
      patch: {
        config: {
          maxOutputTokens: 512,
          cap: 5,
          exit: 'json',
          retries: 2,
          retrySeconds: 30,
          timeoutMinutes: 5,
          tools: ['search'],
          runner: 'cli',
          persona: 'reviewer',
        },
      },
    });
  });

  it('offers agent options for agent blocks', async () => {
    const fixture = mount({ id: 'agent-1', kind: 'agent', agentId: 'a1', prompt: 'go' }, [
      agentProfileView({ id: 'a1', name: 'Reviewer' }),
      agentProfileView({ id: 'a2', name: 'Builder' }),
    ]);
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const host = root.querySelector('[data-testid="inspector-agent-select"]') as HTMLElement;
    const combobox = host.querySelector('[role="combobox"]') as HTMLElement;
    expect(normalizeText(combobox.textContent)).toBe('Reviewer');

    combobox.click();
    fixture.detectChanges();
    expect(
      Array.from(host.querySelectorAll<HTMLElement>('[role="option"]')).map((option) =>
        normalizeText(option.textContent)
      )
    ).toEqual(['harness.workflow.inspector.pickAgent', 'Reviewer', 'Builder']);
    combobox.click();
    fixture.detectChanges();
  });

  it('lets an agent make cards', async () => {
    const fixture = mount({ id: 'agent-1', kind: 'agent', agentId: 'a1', config: { maxSteps: 3 } }, [
      agentProfileView({ id: 'a1', name: 'Reviewer' }),
    ]);
    await settleFixture(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const help = byTestId(fixture, 'inspector-makes-cards-help');
    expect(normalizeText(help?.textContent)).toBe('harness.workflow.inspector.makesCardsHelp');
    const host = byTestId(fixture, 'inspector-makes-cards') as HTMLElement;
    expect(host).not.toBeNull();
    expect(normalizeText(host.textContent)).toContain('harness.workflow.inspector.makesCards');
    const input = host.querySelector('input[type="checkbox"]') as HTMLInputElement;
    expect(input.checked).toBe(false);

    input.checked = true;
    input.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(patches.at(-1)).toEqual({
      id: 'agent-1',
      patch: { config: { maxSteps: 3, makesCards: true } },
    });

    const checked = mount({
      id: 'agent-2',
      kind: 'agent',
      agentId: 'a1',
      config: { maxSteps: 3, makesCards: true },
    }, [agentProfileView({ id: 'a1', name: 'Reviewer' })]);
    await settleFixture(checked);
    const checkedPatches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    checked.componentInstance.change.subscribe((event) => checkedPatches.push(event));
    const checkedInput = harnessRoot(checked).querySelector(
      '[data-testid="inspector-makes-cards"] input[type="checkbox"]'
    ) as HTMLInputElement;
    expect(checkedInput.checked).toBe(true);
    checkedInput.checked = false;
    checkedInput.dispatchEvent(new Event('change'));
    checked.detectChanges();
    const cleared = checkedPatches.at(-1)!;
    expect(cleared.id).toBe('agent-2');
    expect(cleared.patch.config).toEqual({ maxSteps: 3 });
    expect('makesCards' in (cleared.patch.config as Record<string, unknown>)).toBe(false);

    const llm = mount({ id: 'llm-1', kind: 'llm', prompt: 'go' });
    await settleFixture(llm);
    expect(byTestId(llm, 'inspector-makes-cards')).toBeNull();
  });

  it('renders kind-specific fields and parses human options', async () => {
    const branch = mount({
      id: 'branch-1',
      kind: 'branch',
      condition: "input == 'yes'",
    });
    await settleFixture(branch);
    expect(
      (harnessRoot(branch).querySelector('[data-testid="inspector-condition-input"] input') as HTMLInputElement).value
    ).toBe("input == 'yes'");

    const notify = mount({ id: 'notify-1', kind: 'notify', message: 'done' });
    await settleFixture(notify);
    expect(
      (harnessRoot(notify).querySelector('[data-testid="inspector-message-input"] input') as HTMLInputElement).value
    ).toBe('done');

    const fixture = mount({
      id: 'human-1',
      kind: 'human',
      options: ['approve', 'reject'],
    });
    await settleFixture(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const input = harnessRoot(fixture).querySelector('[data-testid="inspector-options-input"] input') as HTMLInputElement;
    expect(input.value).toBe('approve, reject');
    input.value = 'approve, reject, escalate';
    input.dispatchEvent(new Event('input'));

    expect(patches).toEqual([
      {
        id: 'human-1',
        patch: { options: ['approve', 'reject', 'escalate'] },
      },
    ]);
  });

  it('writes the time and the approvals of a gate', async () => {
    const plain = mount({
      id: 'human-1',
      kind: 'human',
      options: ['approve', 'reject'],
    });
    await settleFixture(plain);
    const plainRoot = harnessRoot(plain);
    expect(normalizeText(plainRoot.querySelector('[data-testid="inspector-gate-help"]')?.textContent)).toBe(
      'harness.workflow.inspector.gate.help'
    );
    expect(plainRoot.querySelector('[data-testid="inspector-gate-on-deadline"]')).toBeNull();
    expect(plainRoot.querySelector('[data-testid="inspector-gate-approvals-help"]')).toBeNull();
    expect(
      (plainRoot.querySelector('[data-testid="inspector-gate-approvals"] input') as HTMLInputElement).value
    ).toBe('1');

    const fixture = mount({
      id: 'human-1',
      kind: 'human',
      options: ['approve', 'reject'],
      config: { deadlineHours: 4, onDeadline: 'remind', approvals: 2 },
    });
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    expect(
      (root.querySelector('[data-testid="inspector-gate-deadline"] input') as HTMLInputElement).value
    ).toBe('4');
    expect(
      (root.querySelector('[data-testid="inspector-gate-approvals"] input') as HTMLInputElement).value
    ).toBe('2');
    expect(normalizeText(root.querySelector('[data-testid="inspector-gate-approvals-help"]')?.textContent)).toBe(
      'harness.workflow.inspector.gate.approvalsHelp'
    );
    expect(root.querySelector('[data-testid="inspector-gate-on-deadline"]')).toBeTruthy();

    const deadline = root.querySelector('[data-testid="inspector-gate-deadline"] input') as HTMLInputElement;
    deadline.value = '0.5';
    deadline.dispatchEvent(new Event('input'));
    expect(patches[0]).toEqual({
      id: 'human-1',
      patch: { config: { deadlineHours: 0.5, onDeadline: 'remind', approvals: 2 } },
    });

    await chooseOption(fixture, 'inspector-gate-on-deadline', 'harness.workflow.inspector.gate.reject');
    expect(patches[1]).toEqual({
      id: 'human-1',
      patch: { config: { deadlineHours: 4, onDeadline: 'reject', approvals: 2 } },
    });

    const approvals = root.querySelector('[data-testid="inspector-gate-approvals"] input') as HTMLInputElement;
    approvals.value = '3';
    approvals.dispatchEvent(new Event('input'));
    expect(patches[2]).toEqual({
      id: 'human-1',
      patch: { config: { deadlineHours: 4, onDeadline: 'remind', approvals: 3 } },
    });

    const withoutDeadline = mount({
      id: 'human-1',
      kind: 'human',
      options: ['approve', 'reject'],
      config: { deadlineHours: 4, approvals: 2 },
    });
    await settleFixture(withoutDeadline);
    const withoutRoot = harnessRoot(withoutDeadline);
    const cleared: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    withoutDeadline.componentInstance.change.subscribe((event) => cleared.push(event));
    const clearedDeadline = withoutRoot.querySelector(
      '[data-testid="inspector-gate-deadline"] input'
    ) as HTMLInputElement;
    clearedDeadline.value = '';
    clearedDeadline.dispatchEvent(new Event('input'));
    expect(cleared[0]).toEqual({
      id: 'human-1',
      patch: { config: { approvals: 2 } },
    });

    const one = mount({
      id: 'human-1',
      kind: 'human',
      options: ['approve', 'reject'],
      config: { deadlineHours: 4, approvals: 1 },
    });
    await settleFixture(one);
    expect(harnessRoot(one).querySelector('[data-testid="inspector-gate-approvals-help"]')).toBeNull();
  });

  it('shows the command, its time, its folder and its last result', async () => {
    const fixture = mount(
      {
        id: 'cmd-1',
        kind: 'command',
        command: 'npm run test:unit && npm run test:e2e',
        config: { timeoutMinutes: 20 },
      },
      [],
      {
        projectName: 'Harness',
        result: {
          nodeId: 'cmd-1',
          kind: 'command',
          status: 'failed',
          output: 'some output',
          error: 'The command ended with 2',
        },
      }
    );
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const command = root.querySelector('[data-testid="inspector-command-input"] textarea') as HTMLTextAreaElement;
    expect(command).toBeTruthy();
    expect(command.getAttribute('rows')).toBe('4');
    expect(command.value).toBe('npm run test:unit && npm run test:e2e');
    command.value = 'npm test';
    command.dispatchEvent(new Event('input'));
    expect(patches[0]).toEqual({ id: 'cmd-1', patch: { command: 'npm test' } });

    expect(normalizeText(root.querySelector('[data-testid="inspector-command-help"]')?.textContent)).toContain(
      'harness.workflow.inspector.commandHelp'
    );
    expect(normalizeText(root.querySelector('[data-testid="inspector-command-facts"]')?.textContent)).toContain(
      'harness.workflow.inspector.commandFacts'
    );

    const timeout = root.querySelector('[data-testid="inspector-timeout-minutes"] input') as HTMLInputElement;
    expect(timeout.value).toBe('20');
    timeout.value = '30';
    timeout.dispatchEvent(new Event('input'));
    expect(patches[1]).toEqual({ id: 'cmd-1', patch: { config: { timeoutMinutes: 30 } } });
    timeout.value = '';
    timeout.dispatchEvent(new Event('input'));
    expect(patches[2]).toEqual({ id: 'cmd-1', patch: { config: {} } });

    expect(normalizeText(root.querySelector('[data-testid="inspector-command-folder"]')?.textContent)).toContain(
      'harness.workflow.inspector.folder'
    );
    const last = root.querySelector('[data-testid="inspector-last-result"]') as HTMLElement;
    expect(last).not.toBeNull();
    expect(normalizeText(root.querySelector('[data-testid="inspector-last-status"]')?.textContent)).toBe('failed');
    expect(normalizeText(root.querySelector('[data-testid="inspector-last-output"]')?.textContent)).toBe(
      'some output'
    );
    expect(normalizeText(root.querySelector('[data-testid="inspector-last-error"]')?.textContent)).toBe(
      'The command ended with 2'
    );

    const noFolder = mount({ id: 'cmd-2', kind: 'command', command: 'ls' });
    await settleFixture(noFolder);
    expect(
      normalizeText(harnessRoot(noFolder).querySelector('[data-testid="inspector-command-folder"]')?.textContent)
    ).toContain('harness.workflow.inspector.noFolder');
    expect(harnessRoot(noFolder).querySelector('[data-testid="inspector-last-result"]')).toBeNull();
  });

  it('emits remove with the selected block id', async () => {
    const fixture = mount({ id: 'cmd-9', kind: 'command' });
    await settleFixture(fixture);
    const removed: string[] = [];
    fixture.componentInstance.remove.subscribe((id) => removed.push(id));

    (harnessRoot(fixture).querySelector('[data-testid="inspector-remove"] button') as HTMLButtonElement).click();

    expect(removed).toEqual(['cmd-9']);
  });

  it('offers the five ways to start and says when', async () => {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const columns: BoardColumnView[] = [
      { id: 'c1', title: 'In progress', status: 'in_progress', statuses: ['in_progress'], origin: 'core', total: 0, tasks: [] },
    ];
    const sources = [{ id: 'jira', title: 'Jira' }];
    const cron: WorkflowTrigger = {
      kind: 'schedule',
      timing: { kind: 'cron', expression: '0 9 * * *', timeZone: zone },
    };
    type Case = {
      label: string;
      block: WorkflowBlock;
      fields: string[];
      says: string;
      write?: (fixture: ComponentFixture<HarnessBlockInspector>) => Promise<void>;
      written?: WorkflowTrigger;
    };
    const cases: Case[] = [
      {
        label: 'manual',
        block: { id: 'trigger-1', kind: 'trigger' },
        fields: [],
        says: 'harness.workflow.trigger.says.manual',
      },
      {
        label: 'schedule',
        block: { id: 'trigger-1', kind: 'trigger', trigger: cron },
        fields: ['inspector-trigger-zone'],
        says: 'harness.workflow.trigger.says.schedule',
        written: { kind: 'schedule', timing: { kind: 'cron', expression: '15 3 * * *', timeZone: zone } },
        write: async (fixture) => {
          expect(normalizeText(byTestId(fixture, 'inspector-trigger-zone')?.textContent)).toContain(
            `harness.workflow.trigger.zone zone=${zone}`
          );
          const builder = fixture.debugElement.query(By.directive(DcfCronBuilderComponent));
          expect(builder, 'cron builder').toBeTruthy();
          builder.componentInstance.changeEvent.emit('15 3 * * *');
          fixture.detectChanges();
        },
      },
      {
        label: 'task',
        block: {
          id: 'trigger-1',
          kind: 'trigger',
          trigger: { kind: 'task', event: 'moved', columnId: 'c1' },
        },
        fields: [
          'inspector-trigger-task-event',
          'inspector-trigger-task-column',
          'inspector-trigger-task-source',
          'inspector-trigger-task-label',
        ],
        says: 'harness.workflow.trigger.says.taskMoved column=In progress',
        written: { kind: 'task', event: 'approved' },
        write: async (fixture) => chooseOption(fixture, 'inspector-trigger-task-event', 'harness.workflow.trigger.task.approved'),
      },
      {
        label: 'ticket',
        block: {
          id: 'trigger-1',
          kind: 'trigger',
          trigger: { kind: 'ticket', source: 'jira', event: 'moved' },
        },
        fields: ['inspector-trigger-ticket-source', 'inspector-trigger-ticket-event', 'inspector-trigger-ticket-status'],
        says: 'harness.workflow.trigger.says.ticketMoved source=Jira',
        written: { kind: 'ticket', source: 'jira', event: 'moved', status: 'Done' },
        write: async (fixture) => {
          typeIn(fixture, 'inspector-trigger-ticket-status', 'Done');
        },
      },
      {
        label: 'github',
        block: { id: 'trigger-1', kind: 'trigger', trigger: { kind: 'github', event: 'push' } },
        fields: [
          'inspector-trigger-github-event',
          'inspector-trigger-github-action',
          'inspector-trigger-github-repository',
          'inspector-trigger-github-branch',
        ],
        says: 'harness.workflow.trigger.says.github event=push',
        written: { kind: 'github', event: 'push', action: 'opened' },
        write: async (fixture) => {
          typeIn(fixture, 'inspector-trigger-github-action', 'opened');
        },
      },
    ];

    for (const entry of cases) {
      const fixture = mount(entry.block, [], { columns, sources });
      await settleFixture(fixture);
      const kindHost = byTestId(fixture, 'inspector-trigger-kind') as HTMLElement;
      const combobox = kindHost.querySelector('[role="combobox"]') as HTMLElement;
      combobox.click();
      fixture.detectChanges();
      expect(
        Array.from(kindHost.querySelectorAll<HTMLElement>('[role="option"]')).map((option) =>
          normalizeText(option.textContent)
        )
      ).toEqual([
        'harness.workflow.trigger.kind.manual',
        'harness.workflow.trigger.kind.schedule',
        'harness.workflow.trigger.kind.task',
        'harness.workflow.trigger.kind.ticket',
        'harness.workflow.trigger.kind.github',
      ]);
      combobox.click();
      fixture.detectChanges();

      for (const testId of entry.fields) expect(byTestId(fixture, testId), `${entry.label} ${testId}`).not.toBeNull();
      expect(normalizeText(byTestId(fixture, 'inspector-trigger-says')?.textContent)).toContain(entry.says);

      if (entry.write) {
        const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
        fixture.componentInstance.change.subscribe((event) => patches.push(event));
        await entry.write(fixture);
        expect(patches.at(-1)).toEqual({ id: 'trigger-1', patch: { trigger: entry.written } });
      }
      fixture.destroy();
    }

    const defaults: Array<[string, WorkflowTrigger]> = [
      ['manual', { kind: 'manual' }],
      ['schedule', cron],
      ['task', { kind: 'task', event: 'created' }],
      ['ticket', { kind: 'ticket', source: '', event: 'new' }],
      ['github', { kind: 'github', event: '' }],
    ];
    for (const [kind, expected] of defaults) {
      const fixture = mount({ id: 'trigger-1', kind: 'trigger' }, [], { columns, sources });
      await settleFixture(fixture);
      const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
      fixture.componentInstance.change.subscribe((event) => patches.push(event));
      await chooseOption(fixture, 'inspector-trigger-kind', `harness.workflow.trigger.kind.${kind}`);
      expect(patches).toEqual([{ id: 'trigger-1', patch: { trigger: expected } }]);
      fixture.destroy();
    }
  });

  it('keeps the variables of the first block', async () => {
    const fixture = mount({ id: 'trigger-1', kind: 'trigger', config: { region: 'eu', retries: 2 } });
    await settleFixture(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));
    await chooseOption(fixture, 'inspector-trigger-kind', 'harness.workflow.trigger.kind.task');
    expect(Object.keys(patches[0].patch)).toEqual(['trigger']);
    expect(patches[0].patch.trigger).toEqual({ kind: 'task', event: 'created' });
    expect(fixture.componentInstance.block()?.config).toEqual({ region: 'eu', retries: 2 });
  });

  it('hides the publish-first hint when the draft matches the published trigger and the events button with no trigger', async () => {
    const draft: WorkflowTrigger = {
      kind: 'schedule',
      timing: { kind: 'cron', expression: '0 9 * * *', timeZone: 'UTC' },
    };
    const trigger = workflowTriggerView({
      workflowId: 'wf-1',
      trigger: draft,
      on: true,
    });
    const withTrigger = mount(
      { id: 'trigger-1', kind: 'trigger', trigger: draft },
      [],
      { trigger, published: true }
    );
    await settleFixture(withTrigger);
    expect(byTestId(withTrigger, 'inspector-trigger-publish-first')).toBeNull();
    expect(byTestId(withTrigger, 'inspector-events-open')).not.toBeNull();

    const withoutTrigger = mount(
      { id: 'trigger-1', kind: 'trigger', trigger: draft },
      [],
      { published: true }
    );
    await settleFixture(withoutTrigger);
    expect(byTestId(withoutTrigger, 'inspector-events-open')).toBeNull();
  });

  it('saves the two limits when a field is left and says the next time', async () => {
    const nextAt = Date.now() + 3600_000;
    const trigger = workflowTriggerView({
      workflowId: 'wf-1',
      trigger: { kind: 'schedule', timing: { kind: 'cron', expression: '0 9 * * *', timeZone: 'UTC' } },
      on: true,
      atOnce: 3,
      perHour: 20,
      nextAt,
    });
    const fixture = mount(
      {
        id: 'trigger-1',
        kind: 'trigger',
        trigger: { kind: 'schedule', timing: { kind: 'cron', expression: '0 9 * * *', timeZone: 'UTC' } },
      },
      [],
      { trigger, published: true }
    );
    await settleFixture(fixture);
    expect(normalizeText(byTestId(fixture, 'inspector-trigger-next')?.textContent)).toContain(
      'harness.workflow.trigger.next'
    );
    const limits: Array<{ atOnce: number; perHour: number }> = [];
    fixture.componentInstance.limits.subscribe((value) => limits.push(value));
    const atOnce = typeIn(fixture, 'inspector-trigger-at-once', '5');
    atOnce.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    expect(limits).toEqual([{ atOnce: 5, perHour: 20 }]);
    expectSlotRendered(fixture, harnessBlockInspectorTheme.hint);
  });

  it('says when columns and sources could not be read', async () => {
    const fixture = mount(
      {
        id: 'trigger-1',
        kind: 'trigger',
        trigger: { kind: 'task', event: 'moved', columnId: 'c1' },
      },
      [],
      { listsFailed: true }
    );
    await settleFixture(fixture);
    expect(normalizeText(byTestId(fixture, 'inspector-trigger-lists-failed')?.textContent)).toContain(
      'harness.workflow.trigger.listsFailed'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-trigger-says')?.textContent)).toContain(
      'harness.workflow.trigger.listsFailed'
    );
  });

  it('keeps the column the document names when the columns could not be read', async () => {
    const fixture = mount(
      {
        id: 'trigger-1',
        kind: 'trigger',
        trigger: { kind: 'task', event: 'moved', columnId: 'c1' },
      },
      [],
      { columns: [], listsFailed: true }
    );
    await settleFixture(fixture);
    const host = byTestId(fixture, 'inspector-trigger-task-column') as HTMLElement;
    const combobox = host.querySelector('[role="combobox"]') as HTMLElement;
    expect(normalizeText(combobox.textContent)).toContain('c1');
  });

  it('writes how many blocks a parallel runs together', async () => {
    const fixture = mount({ id: 'par-1', kind: 'parallel', label: 'Fork', config: {} });
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const input = root.querySelector('[data-testid="inspector-parallel-at-once"] input') as HTMLInputElement;
    expect(input).toBeTruthy();
    expect(input.value).toBe('4');
    expect(
      normalizeText(root.querySelector('[data-testid="inspector-parallel-at-once-help"]')?.textContent)
    ).toContain('harness.workflow.inspector.atOnceHelp');

    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    input.value = '2';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(patches.at(-1)).toEqual({ id: 'par-1', patch: { config: { atOnce: 2 } } });

    input.value = '9';
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect((patches.at(-1)!.patch.config as Record<string, unknown>)['atOnce']).toBe(9);

    const other = mount({ id: 'llm-1', kind: 'llm', label: 'Ask', prompt: 'x', model: 'm' });
    await settleFixture(other);
    expect(byTestId(other, 'inspector-parallel-at-once')).toBeNull();
  });

  it('renders every theme slot through the DOM', async () => {
    const fixture = mount(
      {
        id: 'llm-slots',
        kind: 'llm',
        label: 'Slots',
        prompt: 'Every slot',
        model: 'deepseek-chat',
        cheapModel: 'deepseek-mini',
        fallbackModel: 'deepseek-chat',
        agentId: 'a1',
        config: { maxOutputTokens: 512, tools: ['search'] },
      },
      [agentProfileView({ id: 'a1', name: 'Reviewer' })]
    );
    await settleFixture(fixture);

    const slots = [
      harnessBlockInspectorTheme.root,
      harnessBlockInspectorTheme.title,
      harnessBlockInspectorTheme.field,
      harnessBlockInspectorTheme.kind,
      harnessBlockInspectorTheme.kindRow,
      harnessBlockInspectorTheme.id,
      harnessBlockInspectorTheme.input,
      harnessBlockInspectorTheme.label,
      harnessBlockInspectorTheme.routes,
      harnessBlockInspectorTheme.route,
      harnessBlockInspectorTheme.routeLabel,
      harnessBlockInspectorTheme.routeValue,
      harnessBlockInspectorTheme.routeCode,
      harnessBlockInspectorTheme.exec,
      harnessBlockInspectorTheme.execLegend,
      harnessBlockInspectorTheme.execInput,
      harnessBlockInspectorTheme.remove,
    ];
    for (const classes of slots) expectSlotRendered(fixture, classes);

    const empty = mount(undefined);
    await settleFixture(empty);
    expectSlotRendered(empty, harnessBlockInspectorTheme.empty);
  });

  it('exposes the IDecafComponent surface and joins caller classes on the root slot', async () => {
    const fixture = mount({ id: 'cmd-2', kind: 'command' });
    await settleFixture(fixture);
    const component = fixture.componentInstance;
    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-block-inspector-/);

    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    const root = harnessRoot(fixture).querySelector('section') as HTMLElement;
    expect(root.classList.contains('caller-class')).toBe(true);
    expect(root.classList.contains('dcf-harness-block-inspector')).toBe(true);
  });

  it('follows the media service dark palette and honours enableDarkMode', async () => {
    const fixture = mount({ id: 'cmd-3', kind: 'command' });
    await settleFixture(fixture);
    const host = fixture.nativeElement as HTMLElement;
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('offers the models and says which one is in effect', async () => {
    const fixture = mount({
      id: 'llm-1',
      kind: 'llm',
      prompt: 'go',
      provider: 'deepseek',
      model: 'deepseek-chat',
      config: { maxOutputTokens: 2000 },
    });
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const modelHost = byTestId(fixture, 'inspector-model-input') as HTMLElement;
    const modelCombo = modelHost.querySelector('[role="combobox"]') as HTMLElement;
    modelCombo.click();
    fixture.detectChanges();
    expect(
      Array.from(modelHost.querySelectorAll<HTMLElement>('[role="option"]')).map((option) =>
        normalizeText(option.textContent)
      )
    ).toEqual([
      'harness.workflow.inspector.modelDefault',
      'deepseek/deepseek-chat',
      'deepseek/deepseek-mini',
      'openai/gpt-5',
    ]);
    const chosen = Array.from(modelHost.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (option) => normalizeText(option.textContent) === 'openai/gpt-5'
    );
    chosen!.click();
    fixture.detectChanges();
    expect(patches.at(-1)).toEqual({
      id: 'llm-1',
      patch: { provider: 'openai', model: 'gpt-5' },
    });

    const inEffect = byTestId(fixture, 'inspector-route-block')?.querySelector(
      '[data-testid="inspector-route-in-effect"]'
    ) as HTMLElement | null;
    expect(inEffect).not.toBeNull();
    expect(normalizeText(inEffect?.textContent)).toBe('harness.workflow.inspector.routing.inEffect');
    expect(
      normalizeText(byTestId(fixture, 'inspector-route-global')?.textContent)
    ).toContain('openai/gpt-5');

    const cheapHost = byTestId(fixture, 'inspector-cheap-input') as HTMLElement;
    const cheapCombo = cheapHost.querySelector('[role="combobox"]') as HTMLElement;
    cheapCombo.click();
    fixture.detectChanges();
    const cheapOptions = Array.from(cheapHost.querySelectorAll<HTMLElement>('[role="option"]'));
    expect(cheapOptions.map((option) => normalizeText(option.textContent))).toEqual([
      'harness.workflow.inspector.none',
      'deepseek/deepseek-chat',
      'deepseek/deepseek-mini',
      'openai/gpt-5',
    ]);
    cheapOptions.find((option) => normalizeText(option.textContent) === 'deepseek/deepseek-mini')!.click();
    fixture.detectChanges();
    expect(patches.at(-1)).toEqual({
      id: 'llm-1',
      patch: {
        config: { maxOutputTokens: 2000, models: { cheap: 'deepseek/deepseek-mini' } },
      },
    });
    expect(normalizeText(byTestId(fixture, 'inspector-cheap-help')?.textContent)).toContain(
      'harness.workflow.inspector.cheapHelp'
    );
    expect(byTestId(fixture, 'inspector-fallbacks-input')).not.toBeNull();

    fixture.componentInstance.setFallbacks(['openai/gpt-5', 'deepseek/deepseek-chat', 'a', 'b']);
    expect(patches.at(-1)).toEqual({
      id: 'llm-1',
      patch: {
        config: {
          maxOutputTokens: 2000,
          models: {
            fallbacks: ['openai/gpt-5', 'deepseek/deepseek-chat', 'a'],
          },
        },
      },
    });

    const noModel = mount({ id: 'llm-2', kind: 'llm', prompt: 'go' });
    await settleFixture(noModel);
    await settleFixture(noModel);
    const globalRow = byTestId(noModel, 'inspector-route-global');
    expect(normalizeText(globalRow?.textContent)).toContain('openai/gpt-5');
    expect(globalRow?.querySelector('[data-testid="inspector-route-in-effect"]')).not.toBeNull();
    expect(root.querySelector('[data-testid="inspector-model-gone"]')).toBeNull();

    const gone = mount({
      id: 'llm-3',
      kind: 'llm',
      prompt: 'go',
      provider: 'openai',
      model: 'ghost-model',
    });
    await settleFixture(gone);
    await settleFixture(gone);
    expect(normalizeText(byTestId(gone, 'inspector-model-gone')?.textContent)).toBe(
      'harness.workflow.inspector.modelGone'
    );
  });

  it('writes the form and shows what is wrong in it', async () => {
    const fixture = mount(
      {
        id: 'llm-form',
        kind: 'llm',
        prompt: 'go',
        config: { schema: '{"type":"object"}' },
      },
      [],
      { formProblem: 'Block "llm-form" has an invalid answer form: bad' }
    );
    await settleFixture(fixture);
    const root = harnessRoot(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));

    const textarea = root.querySelector('[data-testid="inspector-form-input"] textarea') as HTMLTextAreaElement;
    expect(textarea).toBeTruthy();
    expect(textarea.getAttribute('rows')).toBe('5');
    expect(textarea.value).toBe('{"type":"object"}');
    expect(normalizeText(byTestId(fixture, 'inspector-form-help')?.textContent)).toContain(
      'harness.workflow.inspector.formHelp'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-form-help')?.textContent)).toContain(
      'example={"type":"object"'
    );
    const problem = byTestId(fixture, 'inspector-form-problem');
    expect(problem?.getAttribute('role')).toBe('alert');
    expect(normalizeText(problem?.textContent)).toContain('invalid answer form');

    textarea.value = '{"type":"object","properties":{"a":{"type":"string"}}}';
    textarea.dispatchEvent(new Event('input'));
    expect(patches.at(-1)).toEqual({
      id: 'llm-form',
      patch: {
        config: { schema: '{"type":"object","properties":{"a":{"type":"string"}}}' },
      },
    });
    expect(normalizeText(byTestId(fixture, 'inspector-exec-exit-help')?.textContent)).toContain(
      'harness.workflow.inspector.exec.exitHelp'
    );
  });

  it('says what happens at the cap', async () => {
    const fixture = mount({
      id: 'llm-cap',
      kind: 'llm',
      prompt: 'go',
      config: { cap: 0.1 },
    });
    await settleFixture(fixture);
    const patches: Array<{ id: string; patch: Partial<WorkflowBlock> }> = [];
    fixture.componentInstance.change.subscribe((event) => patches.push(event));
    const host = byTestId(fixture, 'inspector-exec-on-cap-select') as HTMLElement;
    const combobox = host.querySelector('[role="combobox"]') as HTMLElement;
    expect(normalizeText(combobox.textContent)).toBe('harness.workflow.inspector.exec.onCapStop');
    combobox.click();
    fixture.detectChanges();
    const options = Array.from(host.querySelectorAll<HTMLElement>('[role="option"]'));
    expect(options.map((option) => normalizeText(option.textContent))).toEqual([
      'harness.workflow.inspector.exec.onCapStop',
      'harness.workflow.inspector.exec.onCapMain',
    ]);
    options[1].click();
    fixture.detectChanges();
    expect(patches.at(-1)).toEqual({
      id: 'llm-cap',
      patch: { config: { cap: 0.1, onCap: 'main' } },
    });

    const main = mount({
      id: 'llm-main',
      kind: 'llm',
      prompt: 'go',
      config: { onCap: 'main' },
    });
    await settleFixture(main);
    const mainCombo = byTestId(main, 'inspector-exec-on-cap-select')?.querySelector(
      '[role="combobox"]'
    ) as HTMLElement;
    expect(normalizeText(mainCombo.textContent)).toBe('harness.workflow.inspector.exec.onCapMain');
  });

  it('keeps the value when the models cannot be read', async () => {
    providersImpl = {
      aiProviders: async () => {
        throw new Error('models down');
      },
      providerDefault: async () => null,
    };
    const fixture = mount({
      id: 'llm-1',
      kind: 'llm',
      prompt: 'go',
      model: 'ghost-model',
      config: { models: { fallbacks: ['ghost/fallback'] } },
    });
    await settleFixture(fixture);
    expect(normalizeText(byTestId(fixture, 'inspector-models-failed')?.textContent)).toBe(
      'harness.workflow.inspector.modelsFailed'
    );
    const host = byTestId(fixture, 'inspector-model-input') as HTMLElement;
    const combobox = host.querySelector('[role="combobox"]') as HTMLElement;
    expect(normalizeText(combobox.textContent)).toBe('ghost-model');
    combobox.click();
    fixture.detectChanges();
    expect(
      Array.from(host.querySelectorAll<HTMLElement>('[role="option"]')).map((option) =>
        normalizeText(option.textContent)
      )
    ).toEqual(['ghost-model']);
    expect(normalizeText(byTestId(fixture, 'inspector-cheap-models-failed')?.textContent)).toBe(
      'harness.workflow.inspector.modelsFailed'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-fallbacks-models-failed')?.textContent)).toBe(
      'harness.workflow.inspector.modelsFailed'
    );
  });


  it('shows the facts of the agent, only to read', async () => {
    const persona = 'Careful reviewer. '.repeat(40);
    const fixture = mount(
      { id: 'agent-1', kind: 'agent', agentId: 'a1', prompt: 'Review {{input}}' },
      [
        agentProfileView({
          id: 'a1',
          name: 'Reviewer',
          provider: 'deepseek',
          model: 'deepseek-chat',
          maxTokens: 4096,
          approvalMode: 'edits',
          tools: ['fs_read', 'shell', 'fs_write'],
          persona,
        }),
      ]
    );
    await settleFixture(fixture);

    const facts = byTestId(fixture, 'inspector-agent-facts') as HTMLElement;
    expect(facts).not.toBeNull();
    expect(normalizeText(byTestId(fixture, 'inspector-agent-model')?.textContent)).toContain(
      'harness.workflow.inspector.agentFacts.model'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-agent-model')?.textContent)).toContain(
      'deepseek/deepseek-chat'
    );
    expect(normalizeText(byTestId(fixture, 'inspector-agent-output')?.textContent)).toContain('4096');
    expect(normalizeText(byTestId(fixture, 'inspector-agent-mode')?.textContent)).toContain('edits');
    expect(normalizeText(byTestId(fixture, 'inspector-agent-tools')?.textContent)).toContain('3');
    expect(byTestId(fixture, 'inspector-agent-persona')?.textContent?.length).toBe(300);
    expect(facts.querySelectorAll('input, select, textarea, button, [role="combobox"]')).toHaveLength(0);

    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const open = byTestId(fixture, 'inspector-agent-open')?.querySelector('button') as HTMLButtonElement;
    expect(open).toBeTruthy();
    expect(normalizeText(open.textContent)).toContain('harness.workflow.inspector.agentFacts.open');
    open.click();
    expect(navigate).toHaveBeenCalledWith(['/settings/agents']);
    navigate.mockRestore();
  });

  it('says whether the block is valid', async () => {
    const valid = mount({ id: 'cmd-valid', kind: 'command', command: 'echo' });
    await settleFixture(valid);
    const validBadge = byTestId(valid, 'inspector-valid') as HTMLElement;
    expect(normalizeText(validBadge.textContent)).toBe('harness.workflow.inspector.valid');

    const broken = mount(
      { id: 'cmd-broken', kind: 'command', command: 'echo' },
      [],
      { problems: 2 }
    );
    await settleFixture(broken);
    expect(normalizeText(byTestId(broken, 'inspector-valid')?.textContent)).toBe(
      'harness.workflow.inspector.problems n=2'
    );
  });

  it('shows the price per million tokens read only when known', async () => {
    const fixture = mount(
      { id: 'llm-1', kind: 'llm', prompt: 'go', provider: 'deepseek', model: 'deepseek-chat' },
      [],
      {
        average: {
          runs: 3,
          tokens: 150,
          cost: { amount: 0.25, currency: 'USD' },
          price: { inputPerMillion: 0.8, currency: 'USD' },
        },
      }
    );
    await settleFixture(fixture);
    expect(normalizeText(byTestId(fixture, 'inspector-routing-price')?.textContent)).toBe(
      'harness.workflow.inspector.routing.price price=$0.80'
    );

    const unknown = mount({
      id: 'llm-2',
      kind: 'llm',
      prompt: 'go',
      provider: 'deepseek',
      model: 'deepseek-chat',
    });
    await settleFixture(unknown);
    expect(byTestId(unknown, 'inspector-routing-price')).toBeNull();
  });
});
