import { provideRouter, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Subject, of } from 'rxjs';
import { vi } from 'vitest';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { boardColumn, boardView, createFakeHarnessApi, harnessTestProviders, taskView } from '@harness/testing/harness-ui-testing';
import { DcfHarnessBoardViewsComponent } from './views.component';
import { HarnessBoardPage } from '../harness-board-page/harness-board-page.component';
import { orchestrationAddress } from '../../helpers/address';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('DcfHarnessBoardViewsComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  const mounted: ComponentFixture<DcfHarnessBoardViewsComponent>[] = [];

  beforeEach(() => {
    api = createFakeHarnessApi();
    TestBed.configureTestingModule({
      imports: [DcfHarnessBoardViewsComponent],
      providers: [
        provideRouter([{ path: 'orchestration/:workspaceId', component: DcfHarnessBoardViewsComponent }]),
        ...harnessTestProviders(api),
        {
          provide: NgxMediaService,
          useValue: { isDarkModeSignal: () => false, toggleClass: () => undefined },
        },
        {
          provide: HARNESS_PAGE_UPDATES,
          useValue: { observe: () => () => undefined },
        },
      ],
    });
  });

  afterEach(() => {
    for (const fixture of mounted.splice(0)) fixture.destroy();
    TestBed.resetTestingModule();
  });

  async function mountAt(url: string) {
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(DcfHarnessBoardViewsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    mounted.push(fixture);
    return fixture;
  }

  it('reads the parts of an orchestration address', () => {
    expect(orchestrationAddress('/orchestration/ws-1?sessionId=s-1&task=t-1&view=board')).toEqual({
      workspaceId: 'ws-1',
      sessionId: 's-1',
      task: 't-1',
      view: 'board',
    });
    expect(orchestrationAddress('/home')).toEqual({
      workspaceId: null,
      sessionId: null,
      task: null,
      view: null,
    });
  });

  it('gives the workspace of the address to the board', async () => {
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');

    const board = fixture.debugElement.query(By.directive(HarnessBoardPage)).componentInstance as HarnessBoardPage;
    expect(board.workspaceId()).toBe('ws-42');
    expect(board.selectedTaskId()).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[role="tablist"]')).toBeNull();
  });

  it('leads to the settings when there is no team', async () => {
    api.hierarchies.mockReturnValue(of([]));
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    await vi.waitFor(() =>
      expect(root.querySelector('[data-testid="orchestration-no-team"]')).not.toBeNull()
    );
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).not.toBeNull();
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const button = root.querySelector('[data-testid="orchestration-create-team"] button') as HTMLButtonElement | null;
    expect(button, 'Create a team button').toBeTruthy();
    button!.click();
    expect(navigate).toHaveBeenCalledWith(['/settings/agents']);
  });

  it('says nothing about teams while they are read, or when they cannot be', async () => {
    const teams = new Subject<never[]>();
    api.hierarchies.mockReturnValue(teams.asObservable());
    api.board.mockReturnValue(of(boardView([])));
    const fixture = await mountAt('/orchestration/ws-42');
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).toBeNull();

    teams.error({ status: 500 });
    await vi.waitFor(() => expect(api.hierarchies).toHaveBeenCalled());
    await fixture.whenStable();
    fixture.detectChanges();
    expect(root.querySelector('[data-testid="orchestration-no-team"]')).toBeNull();
  });

  it('opens the card named by the address', async () => {
    const task = taskView({ id: 'task-9', title: 'Named card', status: 'todo' });
    api.board.mockReturnValue(of(boardView([boardColumn('todo', ['todo'], [task])])));
    const fixture = await mountAt('/orchestration/ws-42?task=task-9');

    const board = fixture.debugElement.query(By.directive(HarnessBoardPage)).componentInstance as HarnessBoardPage;
    expect(board.selectedTaskId()).toBe('task-9');
    expect(board.selectedId()).toBe('task-9');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="board-drawer"]')).not.toBeNull();
  });
});
