import { provideRouter, Router } from '@angular/router';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { HARNESS_PAGE_UPDATES } from '@decaf-ts/harness-core/ui/common';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { boardColumn, boardView, createFakeHarnessApi, harnessTestProviders, taskView } from '@harness/testing/harness-ui-testing';
import { DcfHarnessBoardViewsComponent } from './views.component';
import { HarnessBoardPage } from '../harness-board-page/harness-board-page.component';
import { orchestrationAddress } from '../../helpers/address';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

describe('DcfHarnessBoardViewsComponent', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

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
    TestBed.resetTestingModule();
  });

  async function mountAt(url: string) {
    await TestBed.inject(Router).navigateByUrl(url);
    const fixture = TestBed.createComponent(DcfHarnessBoardViewsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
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
