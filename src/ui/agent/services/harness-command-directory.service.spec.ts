/**
 * @module for-angular/agent/services/harness-command-directory.service.spec
 * @summary Catalogue cache of the slash-command plane: loading, alias
 * resolution, invalidation on catalogue changes and reconnect, and stale pull
 * discarding.
 */
import { TestBed } from '@angular/core/testing';
import { BUILTIN_COMMAND_DEFINITION_IDS } from '@decaf-ts/harness/shared';
import type { CommandDescriptor, SkillCatalogEntry } from '@decaf-ts/harness/shared';
import { describe, expect, it, vi } from 'vitest';
import { AGENT_COMMAND_TRANSPORT } from '../tokens/agent-chat.tokens';
import { AGENT_SKILL_TRANSPORT } from '../tokens/agent-skill.tokens';
import type { AgentCommandTransport } from '../tokens/agent-chat.tokens';
import { DcfHarnessCommandDirectoryService } from './harness-command-directory.service';

const COMPACT: CommandDescriptor = {
  id: BUILTIN_COMMAND_DEFINITION_IDS.compact,
  name: 'compact',
  definitionId: BUILTIN_COMMAND_DEFINITION_IDS.compact,
  description: 'Compact older conversation history',
  enabled: true,
  available: true,
};

const GOAL: CommandDescriptor = {
  id: BUILTIN_COMMAND_DEFINITION_IDS.goal,
  name: 'goal',
  definitionId: BUILTIN_COMMAND_DEFINITION_IDS.goal,
  description: 'Set or view the goal for a long-running task',
  input: { hint: '[<objective>]', attachments: true },
  enabled: true,
  available: true,
};

function setup(
  list: AgentCommandTransport['list'],
  catalog?: () => Promise<SkillCatalogEntry[]>
) {
  let listener: (() => void) | null = null;
  const unsubscribe = vi.fn();
  const transport: AgentCommandTransport = {
    list: vi.fn(list),
    execute: vi.fn(),
    recordFeedback: vi.fn(),
    downloadExport: vi.fn(),
    onCatalogChange: vi.fn((next: () => void) => {
      listener = next;
      return unsubscribe;
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: AGENT_COMMAND_TRANSPORT, useValue: transport },
      ...(catalog
        ? [
            {
              provide: AGENT_SKILL_TRANSPORT,
              useValue: { catalog: vi.fn(catalog), source: vi.fn() },
            },
          ]
        : []),
    ],
  });
  const service = TestBed.inject(DcfHarnessCommandDirectoryService);
  return { service, transport, notify: () => listener?.(), unsubscribe };
}

describe('DcfHarnessCommandDirectoryService', () => {
  it('loads the catalogue for the session and resolves names before aliases', async () => {
    const { service, transport } = setup(async () => [COMPACT, GOAL]);
    await service.load('session-1');

    expect(transport.list).toHaveBeenCalledWith('session-1');
    expect(service.commands().map((row) => row.name)).toEqual(['compact', 'goal']);
    expect(service.status()).toBe('ready');
    expect(service.resolve('compact')?.name).toBe('compact');
  });

  it('reloads the catalogue when the plugin catalog channel or reconnect fires', async () => {
    const { service, transport, notify } = setup(async () => [COMPACT]);
    await service.load('session-1');
    expect(transport.list).toHaveBeenCalledTimes(1);

    notify();
    await vi.waitFor(() => expect(transport.list).toHaveBeenCalledTimes(2));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(transport.list).toHaveBeenCalledTimes(3));
    expect(transport.list).toHaveBeenLastCalledWith('session-1');
  });

  it('discards a stale pull that settles after a newer one', async () => {
    let releaseFirst: (rows: CommandDescriptor[]) => void = () => {};
    const first = new Promise<CommandDescriptor[]>((resolve) => {
      releaseFirst = resolve;
    });
    const calls: Array<Promise<CommandDescriptor[]>> = [first, Promise.resolve([COMPACT])];
    const { service } = setup(() => calls.shift() ?? Promise.resolve([]));

    const pendingFirst = service.load('session-1');
    const pendingSecond = service.load('session-2');
    await pendingSecond;
    releaseFirst([GOAL]);
    await pendingFirst;

    expect(service.commands().map((row) => row.name)).toEqual(['compact']);
    expect(service.status()).toBe('ready');
  });

  it('empties the catalogue on a failed load without throwing', async () => {
    const { service } = setup(async () => {
      throw new Error('offline');
    });
    await expect(service.load('session-1')).resolves.toEqual([]);
    expect(service.status()).toBe('failed');
  });

  it('reads the skill catalog alongside the command catalogue', async () => {
    const skills: SkillCatalogEntry[] = [
      {
        name: 'review-pr',
        description: 'Review the PR',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'only-model',
        description: 'Model only',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: false },
      },
    ];
    const { service } = setup(async () => [COMPACT], async () => skills);
    await service.load('session-1');

    expect(service.commands().map((row) => row.name)).toEqual(['compact']);
    expect(service.skills().map((row) => row.name)).toEqual(['review-pr', 'only-model']);
  });

  it('keeps the commands when the skill catalog fails and exposes no skills without a skill transport', async () => {
    const failing = setup(
      async () => [COMPACT],
      async () => {
        throw new Error('skills offline');
      }
    );
    await failing.service.load('session-1');
    expect(failing.service.commands().map((row) => row.name)).toEqual(['compact']);
    expect(failing.service.skills()).toEqual([]);
    expect(failing.service.status()).toBe('ready');

    TestBed.resetTestingModule();
    const absent = setup(async () => [COMPACT]);
    await absent.service.load('session-1');
    expect(absent.service.skills()).toEqual([]);
  });
});
