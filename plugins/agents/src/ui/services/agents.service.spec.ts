import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import type { AgentProfileView } from '@decaf-ts/harness/shared';
import { HARNESS_CHAT_AGENTS } from '@decaf-ts/harness-chat/ui/shell';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeAgentsTransport } from '../testing/fake-transport';
import { AGENTS_TRANSPORT } from '../transport/agents.transport';
import { DcfHarnessAgentsService } from './agents.service';

const agent = (id: string, name: string): AgentProfileView => ({
  id,
  name,
  persona: '',
  model: '',
  tools: [],
  revision: 1,
  createdAt: 0,
  updatedAt: 0,
});

describe('DcfHarnessAgentsService', () => {
  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('asks the chat source to read again after create, a name change and remove', async () => {
    const transport = fakeAgentsTransport([agent('keep', 'Keep')]);
    const load = vi.fn(async () => []);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
        { provide: AGENTS_TRANSPORT, useValue: transport },
        {
          provide: HARNESS_CHAT_AGENTS,
          useValue: {
            agents: signal([]).asReadonly(),
            loaded: signal(true).asReadonly(),
            load,
            bind: vi.fn(() => () => undefined),
          },
        },
      ],
    });
    const service = TestBed.inject(DcfHarnessAgentsService);
    await service.load();
    load.mockClear();

    expect(await service.createAgent({ name: 'Reviewer' })).toBe(true);
    expect(load).toHaveBeenCalledTimes(1);

    const created = service.agents().find((row) => row.name === 'Reviewer')!;
    await service.save(created.id, { name: 'Review Two' });
    expect(load).toHaveBeenCalledTimes(2);

    expect(await service.remove(created.id)).toBe(true);
    expect(load).toHaveBeenCalledTimes(3);
  });
});
