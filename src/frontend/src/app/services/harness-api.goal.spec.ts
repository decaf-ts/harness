import '@angular/compiler';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { HarnessApiClient } from './harness-api.client';

describe('HarnessApiClient goal routes', () => {
  let api: HarnessApiClient;
  let http: HttpTestingController;
  const one = (path: string) => http.expectOne((request) => request.url.endsWith(path));
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(HarnessApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('reads the goal or answers null for an empty body', async () => {
    const goal = { id: 'g1', revision: 1, objective: 'Ship', phase: 'active', activation: 'armed' };
    const first = api.goal('s1');
    await tick();
    const read = one('/sessions/s1/goal');
    expect(read.request.method).toBe('GET');
    read.flush(goal);
    await expect(first).resolves.toEqual(goal);
    const second = api.goal('s1');
    await tick();
    one('/sessions/s1/goal').flush('');
    await expect(second).resolves.toBeNull();
  });

  it('posts each verb with the compare-and-set reference', async () => {
    void api.editGoal('s1', { id: 'g1', revision: 1 }, 'Ship v2');
    await tick();
    const edit = one('/sessions/s1/goal/edit');
    expect(edit.request.method).toBe('POST');
    expect(edit.request.body).toEqual({ id: 'g1', revision: 1, objective: 'Ship v2' });
    edit.flush({ id: 'g1', revision: 2 });

    void api.pauseGoal('s1', { id: 'g1', revision: 2 });
    await tick();
    const pause = one('/sessions/s1/goal/pause');
    expect(pause.request.method).toBe('POST');
    expect(pause.request.body).toEqual({ id: 'g1', revision: 2 });
    pause.flush({ id: 'g1', revision: 3 });

    void api.resumeGoal('s1', { id: 'g1', revision: 3 });
    await tick();
    const resume = one('/sessions/s1/goal/resume');
    expect(resume.request.method).toBe('POST');
    expect(resume.request.body).toEqual({ id: 'g1', revision: 3 });
    resume.flush({ id: 'g1', revision: 4 });

    void api.clearGoal('s1', { id: 'g1', revision: 4 });
    await tick();
    const clear = one('/sessions/s1/goal/clear');
    expect(clear.request.method).toBe('POST');
    expect(clear.request.body).toEqual({ id: 'g1', revision: 4 });
    clear.flush({ id: 'g1', revision: 5 });
  });

  it('rejects with the server message and reason for the strip', async () => {
    const pending = api.pauseGoal('s1', { id: 'g1', revision: 1 });
    await tick();
    one('/sessions/s1/goal/pause').flush(
      {
        status: 409,
        error: 'goal "g1" revision 2 is stale',
        reason: 'GOAL_STALE_REVISION',
        code: 'GOAL_STALE_REVISION',
      },
      { status: 409, statusText: 'Conflict' },
    );
    let caught: any;
    try {
      await pending;
    } catch (error) {
      caught = error;
    }
    expect(caught.message).toContain('goal "g1" revision 2 is stale (GOAL_STALE_REVISION)');
    expect(caught.message).not.toContain('Harness REST');
    expect(caught.code).toBe(409);
  });
});
