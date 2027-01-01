import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';
import { HARNESS_PAGE_UPDATES, HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import type { HarnessPageUpdates } from '@decaf-ts/harness-core/ui/common';
import { BOARD_UPDATES } from '@decaf-ts/harness/shared';
import { boardColumn, boardView, taskView } from '@harness/testing/harness-fixtures';
import { createFakeHarnessApi, createTranslateStub } from '@harness/testing/harness-ui-testing';
import type { BoardView, TaskView } from '@decaf-ts/harness-core/ui/common';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessBoardWaitingNoticesService } from './waiting-notices.service';

class FakeNotification {
  static permission: NotificationPermission = 'granted';
  static fail = false;
  static created: FakeNotification[] = [];
  static attempts = 0;
  readonly title: string;
  readonly options: NotificationOptions;
  onclick: (() => void) | null = null;

  constructor(title: string, options: NotificationOptions = {}) {
    FakeNotification.attempts += 1;
    if (FakeNotification.fail) throw new Error('not supported here');
    this.title = title;
    this.options = options;
    FakeNotification.created.push(this);
  }
}

function viewOf(...tasks: TaskView[]): BoardView {
  return boardView([boardColumn('in_progress', ['in_progress'], tasks)]);
}

function waiting(id: string, title: string, more: Partial<TaskView> = {}): TaskView {
  return taskView({
    id,
    title,
    status: 'in_review',
    workspaceId: 'ws-1',
    waiting: { on: 'person', who: 'person', why: 'Ready for approval' },
    ...more,
  });
}

const visibilityDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState');
const hasFocusDescriptor = Object.getOwnPropertyDescriptor(document, 'hasFocus');

function setFront(front: boolean): void {
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    value: front ? 'visible' : 'hidden',
  });
  document.hasFocus = () => front;
}

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
};

