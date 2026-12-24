import '@angular/compiler';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { HarnessApiClient } from './harness-api.client';

describe('HarnessApiClient approvals', () => {
  let api: HarnessApiClient;
  let http: HttpTestingController;
  const one = (path: string) => http.expectOne((request) => request.url.endsWith(path));
  const tick = () => new Promise((resolve) => setTimeout(resolve));

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HarnessApiClient);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('sends a decision with nothing to prove, and the PIN only when given', async () => {
    void api.respondApproval('a1', { approved: true });
    await tick();
    const plain = one('/approvals/a1');
    expect(plain.request.headers.has('x-harness-approval-pin')).toBe(false);
    expect(plain.request.headers.has('x-harness-approval-token')).toBe(false);
    plain.flush({});

    void api.respondApproval('a1', { approved: true }, { credential: { pin: '4821' } });
    await tick();
    const pinned = one('/approvals/a1');
    expect(pinned.request.headers.get('x-harness-approval-pin')).toBe('4821');
    pinned.flush({});
  });

  it('still answers with a token left over in the tab', async () => {
    const scope = globalThis as Record<string, unknown>;
    scope['HARNESS_APPROVAL_TOKEN'] = 'old';
    try {
      void api.respondApproval('a1', { approved: true });
      await tick();
      one('/approvals/session').flush({ token: 'nonce', header: 'x-harness-approval-token' });
      await tick();
      const request = one('/approvals/a1');
      expect(request.request.headers.get('x-harness-approval-token')).toBe('nonce');
      request.flush({});
    } finally {
      delete scope['HARNESS_APPROVAL_TOKEN'];
    }
  });

  it('sends the answer of a terminal approval as the body', async () => {
    void api.answerTerminalInteraction('t1', { approved: false }, 'use pnpm');
    await tick();
    const request = one('/terminal/interactions/t1/answer');
    expect(request.request.body).toEqual({ answer: { approved: false }, reason: 'use pnpm' });
    request.flush({});
  });

  it('reads and answers a core question through /interactions without a credential', async () => {
    void api.pendingInteractions('s1');
    await tick();
    const list = one('/interactions?sessionId=s1');
    expect(list.request.method).toBe('GET');
    list.flush([]);

    void api.answerInteraction('q1', { answers: [{ selected: ['yes'] }] });
    await tick();
    const answer = one('/interactions/q1/answer');
    expect(answer.request.method).toBe('POST');
    expect(answer.request.headers.has('x-harness-approval-token')).toBe(false);
    expect(answer.request.body).toEqual({ answer: { answers: [{ selected: ['yes'] }] } });
    answer.flush({});

    void api.cancelInteraction('q2', undefined, { kind: 'question', quiet: true });
    await tick();
    const cancel = one('/interactions/q2/cancel');
    expect(cancel.request.method).toBe('POST');
    expect(cancel.request.headers.has('x-harness-approval-token')).toBe(false);
    cancel.flush({});
  });
});
