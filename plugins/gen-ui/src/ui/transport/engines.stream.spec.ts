import { TestBed } from '@angular/core/testing';
import { DcfHarnessLiveService, type LiveSink } from '@decaf-ts/harness-core/ui/shell';
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from '@harness/ui';
import type { GenuiEngineJob } from '../../shared/engines';
import { DcfHarnessGenuiEnginesStream, ENGINES_JOB_POLL_MS } from './engines.stream';

function answer(job: GenuiEngineJob): Response {
  return {
    ok: true,
    status: 200,
    json: async () => job,
  } as unknown as Response;
}

function setup(queue: GenuiEngineJob[]) {
  const fetchMock = vi.fn(async () => answer(queue.shift() ?? { id: null, state: 'idle' }));
  vi.stubGlobal('fetch', fetchMock);
  TestBed.configureTestingModule({
    providers: [
      { provide: DcfHarnessLiveService, useValue: { transport: 'sse' } },
      { provide: HARNESS_UI_API_BASE, useValue: 'https://harness.test' },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => 'secret-token' },
    ],
  });
  return { stream: TestBed.inject(DcfHarnessGenuiEnginesStream), fetchMock };
}

function sink(): LiveSink<GenuiEngineJob> & { jobs: GenuiEngineJob[]; ends: number } {
  const record = {
    jobs: [] as GenuiEngineJob[],
    ends: 0,
    item: (job: GenuiEngineJob) => record.jobs.push(job),
    ended: () => {
      record.ends += 1;
    },
  };
  return record;
}

describe('DcfHarnessGenuiEnginesStream HTTP carrier', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  it('asks once and stops when no job is running', async () => {
    const { stream, fetchMock } = setup([
      { id: null, state: 'idle' },
      { id: 'mermaid', state: 'downloading', progress: 0.5 },
    ]);
    const log = sink();
    stream.open(undefined, log);
    await vi.advanceTimersByTimeAsync(0);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(log.jobs).toEqual([{ id: null, state: 'idle' }]);
    expect(log.ends).toBe(1);
    await vi.advanceTimersByTimeAsync(ENGINES_JOB_POLL_MS * 5);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('keeps asking while a job runs, slower than the old 300 ms', async () => {
    const { stream, fetchMock } = setup([
      { id: 'mermaid', state: 'downloading', progress: 0 },
      { id: 'mermaid', state: 'verifying' },
      { id: 'mermaid', state: 'ready' },
      { id: 'three', state: 'downloading', progress: 0 },
    ]);
    const log = sink();
    stream.open(undefined, log);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(300);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(ENGINES_JOB_POLL_MS - 300);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(ENGINES_JOB_POLL_MS);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(log.jobs.map((job) => job.state)).toEqual(['downloading', 'verifying', 'ready']);
    expect(log.ends).toBe(1);

    await vi.advanceTimersByTimeAsync(ENGINES_JOB_POLL_MS * 5);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