describe('DcfHarnessBoardWaitingNoticesService', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let updates: { observe: ReturnType<typeof vi.fn> };
  let stopObserving: ReturnType<typeof vi.fn>;
  let changed: (() => void) | undefined;
  let router: { navigateByUrl: ReturnType<typeof vi.fn> };
  let service: DcfHarnessBoardWaitingNoticesService;
  let observedOptions: unknown;
  let stop: (() => void) | undefined;

  function build(): void {
    api = createFakeHarnessApi();
    vi.stubGlobal('Notification', FakeNotification);
    FakeNotification.created = [];
    FakeNotification.attempts = 0;
    FakeNotification.fail = false;
    FakeNotification.permission = 'granted';
    api.agentsSettings.mockReturnValue(of({ worktrees: true, taskNotices: true }));
    api.board.mockReturnValue(of(viewOf()));
    changed = undefined;
    stopObserving = vi.fn();
    observedOptions = undefined;
    updates = {
      observe: vi.fn((_name: string, _id: string, cb: (data?: unknown) => void, options?: unknown) => {
        observedOptions = options;
        changed = () => cb();
        return stopObserving;
      }),
    };
    router = { navigateByUrl: vi.fn(async () => true) };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        DcfHarnessBoardWaitingNoticesService,
        { provide: HarnessUiApi, useValue: api },
        { provide: HARNESS_PAGE_UPDATES, useValue: updates as unknown as HarnessPageUpdates },
        { provide: Router, useValue: router },
        { provide: TranslateService, useValue: createTranslateStub() },
      ],
    });
    service = TestBed.inject(DcfHarnessBoardWaitingNoticesService);
  }

  async function goAway(): Promise<void> {
    setFront(false);
    window.dispatchEvent(new Event('blur'));
    await flush();
  }

  beforeEach(() => {
    setFront(true);
    vi.spyOn(window, 'focus').mockImplementation(() => undefined);
    build();
    stop = service.start();
  });

  afterEach(() => {
    stop?.();
    stop = undefined;
    TestBed.resetTestingModule();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    if (visibilityDescriptor) Object.defineProperty(document, 'visibilityState', visibilityDescriptor);
    else delete (document as unknown as { visibilityState?: unknown }).visibilityState;
    if (hasFocusDescriptor) Object.defineProperty(document, 'hasFocus', hasFocusDescriptor);
    else delete (document as unknown as { hasFocus?: unknown }).hasFocus;
  });

  it('tells once of a new task that waits, only with the page not in front', async () => {
    api.board.mockReturnValue(of(viewOf(waiting('t1', 'First'))));
    document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(api.agentsSettings).not.toHaveBeenCalled();
    expect(updates.observe).not.toHaveBeenCalled();
    expect(FakeNotification.created).toHaveLength(0);

    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    expect(updates.observe.mock.calls[0][0]).toBe(BOARD_UPDATES);
    expect(updates.observe.mock.calls[0][1]).toBe('all');
    expect(observedOptions).toEqual({ hidden: true });
    expect(FakeNotification.created).toHaveLength(0);

    api.board.mockReturnValue(of(viewOf(waiting('t1', 'First'), waiting('t2', 'Deploy'))));
    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(1);
    expect(FakeNotification.created[0].title).toBe('Deploy');
    expect(FakeNotification.created[0].options.tag).toBe('task-t2');
    expect(String(FakeNotification.created[0].options.body)).toContain('harness.board.waiting.person');

    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(1);

    setFront(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stopObserving).toHaveBeenCalledTimes(1);
  });

  it('off, or with no permission, it reads and observes nothing', async () => {
    FakeNotification.permission = 'default';
    await goAway();
    expect(api.agentsSettings).not.toHaveBeenCalled();
    expect(updates.observe).not.toHaveBeenCalled();
    expect(FakeNotification.attempts).toBe(0);
    stop?.();
    build();
    stop = service.start();

    FakeNotification.permission = 'granted';
    api.agentsSettings.mockReturnValue(of({ worktrees: true, taskNotices: false }));
    await goAway();
    await vi.waitFor(() => expect(api.agentsSettings).toHaveBeenCalledTimes(1));
    await flush();
    expect(api.board).not.toHaveBeenCalled();
    expect(updates.observe).not.toHaveBeenCalled();
    stop?.();
    build();
    stop = service.start();

    vi.stubGlobal('Notification', undefined);
    await goAway();
    expect(api.agentsSettings).not.toHaveBeenCalled();
    expect(updates.observe).not.toHaveBeenCalled();
  });

  it('what waited before gives no notice', async () => {
    api.board.mockReturnValue(of(viewOf(waiting('t1', 'First'))));
    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(0);

    api.board.mockReturnValue(of(viewOf(waiting('t1', 'First'), waiting('t2', 'Second'))));
    changed!();
    await flush();
    expect(FakeNotification.created.map((notice) => notice.title)).toEqual(['Second']);
  });

  it('four at once give one', async () => {
    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    api.board.mockReturnValue(
      of(
        viewOf(
          waiting('t1', 'One'),
          waiting('t2', 'Two'),
          waiting('t3', 'Three'),
          waiting('t4', 'Four')
        )
      )
    );
    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(1);
    expect(FakeNotification.created[0].title).toContain('harness.board.notice.many');
    expect(FakeNotification.created[0].title).toContain('n=4');
    expect(FakeNotification.created[0].options.tag).toBe('tasks');
    expect(FakeNotification.created[0].options.body).toBeUndefined();
  });

  it('a click opens the card', async () => {
    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    const main = taskView({
      id: 'r1',
      title: 'Main task',
      status: 'in_progress',
      workspaceId: 'ws-1',
      sessionId: 'sess-main',
    });
    api.board.mockReturnValue(
      of(viewOf(main, waiting('t2', 'Child', { parentId: 'r1' })))
    );
    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(1);
    FakeNotification.created[0].onclick!();
    await vi.waitFor(() =>
      expect(router.navigateByUrl).toHaveBeenCalledWith(
        '/orchestration/ws-1?sessionId=sess-main&task=t2'
      )
    );
    expect(window.focus).toHaveBeenCalled();

    const other = taskView({
      id: 'r2',
      title: 'Main without session',
      status: 'in_progress',
      workspaceId: 'ws-2',
    });
    api.board.mockReturnValue(
      of(viewOf(other, waiting('t3', 'Child two', { parentId: 'r2', workspaceId: 'ws-2' })))
    );
    changed!();
    await flush();
    const third = FakeNotification.created.find((notice) => notice.options.tag === 'task-t3')!;
    expect(third).toBeTruthy();
    third.onclick!();
    await vi.waitFor(() =>
      expect(router.navigateByUrl).toHaveBeenCalledWith('/orchestration/ws-2?task=t3')
    );
  });

  it('the notice has no text of a question', async () => {
    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    const asking = waiting('t9', 'Ask', {
      waiting: {
        on: 'person',
        who: 'person',
        why: 'Ready for approval · The secret question?',
        messageId: 'q-42',
      },
    });
    api.board.mockReturnValue(of(viewOf(asking)));
    changed!();
    await flush();
    expect(FakeNotification.created).toHaveLength(1);
    const notice = FakeNotification.created[0];
    expect(notice.title).toBe('Ask');
    expect(notice.options.body).toBe('harness.board.waiting.person');
    expect(String(notice.options.body)).not.toContain('secret question');
    expect(String(notice.options.body)).not.toContain('q-42');
  });

  it('a constructor that throws ends it until the page is loaded again', async () => {
    FakeNotification.fail = true;
    await goAway();
    await vi.waitFor(() => expect(updates.observe).toHaveBeenCalledTimes(1));
    api.board.mockReturnValue(of(viewOf(waiting('t1', 'One'))));
    changed!();
    await flush();
    expect(FakeNotification.attempts).toBe(1);
    expect(stopObserving).toHaveBeenCalled();
    expect(FakeNotification.created).toHaveLength(0);
    changed!();
    await flush();
    expect(FakeNotification.attempts).toBe(1);
  });
});
