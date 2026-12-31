import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import type { TaskPullRequestView, TaskView } from '@decaf-ts/harness-core/ui/common';
import { taskView } from '@harness/testing/harness-fixtures';
import { createFakeHarnessApi, harnessTestProviders } from '@harness/testing/harness-ui-testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DcfHarnessBoardTaskService } from './task.service';

const flush = async (): Promise<void> => {
  for (let turn = 0; turn < 8; turn += 1) await Promise.resolve();
};

function prTask(extra: Partial<TaskView> = {}): TaskView {
  return taskView({
    id: 'pr1',
    title: 'Pull request task',
    status: 'in_review',
    revision: 1,
    pullRequest: { host: 'github.com', repository: 'o/r', number: 42, url: 'https://github.com/o/r/pull/42' },
    pullRequestNow: { state: 'open', checks: 'none', conflict: false },
    ...extra,
  });
}

function prView(overrides: Partial<TaskPullRequestView> = {}): TaskPullRequestView {
  return {
    number: 42,
    url: 'https://github.com/o/r/pull/42',
    host: 'github.com',
    repository: 'o/r',
    state: 'open',
    checks: 'none',
    conflict: false,
    failed: [],
    unsent: [],
    unsentTotal: 0,
    readAt: 1700000000000,
    ...overrides,
  };
}

describe('DcfHarnessBoardTaskService (pull request)', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;
  let service: DcfHarnessBoardTaskService;

  beforeEach(() => {
    api = createFakeHarnessApi();
    api.taskPullRequest.mockReturnValue(of(prView()));
    TestBed.configureTestingModule({ providers: [...harnessTestProviders(api), DcfHarnessBoardTaskService] });
    service = TestBed.inject(DcfHarnessBoardTaskService);
  });

  afterEach(() => {
    service.open(null);
    TestBed.resetTestingModule();
  });

  it('reads the pull request again when only the revision changes', async () => {
    service.open(prTask());
    await flush();
    expect(api.taskPullRequest).toHaveBeenCalledTimes(1);
    service.open(prTask({ revision: 2 }));
    await flush();
    expect(api.taskPullRequest).toHaveBeenCalledTimes(2);
  });

  it('reads once when both the revision and pullRequestNow change', async () => {
    service.open(prTask());
    await flush();
    service.open(prTask({ revision: 2, pullRequestNow: { state: 'open', checks: 'fail', conflict: false } }));
    await flush();
    expect(api.taskPullRequest).toHaveBeenCalledTimes(2);
  });

  it('does not read again when nothing of the task changes', async () => {
    service.open(prTask());
    await flush();
    service.open(prTask());
    await flush();
    expect(api.taskPullRequest).toHaveBeenCalledTimes(1);
  });
});
