/**
 * @module app/pages/team-run/TeamRunPageModel.spec
 * @description The approval question belongs to the screen that asked it: leaving the workflow canvas with its
 * question open and opening the team run keeps the question and its retry with the screen that asked them.
 */
import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ElementRef, signal } from '@angular/core';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessError } from '@decaf-ts/harness/shared';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { DcfHarnessAgentsRunComponent, AGENTS_TRANSPORT } from '@decaf-ts/harness-agents/ui';
import { HarnessWorkflowCanvas } from '@decaf-ts/harness-studio-workflows/ui';
import {
  agentProfileView,
  workflowBlock,
  workflowRunView,
  workflowView,
} from '@harness/testing/harness-fixtures';
import {
  createFakeHarnessApi,
  harnessRoot,
  harnessTestProviders,
  settleFixture,
} from '@harness/testing/harness-ui-testing';

const LAST_WORKFLOW_KEY = 'decaf.harness.workflow.last';

function workflowBody(): ReturnType<typeof workflowView> {
  return workflowView({
    id: 'wf-1',
    name: 'Release gate',
    publishedRevision: 2,
    document: {
      nodes: [workflowBlock('trigger', 'trigger')],
      edges: [],
      entry: 'trigger',
    },
  });
}

function mediaProvider(): { provide: unknown; useValue: unknown } {
  const dark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: dark,
      toggleClass: (host: ElementRef<HTMLElement> | [ElementRef<HTMLElement>], name: string, enabled: boolean) =>
        [host].flat().forEach((ref) => ref.nativeElement.classList.toggle(name, enabled)),
    },
  };
}

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let turn = 0; turn < 12; turn += 1) {
    await Promise.resolve();
    fixture.detectChanges();
  }
  await settleFixture(fixture);
}

describe('TeamRunPageModel approval ownership', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let transport: Record<string, ReturnType<typeof vi.fn>>;
  let updates: {
    observed: Array<{ name: string; id: string; changed: (data?: unknown) => void }>;
    stop: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    window.localStorage.removeItem(LAST_WORKFLOW_KEY);
    api = createFakeHarnessApi();
    transport = {
      list: vi.fn(async () => [agentProfileView({ id: 'agent-1', name: 'Orchestrator' })]),
      workspaces: vi.fn(async () => []),
      approvalAccess: vi.fn(async () => ({ secret: 'token' as const })),
      startRun: vi.fn(async () => {
        throw new HarnessError('not expected', 'UnexpectedError', 500);
      }),
    };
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
        mediaProvider(),
        ...harnessTestProviders(api),
        { provide: HARNESS_PAGE_UPDATES, useValue: updates },
        { provide: AGENTS_TRANSPORT, useValue: transport },
        provideRouter([]),
      ],
    });
  });

  afterEach(() => {
    window.localStorage.removeItem(LAST_WORKFLOW_KEY);
    document.body.replaceChildren();
    TestBed.resetTestingModule();
  });

  async function mountWorkflowWithPrompt(): Promise<{
    fixture: ComponentFixture<HarnessWorkflowCanvas>;
    root: HTMLElement;
  }> {
    api.workflows.mockReturnValue(of([workflowBody()]));
    api.approvalAccess.mockReturnValue(of({ secret: 'token' }));
    api.runWorkflow
      .mockReturnValueOnce(
        throwError(() => ({ status: 401, error: '[ApprovalRequiredError][401] approval required' }))
      )
      .mockReturnValue(of(workflowRunView({ id: 'run-2', workflowId: 'wf-1', status: 'running' })));
    const fixture = TestBed.createComponent(HarnessWorkflowCanvas);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    fixture.componentInstance.select(workflowBody());
    await settle(fixture);
    (harnessRoot(fixture).querySelector('[data-testid="workflow-run-start"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(harnessRoot(fixture).querySelector('[data-testid="workflow-approval"]')).not.toBeNull();
    return { fixture, root: harnessRoot(fixture) };
  }

  function mountRun(): ComponentFixture<DcfHarnessAgentsRunComponent> {
    const fixture = TestBed.createComponent(DcfHarnessAgentsRunComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  it('closes the old question with its screen and never shows it on the team run', async () => {
    const { fixture: workflow } = await mountWorkflowWithPrompt();
    expect(api.runWorkflow).toHaveBeenCalledTimes(1);

    workflow.destroy();
    const run = mountRun();
    await settle(run);

    expect(harnessRoot(run).querySelector('[data-testid="agentic-approval"]')).toBeNull();
    expect(document.querySelector('[data-testid="workflow-approval"]')).toBeNull();
    expect(document.querySelector('[data-testid="agentic-approval"]')).toBeNull();
    expect(api.runWorkflow).toHaveBeenCalledTimes(1);
  });

  it('keeps the credential of one screen out of the next and retries with its own', async () => {
    const { fixture: workflow, root: workflowRoot } = await mountWorkflowWithPrompt();
    const wfInput = workflowRoot.querySelector('[data-testid="workflow-approval-token"] input') as HTMLInputElement;
    wfInput.value = 'wf-token';
    wfInput.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(workflow);
    workflowRoot.querySelector<HTMLButtonElement>('[data-testid="workflow-approval-submit"] button')!.click();
    await settle(workflow);
    expect(api.runWorkflow).toHaveBeenCalledTimes(2);
    expect(api.runWorkflow).toHaveBeenLastCalledWith('wf-1', { input: '', wait: false }, { token: 'wf-token' });
    workflow.destroy();

    const startRun = transport['startRun'];
    startRun
      .mockRejectedValueOnce(new HarnessError('Approval required', 'ApprovalUnauthorizedError', 401))
      .mockRejectedValueOnce(new HarnessError('still refused', 'ForbiddenError', 403));
    const run = mountRun();
    await settle(run);
    run.componentInstance.request.set('Wide run');
    run.detectChanges();
    harnessRoot(run).querySelector<HTMLButtonElement>('[data-testid="agentic-run"] button')!.click();
    await settle(run);

    const prompt = harnessRoot(run).querySelector('[data-testid="agentic-approval"]');
    expect(prompt).not.toBeNull();
    expect(startRun.mock.calls[0][1]).toEqual({});
    const token = harnessRoot(run).querySelector('[data-testid="agentic-approval-token"] input') as HTMLInputElement;
    token.value = 'run-token';
    token.dispatchEvent(new Event('input', { bubbles: true }));
    await settle(run);
    harnessRoot(run).querySelector<HTMLButtonElement>('[data-testid="agentic-approval-submit"] button')!.click();
    await settle(run);

    expect(startRun).toHaveBeenCalledTimes(2);
    expect(startRun.mock.calls[0][1]).toEqual({});
    expect(startRun.mock.calls[1][1]).toEqual({ token: 'run-token' });
  });
});
