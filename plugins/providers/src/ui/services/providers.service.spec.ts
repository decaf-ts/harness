/**
 * @module harness-providers/ui/services/providers.service.spec
 * @summary The saves of the providers screen when requests fail, hang or cross: a typed key never
 * reaches another host, a draft is stored once and no edit is lost.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { SETTINGS_REQUEST_LIMIT_MS } from '@decaf-ts/harness-core/ui';
import { PROVIDERS_TRANSPORT } from '../transport/providers.transport';
import { DRAFT_PROVIDER, DcfHarnessProvidersService } from './providers.service';

const tick = (ms = 0): Promise<unknown> => vi.advanceTimersByTimeAsync(ms);
const row = (id: string, more: Record<string, unknown> = {}) => ({
  id,
  label: id,
  baseUrl: `https://${id}.test/v1`,
  protocol: 'openai-completions',
  models: [{ id: 'alpha' }],
  enabled: true,
  hasCredential: true,
  createdAt: 1,
  updatedAt: 1,
  ...more,
});

describe('DcfHarnessProvidersService', () => {
  let rows: ReturnType<typeof row>[];
  let transport: Record<string, ReturnType<typeof vi.fn>>;
  let state: DcfHarnessProvidersService;
  let form: FormGroup;

  beforeEach(() => {
    vi.useFakeTimers();
    rows = [];
    transport = {
      list: vi.fn(async () => rows.map((entry) => ({ ...entry }))),
      update: vi.fn(async (id: string, sent: Record<string, unknown>) => {
        const body = { ...sent };
        delete body['apiKey'];
        delete body['apiKeyOrigin'];
        rows = rows.map((entry) =>
          entry.id === id ? { ...entry, ...body, ...(sent['apiKey'] ? { hasCredential: true } : {}) } : entry
        );
        return rows.find((entry) => entry.id === id);
      }),
      create: vi.fn(async (body: Record<string, unknown>) => {
        const created = row(`new${rows.length}`, { ...body, hasCredential: !!body['apiKey'] });
        delete (created as Record<string, unknown>)['apiKey'];
        delete (created as Record<string, unknown>)['apiKeyOrigin'];
        rows.push(created);
        return created;
      }),
    };
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: PROVIDERS_TRANSPORT, useValue: transport }],
    });
    TestBed.inject(TranslateService).use('en');
    state = TestBed.inject(DcfHarnessProvidersService);
    form = new FormGroup({
      protocol: new FormControl('openai-completions'),
      baseUrl: new FormControl(''),
      apiKey: new FormControl(''),
    });
  });
  afterEach(() => vi.useRealTimers());

  async function open(...saved: ReturnType<typeof row>[]): Promise<void> {
    rows = saved;
    state.attach({ formGroup: form, uid: () => 'none' });
    await state.load();
    await tick();
  }
  /** Types in a field and leaves it. */
  async function leave(field: string, value: string): Promise<void> {
    form.get(field)!.setValue(value as never, { emitEvent: false });
    state.commitForm();
    await tick();
  }
  async function away(back: string, other = 'z'): Promise<void> {
    state.select(other);
    await tick();
    state.select(back);
    await tick();
  }
  /** Every key sent, with the address it would go to. */
  const keys = (): [unknown, unknown][] =>
    [...transport['update'].mock.calls.map((call) => call[1]), ...transport['create'].mock.calls.map((call) => call[0])]
      .filter((body) => body.apiKey)
      .map((body) => [body.apiKey, body.apiKeyOrigin]);

  it('never sends a key to a host it was not typed for: no stored key', async () => {
    await open(row('a', { hasCredential: false }), row('z'));
    transport['update'].mockRejectedValueOnce(new Error('offline'));
    await leave('apiKey', 'KEY-FOR-A');
    await away('a');
    await leave('baseUrl', 'https://b.test/v1');
    state.retry();
    await tick();
    expect(transport['update'].mock.calls.slice(1).map((call) => call[1])).toEqual([{ baseUrl: 'https://b.test/v1' }]);
    expect(form.get('apiKey')!.errors?.['server']).toBeTruthy();
  });

  it('never replaces the good key of a host with the one typed for another', async () => {
    await open(row('a'), row('z'));
    transport['update'].mockRejectedValueOnce(new Error('offline'));
    await leave('baseUrl', 'https://b.test/v1');
    await leave('apiKey', 'KEY-FOR-B');
    await away('a');
    await leave('baseUrl', 'https://a.test/v1');
    expect(transport['update']).toHaveBeenLastCalledWith('a', { baseUrl: 'https://a.test/v1' });
    expect(keys().every(([key, origin]) => key !== 'KEY-FOR-B' || origin === 'https://b.test/v1')).toBe(true);
  });

  it('drops the key of a draft whose address moves to another host', async () => {
    await open(row('z'));
    transport['create'].mockRejectedValue(new Error('offline'));
    state.add();
    await tick();
    await leave('apiKey', 'KEY-FOR-A');
    await leave('baseUrl', 'https://a.test/v1');
    await away(DRAFT_PROVIDER);
    await leave('baseUrl', 'https://b.test/v1');
    expect(transport['create'].mock.calls.at(-1)![0]).toEqual(expect.not.objectContaining({ apiKey: 'KEY-FOR-A' }));
    expect(form.get('apiKey')!.errors?.['server']).toBeTruthy();
  });

  it('stores a draft once when the create passes the time limit', async () => {
    await open();
    const served = transport['create'].getMockImplementation() as (body: unknown) => Promise<unknown>;
    transport['create'].mockImplementationOnce(
      (body) => new Promise((resolve) => setTimeout(() => resolve(served(body)), SETTINGS_REQUEST_LIMIT_MS + 5000))
    );
    state.add();
    await leave('baseUrl', 'https://a.test/v1');
    await tick(SETTINGS_REQUEST_LIMIT_MS);
    expect(state.save().error).toContain('did not answer');
    state.retry();
    await tick(10_000);
    expect(transport['create']).toHaveBeenCalledOnce();
    expect(state.providers().map((provider) => provider.id)).toEqual(['new0']);
  });

  it('adopts the row of a create whose answer was lost', async () => {
    await open();
    transport['create'].mockImplementationOnce(async (body) => {
      rows.push(row('lost', { ...body, hasCredential: false }));
      throw new Error('connection reset');
    });
    state.add();
    await leave('baseUrl', 'https://a.test/v1');
    state.retry();
    await tick();
    expect(transport['create']).toHaveBeenCalledOnce();
    expect(state.entries().map((provider) => provider.id)).toEqual(['lost']);
  });

  it('stores a draft once when its address changes after a lost answer', async () => {
    await open();
    transport['create'].mockImplementationOnce(async (body) => {
      rows.push(row('lost', { ...body, hasCredential: false }));
      throw new Error('connection reset');
    });
    state.add();
    await leave('baseUrl', 'https://a.test/v1');
    await leave('baseUrl', 'https://a.test/v2');
    await tick();
    expect(transport['create']).toHaveBeenCalledOnce();
    expect(transport['update']).toHaveBeenLastCalledWith('lost', { baseUrl: 'https://a.test/v2' });
  });

  it('stores a draft once when the list was read before the retry', async () => {
    await open();
    transport['create'].mockImplementationOnce(async (body) => {
      rows.push(row('lost', { ...body, hasCredential: false }));
      throw new Error('connection reset');
    });
    state.add();
    await leave('baseUrl', 'https://a.test/v1');
    await state.load();
    state.retry();
    await tick();
    expect(transport['create']).toHaveBeenCalledOnce();
    expect(state.entries().map((provider) => provider.id)).toEqual(['lost']);
  });

  it('reads the list on retry while the first create never answers', async () => {
    await open();
    transport['create'].mockImplementationOnce(
      (body) =>
        new Promise(() => {
          rows.push(row('stored', { ...body, hasCredential: false }));
        })
    );
    state.add();
    await leave('baseUrl', 'https://a.test/v1');
    await tick(SETTINGS_REQUEST_LIMIT_MS);
    state.retry();
    await tick();
    expect(transport['create']).toHaveBeenCalledOnce();
    expect(state.entries().map((provider) => provider.id)).toEqual(['stored']);
  });

  it('does not let a rejected mapping travel with a later model switch', async () => {
    await open(row('a', { models: [{ id: 'x' }, { id: 'y' }] }));
    transport['update'].mockRejectedValueOnce(Object.assign(new Error('bad mapping'), { code: 400 }));
    state.patch({ models: [{ id: 'x', reasoningParameters: { q: {} } }, { id: 'y' }] });
    await tick();
    const x = state.current()!.models[0];
    state.patch({ models: [x, { id: 'y', enabled: false }] });
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', {
      models: [{ id: 'x' }, { id: 'y', enabled: false }],
    });
  });

  it('keeps a refused model on its row and in the error while other changes are saved', async () => {
    await open(row('a', { models: [{ id: 'x' }, { id: 'y' }] }));
    const typed = { id: 'x', name: 'Typed', contextWindow: 64000 };
    transport['update'].mockRejectedValueOnce(Object.assign(new Error('Unauthorized'), { code: 401 }));
    state.patch({ models: [typed, { id: 'y' }] });
    await tick();
    state.patch({ models: [state.current()!.models[0], { id: 'y', enabled: false }] });
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', {
      models: [{ id: 'x' }, { id: 'y', enabled: false }],
    });
    expect(state.current()!.models).toEqual([typed, { id: 'y', enabled: false }]);
    expect(state.save()).toMatchObject({ saved: false, error: 'Unauthorized' });
    state.retry();
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', {
      models: [typed, { id: 'y', enabled: false }],
    });
    expect(state.save().error).toBe('');
  });

  it('keeps a refused new model out of the next list, and lets it go when it is deleted', async () => {
    await open(row('a', { models: [{ id: 'y' }] }));
    transport['update'].mockRejectedValueOnce(Object.assign(new Error('bad'), { code: 400 }));
    state.patch({ models: [{ id: 'y' }, { id: 'new', name: 'Typed' }] });
    state.patch({ models: [{ id: 'y', enabled: false }, { id: 'new', name: 'Typed' }] });
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', { models: [{ id: 'y', enabled: false }] });
    expect(state.current()!.models.map((model) => model.id)).toEqual(['y', 'new']);
    state.patch({ models: [{ id: 'y', enabled: false }] });
    await tick();
    expect(state.current()!.models.map((model) => model.id)).toEqual(['y']);
    expect(state.save().error).toBe('');
  });

  it('keeps the saved row when an older list answers after the save', async () => {
    await open(row('a', { models: [{ id: 'x' }] }));
    const old = [{ ...rows[0] }];
    let answer!: () => void;
    transport['list'].mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve(old))));
    const read = state.load();
    state.patch({ models: [{ id: 'x', enabled: false }] });
    await tick();
    answer();
    await read;
    expect(state.current()!.models).toEqual([{ id: 'x', enabled: false }]);
  });

  it('does not adopt a lost create whose row has no key when one was sent', async () => {
    await open();
    transport['create'].mockImplementationOnce(async (body) => {
      rows.push(row('other', { ...body, hasCredential: false, apiKey: undefined }));
      throw new Error('offline');
    });
    state.add();
    await leave('apiKey', 'KEY-FOR-A');
    await leave('baseUrl', 'https://a.test/v1');
    state.retry();
    await tick();
    expect(transport['create']).toHaveBeenCalledTimes(2);
  });

  it('stops asking for the key once the address is back on the stored host', async () => {
    await open(row('a'), row('z'));
    // The address moves while the key just typed is still in its field.
    form.get('apiKey')!.setValue('KEY-FOR-A' as never, { emitEvent: false });
    state.commitForm();
    await leave('baseUrl', 'https://b.test/v1');
    expect(form.get('apiKey')!.errors?.['server']).toBeTruthy();
    await leave('baseUrl', 'https://a.test/v1');
    await away('a');
    expect(form.get('apiKey')!.errors).toBeNull();
  });

  it('keeps an edit when the list is read while it is being saved', async () => {
    await open(row('a', { models: [{ id: 'x' }, { id: 'y' }] }));
    const served = transport['update'].getMockImplementation() as (id: string, body: object) => unknown;
    let answer!: () => void;
    transport['update'].mockImplementationOnce(
      (id, body) => new Promise((resolve) => (answer = () => resolve(served(id, body))))
    );
    state.patch({ models: [{ id: 'x', enabled: false }, { id: 'y' }] });
    await state.load();
    expect(state.current()!.models).toEqual([{ id: 'x', enabled: false }, { id: 'y' }]);
    answer();
    await tick();
  });

  it('does not send a refused change with the next ones, until the retry', async () => {
    await open(row('a'));
    transport['update'].mockRejectedValueOnce(new Error('reasoning refused'));
    state.patch({ models: [{ id: 'alpha', reasoningParameters: { x: {} } }] });
    await tick();
    state.patch({ label: 'Renamed' });
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', { label: 'Renamed' });
    expect(state.save().error).toContain('reasoning refused');
    state.retry();
    await tick();
    expect(transport['update']).toHaveBeenLastCalledWith('a', {
      models: [{ id: 'alpha', reasoningParameters: { x: {} } }],
    });
    expect(state.save().error).toBe('');
  });

  describe('a cancelled draft whose creation passed the time limit', () => {
    let answer: () => void;

    beforeEach(async () => {
      await open(row('acme'));
      transport['remove'] = vi.fn(async (id: string) => {
        rows = rows.filter((entry) => entry.id !== id);
      });
      const served = transport['create'].getMockImplementation() as (body: unknown) => Promise<unknown>;
      transport['create'].mockImplementationOnce(
        (body) => new Promise((resolve) => (answer = () => resolve(served(body))))
      );
      state.add();
      await leave('baseUrl', 'https://late.test/v1');
      await tick(SETTINGS_REQUEST_LIMIT_MS);
      expect(state.save().saving).toBe(false);
    });

    const ids = (): string[] => state.entries().map(({ id }) => id);

    it('removes the provider the server then stored, and nothing else', async () => {
      state.cancelDraft();
      expect(ids()).toEqual(['acme']);
      answer();
      await tick();
      await state.load();
      expect(ids()).toEqual(['acme']);
      expect(transport['remove'].mock.calls).toEqual([['new1']]);
    });

    it('leaves a new draft started meanwhile alone', async () => {
      state.cancelDraft();
      state.add();
      answer();
      await tick();
      expect(ids()).toEqual(['acme', DRAFT_PROVIDER]);
      expect(state.selectedId()).toBe(DRAFT_PROVIDER);
    });

    it('takes it off a list already read, and keeps it off while the removal runs', async () => {
      state.cancelDraft();
      transport['remove'].mockImplementationOnce(() => new Promise(() => undefined));
      answer();
      await state.load();
      await tick();
      await state.load();
      expect(ids()).toEqual(['acme']);
    });

    it('shows it again, with the reason, when it cannot be removed', async () => {
      state.cancelDraft();
      transport['remove'].mockRejectedValueOnce(new Error('refused'));
      answer();
      await tick();
      expect(ids()).toEqual(['acme', 'new1']);
      expect(state.failure()).toContain('refused');
    });

    it('removes nothing when the screen is only left', async () => {
      state.discardDraft();
      answer();
      await tick();
      expect(transport['remove']).not.toHaveBeenCalled();
    });
  });
});
