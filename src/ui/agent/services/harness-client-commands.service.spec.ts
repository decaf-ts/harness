import { describe, expect, it } from 'vitest';
import { buildCommandMenuRows } from '../components/chat-slash-commands/command-menu';
import { DcfHarnessClientCommandsService } from './harness-client-commands.service';

const action = (name: string) => ({
  name,
  description: () => `${name} help`,
  ui: { kind: 'action' as const, run: () => undefined },
});

describe('DcfHarnessClientCommandsService', () => {
  it('registers, refuses a duplicate and disposes', () => {
    const service = new DcfHarnessClientCommandsService();
    const dispose = service.register(action('context'));
    expect(() => service.register(action('context'))).toThrow('already registered');
    expect(service.commands().map((entry) => entry.name)).toEqual(['context']);
    dispose();
    expect(service.commands()).toEqual([]);
  });

  it('merges rows into the menu and never shadows a host command', () => {
    const rows = buildCommandMenuRows(
      [{ id: 'p', name: 'fast', enabled: true, available: true }],
      (key) => key,
      [],
      [action('context'), action('fast')]
    );
    expect(rows.filter((row) => row.name === 'fast')).toHaveLength(1);
    expect(rows.find((row) => row.name === 'fast')?.client).toBeUndefined();
    const context = rows.find((row) => row.name === 'context');
    expect(context).toMatchObject({ section: 'commands', kind: 'action', description: 'context help' });
    expect(context?.client?.ui.kind).toBe('action');
  });
});
