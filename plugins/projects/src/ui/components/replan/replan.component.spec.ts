import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DcfHarnessProjectsReplanComponent } from './replan.component';
import type { PlanDiff, PlanTask } from '@decaf-ts/harness-core/ui/common';
import { taskView } from '@harness/testing/harness-fixtures';
import { createFakeHarnessApi, harnessTestProviders, normalizeText } from '@harness/testing/harness-ui-testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const byId = (root: HTMLElement, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const inputOf = (root: HTMLElement, id: string): HTMLInputElement =>
  byId(root, id)!.querySelector<HTMLInputElement>('input')!;
const buttonOf = (root: HTMLElement, id: string): HTMLButtonElement =>
  byId(root, id)!.querySelector<HTMLButtonElement>('button')!;

const CURRENT: PlanTask[] = [
  { id: 't1', title: 'Build API', agentProfileId: 'a1', description: 'Write the endpoints', needs: [] },
];

const DIFF: PlanDiff = {
  add: [{ title: 'Ship docs', agentProfileId: 'a1', description: 'Write the guide', needs: ['Build API'] }],
  change: [
    {
      id: 't1',
      title: 'Build API v2',
      before: { title: 'Build API' },
      after: { title: 'Build API v2' },
    },
  ],
  cancel: [{ id: 't2', title: 'Old task' }],
  keep: [],
  token: 'tok-1',
};

const EMPTY_DIFF: PlanDiff = { add: [], change: [], cancel: [], keep: ['t1'], token: 'tok-2' };

describe('DcfHarnessProjectsReplanComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let fixture: ComponentFixture<DcfHarnessProjectsReplanComponent>;

  beforeEach(() => {
    api = createFakeHarnessApi();
    TestBed.configureTestingModule({
      imports: [DcfHarnessProjectsReplanComponent],
      providers: [...harnessTestProviders(api)],
    });
  });

  afterEach(() => {
    fixture?.destroy();
    TestBed.resetTestingModule();
  });

  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 6; turn += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  const typeInto = async (target: HTMLInputElement, value: string): Promise<void> => {
    target.value = value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };

  const ordered = (root: HTMLElement, ids: string[]): string[] =>
    Array.from(root.querySelectorAll('[data-testid]'))
      .map((element) => element.getAttribute('data-testid') ?? '')
      .filter((id) => ids.includes(id));

  function mount(current: PlanTask[] = CURRENT, kept: string[] = ['Already started']): HTMLElement {
    fixture = TestBed.createComponent(DcfHarnessProjectsReplanComponent);
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('task', taskView({ id: 'main', title: 'Main task', status: 'in_progress' }));
    fixture.componentRef.setInput('agents', [{ id: 'a1', name: 'Builder' }]);
    fixture.componentRef.setInput('current', current);
    fixture.componentRef.setInput('kept', kept);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the difference before applying', async () => {
    api.previewTaskPlan.mockReturnValue(of(DIFF));
    const root = mount();
    await settle();
    const applied: number[] = [];
    fixture.componentInstance.appliedEvent.subscribe(() => applied.push(1));

    expect(inputOf(root, 'replan-task-0').value).toBe('Build API');
    await typeInto(inputOf(root, 'replan-task-0'), 'Build API v2');
    expect(normalizeText(byId(root, 'replan-kept')?.textContent)).toContain('Already started');

    buttonOf(root, 'replan-difference').click();
    await settle();
    expect(api.previewTaskPlan).toHaveBeenCalledWith('main', [
      { id: 't1', title: 'Build API v2', agentProfileId: 'a1', description: 'Write the endpoints', needs: [] },
    ]);
    expect(api.applyTaskPlan).not.toHaveBeenCalled();
    const changed = byId(root, 'replan-changed') as HTMLElement;
    expect(normalizeText(changed.textContent)).toContain('Build API');
    expect(normalizeText(changed.textContent)).toContain('Build API v2');
    expect(normalizeText(byId(root, 'replan-added')?.textContent)).toContain('Ship docs');
    expect(normalizeText(byId(root, 'replan-cancelled')?.textContent)).toContain('Old task');

    buttonOf(root, 'replan-apply').click();
    await settle();
    expect(api.applyTaskPlan).toHaveBeenCalledWith('main', expect.any(Array), 'tok-1');
    expect(applied).toHaveLength(1);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('a conflict asks to look again and keeps what was written', async () => {
    api.previewTaskPlan.mockReturnValue(of(DIFF));
    api.applyTaskPlan.mockReturnValue(throwError(() => ({ status: 409, error: 'old token' })));
    const root = mount();
    await settle();
    await typeInto(inputOf(root, 'replan-task-0'), 'Build API v2');
    buttonOf(root, 'replan-difference').click();
    await settle();

    buttonOf(root, 'replan-apply').click();
    await settle();
    expect(fixture.componentInstance.open()).toBe(true);
    expect(normalizeText(byId(root, 'replan-stale')?.textContent)).toBe('harness.projects.graph.stale');
    expect(inputOf(root, 'replan-task-0').value).toBe('Build API v2');
  });

  it('opens with the plan of the lead', async () => {
    const plan: PlanTask[] = [
      { id: 't1', title: 'Lead task', agentProfileId: 'a1', description: 'From the lead', needs: [] },
    ];
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'row-1',
            taskId: 'main',
            kind: 'status',
            author: 'lead',
            text: '- Lead task (a1)',
            facts: { plan: JSON.stringify(plan) },
            createdAt: 1,
          },
        ],
        more: false,
      })
    );
    api.previewTaskPlan.mockReturnValue(of(EMPTY_DIFF));
    const root = mount();
    await settle();

    expect(inputOf(root, 'replan-task-0').value).toBe('Lead task');
    buttonOf(root, 'replan-difference').click();
    await settle();
    expect(normalizeText(byId(root, 'replan-nothing')?.textContent)).toBe('harness.projects.graph.nothing');
    expect(byId(root, 'replan-apply')).not.toBeNull();
  });

  it('keeps the fields of the lead proposal that the window does not edit', async () => {
    const plan: PlanTask[] = [
      {
        id: 't1',
        title: 'Lead task',
        agentProfileId: 'a1',
        description: 'From the lead',
        priority: 'high',
        estimateMinutes: 40,
        needs: [],
      },
    ];
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'row-1',
            taskId: 'main',
            kind: 'status',
            author: 'lead',
            text: '- Lead task (a1)',
            facts: { plan: JSON.stringify(plan) },
            createdAt: 1,
          },
        ],
        more: false,
      })
    );
    api.previewTaskPlan.mockReturnValue(
      of({
        add: [],
        change: [
          {
            id: 't1',
            title: 'Lead task',
            before: { priority: 'medium' },
            after: { priority: 'high' },
          },
        ],
        cancel: [],
        keep: [],
        token: 'tok-3',
      })
    );
    const root = mount();
    await settle();
    buttonOf(root, 'replan-difference').click();
    await settle();
    expect(api.previewTaskPlan).toHaveBeenCalledWith('main', [plan[0]]);
    const changed = normalizeText(byId(root, 'replan-changed')?.textContent);
    expect(changed).toContain('medium');
    expect(changed).toContain('high');
    buttonOf(root, 'replan-apply').click();
    await settle();
    expect(api.applyTaskPlan).toHaveBeenCalledWith('main', [plan[0]], 'tok-3');
  });

  it('keeps the needs of a task when the proposal omits them', async () => {
    const plan: PlanTask[] = [
      { id: 't1', title: 'Lead task', agentProfileId: 'a1', description: 'From the lead' },
    ];
    api.taskThread.mockReturnValue(
      of({
        rows: [
          {
            id: 'row-1',
            taskId: 'main',
            kind: 'status',
            author: 'lead',
            text: '- Lead task (a1)',
            facts: { plan: JSON.stringify(plan) },
            createdAt: 1,
          },
        ],
        more: false,
      })
    );
    api.previewTaskPlan.mockReturnValue(of(EMPTY_DIFF));
    const root = mount();
    await settle();
    buttonOf(root, 'replan-difference').click();
    await settle();
    expect(api.previewTaskPlan).toHaveBeenCalledWith('main', [plan[0]]);
    expect(api.previewTaskPlan.mock.calls[0][1][0]).not.toHaveProperty('needs');
  });

  it('the two pages have their parts in order', async () => {
    api.previewTaskPlan.mockReturnValue(of(DIFF));
    const root = mount();
    await settle();
    expect(ordered(root, ['replan-task-0', 'replan-kept', 'replan-add', 'replan-cancel', 'replan-difference'])).toEqual([
      'replan-task-0',
      'replan-kept',
      'replan-add',
      'replan-cancel',
      'replan-difference',
    ]);

    buttonOf(root, 'replan-difference').click();
    await settle();
    expect(
      ordered(root, ['replan-added', 'replan-changed', 'replan-cancelled', 'replan-back', 'replan-apply'])
    ).toEqual(['replan-added', 'replan-changed', 'replan-cancelled', 'replan-back', 'replan-apply']);
  });
});
