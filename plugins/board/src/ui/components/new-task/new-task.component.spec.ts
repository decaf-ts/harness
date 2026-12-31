import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { DcfHarnessBoardNewTaskComponent } from './new-task.component';
import type { TaskView } from '@decaf-ts/harness-core/ui/common';
import { agentProfileView, taskView } from '@harness/testing/harness-fixtures';
import { createFakeHarnessApi, harnessTestProviders, normalizeText } from '@harness/testing/harness-ui-testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

const byId = (root: HTMLElement, id: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-testid="${id}"]`);
const field = (root: HTMLElement, id: string): HTMLInputElement | HTMLTextAreaElement =>
  byId(root, id)!.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
const button = (root: HTMLElement, id: string): HTMLButtonElement =>
  byId(root, id)!.querySelector<HTMLButtonElement>('button')!;

describe('DcfHarnessBoardNewTaskComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let fixture: ComponentFixture<DcfHarnessBoardNewTaskComponent>;

  beforeEach(() => {
    api = createFakeHarnessApi();
    TestBed.configureTestingModule({
      imports: [DcfHarnessBoardNewTaskComponent],
      providers: [...harnessTestProviders(api)],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  const settle = async (): Promise<void> => {
    for (let turn = 0; turn < 6; turn += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  const typeInto = async (target: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> => {
    target.value = value;
    target.dispatchEvent(new Event('input', { bubbles: true }));
    target.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };

  function mount(open = true): HTMLElement {
    fixture = TestBed.createComponent(DcfHarnessBoardNewTaskComponent);
    fixture.componentRef.setInput('open', open);
    fixture.componentRef.setInput('workspaceId', 'workspace-7');
    fixture.componentRef.setInput('agents', [agentProfileView({ id: 'agent-1', name: 'Reviewer' })]);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  function pickAgent(root: HTMLElement, label: string): void {
    const combobox = byId(root, 'board-new-task-agent')!.querySelector<HTMLElement>('[role="combobox"]')!;
    combobox.click();
    fixture.detectChanges();
    const option = Array.from(
      byId(root, 'board-new-task-agent')!.querySelectorAll<HTMLElement>('[role="option"]')
    ).find((candidate) => normalizeText(candidate.textContent) === label);
    expect(option, `option ${label}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
  }

  it('refuses an empty title beside the field', async () => {
    const root = mount();
    button(root, 'board-new-task-create').click();
    await settle();

    expect(api.createTask).not.toHaveBeenCalled();
    const error = byId(root, 'board-new-task-title-error');
    expect(error).not.toBeNull();
    expect(error?.getAttribute('role')).toBe('alert');
    expect(normalizeText(error?.textContent)).toContain('harness.board.form.titleRequired');
    expect(fixture.componentInstance.open()).toBe(true);
  });

  it('creates with the agent and the workspace', async () => {
    const root = mount();
    const tasks: TaskView[] = [];
    fixture.componentInstance.createdEvent.subscribe((task) => tasks.push(task));
    const created = taskView({ id: 'task-new', title: 'Ship it', status: 'todo' });
    api.createTask.mockReturnValue(of(created));

    await typeInto(field(root, 'board-new-task-title'), 'Ship it');
    await typeInto(field(root, 'board-new-task-description'), 'Body text');
    await typeInto(field(root, 'board-new-task-acceptance'), 'line one\nline two');
    pickAgent(root, 'Reviewer');
    fixture.detectChanges();

    button(root, 'board-new-task-create').click();
    await settle();

    expect(api.createTask).toHaveBeenCalledTimes(1);
    expect(api.createTask).toHaveBeenCalledWith({
      title: 'Ship it',
      description: 'Body text',
      acceptance: ['line one', 'line two'],
      workspaceId: 'workspace-7',
      agentProfileId: 'agent-1',
    });
    expect(tasks).toEqual([created]);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('sends the labels, trimmed and each once', async () => {
    const root = mount();
    const created = taskView({ id: 'task-labeled', title: 'Labeled', status: 'todo' });
    api.createTask.mockReturnValue(of(created));

    await typeInto(field(root, 'board-new-task-title'), 'Labeled');
    await typeInto(field(root, 'board-new-task-labels'), ' qa , ui,qa,  ');
    fixture.detectChanges();

    button(root, 'board-new-task-create').click();
    await settle();

    expect(api.createTask).toHaveBeenCalledWith({
      title: 'Labeled',
      workspaceId: 'workspace-7',
      labels: ['qa', 'ui'],
    });
  });

  it('adds a subtask of its parent and keeps the window open', async () => {
    fixture = TestBed.createComponent(DcfHarnessBoardNewTaskComponent);
    const parent = taskView({ id: 'task-parent', title: 'Parent card', status: 'todo' });
    fixture.componentRef.setInput('open', true);
    fixture.componentRef.setInput('parent', parent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const added = taskView({ id: 'task-child', title: 'Child card', status: 'todo', parentId: parent.id });
    api.createTask.mockReturnValue(of(added));

    await typeInto(field(root, 'board-new-task-title'), 'Child card');
    fixture.detectChanges();
    button(root, 'board-new-task-create').click();
    await settle();

    expect(api.createTask).toHaveBeenCalledWith({
      title: 'Child card',
      parentId: parent.id,
    });
    expect(fixture.componentInstance.open()).toBe(true);
    expect(field(root, 'board-new-task-title').value).toBe('');
    const message = byId(root, 'board-new-task-added');
    expect(message).not.toBeNull();
    expect(normalizeText(message?.textContent)).toContain('harness.board.form.subtaskAdded');
    expect(normalizeText(message?.textContent)).toContain('Child card');
    expect(normalizeText(button(root, 'board-new-task-cancel').textContent)).toBe('harness.common.close');
  });

  it('keeps the text when the server refuses', async () => {
    const root = mount();
    api.createTask.mockReturnValue(throwError(() => ({ status: 422, error: 'Refused by server' })));

    await typeInto(field(root, 'board-new-task-title'), 'Keep me');
    await typeInto(field(root, 'board-new-task-description'), 'Keep the body');
    button(root, 'board-new-task-create').click();
    await settle();

    expect(api.createTask).toHaveBeenCalledTimes(1);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(field(root, 'board-new-task-title').value).toBe('Keep me');
    expect(field(root, 'board-new-task-description').value).toBe('Keep the body');
    const error = byId(root, 'board-new-task-error');
    expect(error).not.toBeNull();
    expect(error?.getAttribute('role')).toBe('alert');
    expect(normalizeText(error?.textContent)).toContain('harness.board.form.failed');
    expect(normalizeText(error?.textContent)).toContain('Refused by server');
  });
});
