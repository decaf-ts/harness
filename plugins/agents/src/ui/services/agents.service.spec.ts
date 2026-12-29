import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { I18nParser } from '@decaf-ts/for-angular';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import type { AgentProfileView } from '@decaf-ts/harness/shared';
import { HARNESS_CHAT_AGENTS } from '@decaf-ts/harness-chat/ui/shell';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeAgentsTransport } from '../testing/fake-transport';
import { AGENTS_TRANSPORT } from '../transport/agents.transport';
import pluginEn from '../i18n/en.json';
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

  it('B14 refuses every limited text field before sending, in the language of the page, with its limit', async () => {
    const rows = Array.from({ length: 6 }, (_, index) => agent(`a${index}`, `Agent ${index}`));
    const transport = fakeAgentsTransport(rows);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: AGENTS_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { settings: { failure: { offline: 'The server did not answer.' } }, agents: pluginEn.agents });
    translate.use('en');
    const service = TestBed.inject(DcfHarnessAgentsService);
    await service.load();
    const cases: ReadonlyArray<[string, string, number, string]> = [
      ['name', 'n', 160, 'Name must be at most 160 characters.'],
      ['role', 'r', 80, 'Role must be at most 80 characters.'],
      ['department', 'd', 40, 'Department must be at most 40 characters.'],
      ['description', 'x', 160, 'Description must be at most 160 characters.'],
      ['persona', 'p', 50000, 'Instructions must be at most 50000 characters.'],
      ['memory', 'm', 20000, 'Notes must be at most 20000 characters.'],
    ];
    for (const [index, [field, char, max, message]] of cases.entries()) {
      const id = `a${index}`;
      service.patch(id, { [field]: char.repeat(max + 1) });
      expect(service.saveOf(id).field, field).toBe(field);
      expect(service.saveOf(id).error, field).toBe(message);
    }
    // The name cannot be emptied either.
    service.patch('a0', { name: '   ' });
    expect(service.saveOf('a0').error).toBe('A name is required.');
    expect(transport["update"]).not.toHaveBeenCalled();
  });

  it('note 1 keeps one refusal for each field and the notice follows the one still unsaved', async () => {
    const rows = [agent('a1', 'Alpha')];
    const transport = fakeAgentsTransport(rows);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        { provide: AGENTS_TRANSPORT, useValue: transport },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { settings: { failure: { offline: 'The server did not answer.' } }, agents: pluginEn.agents });
    translate.use('en');
    const service = TestBed.inject(DcfHarnessAgentsService);
    await service.load();
    service.patch('a1', { role: 'r'.repeat(81) });
    service.patch('a1', { maxTokens: 0 });
    expect(service.fieldErrorOf('a1', 'role')).toBe('Role must be at most 80 characters.');
    expect(service.fieldErrorOf('a1', 'maxTokens')).toBe('Use a number greater than zero.');
    service.patch('a1', { maxTokens: 100 });
    await service.settled('a1');
    expect(service.fieldErrorOf('a1', 'maxTokens')).toBe('');
    expect(service.fieldErrorOf('a1', 'role')).toBe('Role must be at most 80 characters.');
    expect(service.saveOf('a1').field).toBe('role');
    expect(service.saveOf('a1').error).toBe('Role must be at most 80 characters.');
  });

  it('teamsOf names the team an agent reviews as the team or as a place', async () => {
    const transport = fakeAgentsTransport(
      [agent('r1', 'Reviewer'), agent('p1', 'Place reviewer'), agent('w1', 'Worker')],
      {
        teams: [
          { id: 't1', name: 'Team reviewer team', reviewerAgentId: 'r1', nodes: [{ agentProfileId: 'w1' }] },
          { id: 't2', name: 'Place reviewer team', nodes: [{ agentProfileId: 'w1', reviewerAgentId: 'p1' }] },
          { id: 't3', nodes: [{ agentProfileId: 'w1' }] },
        ],
      }
    );
    TestBed.configureTestingModule({
      providers: [provideTranslateService(), { provide: AGENTS_TRANSPORT, useValue: transport }],
    });
    const service = TestBed.inject(DcfHarnessAgentsService);
    expect(await service.teamsOf('r1')).toEqual(['Team reviewer team']);
    expect(await service.teamsOf('p1')).toEqual(['Place reviewer team']);
    expect(await service.teamsOf('w1')).toEqual(['Team reviewer team', 'Place reviewer team', 't3']);
    expect(await service.teamsOf('other')).toEqual([]);
    // The fake refuses a deletion the same way the server does.
    expect(await service.remove('r1')).toBe(false);
    expect(service.actionErrorOf('r1')).toContain('Team reviewer team');
  });
});
