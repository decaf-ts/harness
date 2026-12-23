/**
 * @module harness-chat/ui/components/slash-commands/command-menu.spec
 * @summary Pure menu model of the slash-command plane: faces, section order,
 * fuzzy ranking and dispatch-kind resolution.
 */
import type { CommandDescriptor, SkillCatalogEntry } from '@decaf-ts/harness/shared';
import { BUILTIN_COMMAND_DEFINITION_IDS } from '@decaf-ts/harness/shared';
import { describe, expect, it } from 'vitest';
import {
  buildCommandMenuRows,
  filterCommandMenuRows,
  matchTextTier,
  normalizeMenuQuery,
  resolveCommandKind,
} from './command-menu';

const EN: Record<string, string> = {
  'harness.commands.label.file': 'File',
  'harness.commands.label.goal': 'Goal',
  'harness.commands.label.plan': 'Plan',
  'harness.commands.label.feedback': 'Feedback',
  'harness.commands.label.compact': 'Compact',
  'harness.commands.label.permission': 'Permission',
  'harness.commands.label.model': 'Model',
  'harness.commands.label.export': 'Export',
  'harness.commands.description.goal': 'Set or view the goal for a long-running task',
  'harness.commands.description.plan': 'Enter or leave plan mode',
  'harness.commands.description.feedback': 'Record feedback about this session',
  'harness.commands.description.compact': 'Compact older conversation history',
  'harness.commands.description.permission':
    'Switch the permission preset (sandbox mode + approval policy)',
  'harness.commands.description.model': 'Select the model for this conversation',
  'harness.commands.description.export': 'Download this Session log as a ZIP archive',
};

const t = (key: string): string => EN[key] ?? key;

function descriptor(
  name: keyof typeof BUILTIN_COMMAND_DEFINITION_IDS | 'zebra' | 'alpha',
  extra: Partial<CommandDescriptor> = {}
): CommandDescriptor {
  const builtin = (BUILTIN_COMMAND_DEFINITION_IDS as Record<string, string>)[name];
  return {
    id: builtin ?? name,
    name,
    ...(builtin ? { definitionId: builtin } : { pluginId: 'demo' }),
    enabled: true,
    available: true,
    ...extra,
  };
}

function catalogue(): CommandDescriptor[] {
  return [
    descriptor('compact'),
    descriptor('export'),
    descriptor('feedback', { input: { hint: '<text>' } }),
    descriptor('goal', {
      input: { hint: '[<objective>]', attachments: true },
    }),
    descriptor('model', { input: { hint: '<model>' } }),
    descriptor('permission', { input: { hint: '<preset>' } }),
    descriptor('plan', { input: { hint: '[on|off]' } }),
    descriptor('zebra', { description: 'Zebra plugin command' }),
    descriptor('alpha', { description: 'Alpha plugin command' }),
  ];
}

describe('command menu model', () => {
  it('lists both command files of a name, the project one first', () => {
    const rows = buildCommandMenuRows(
      (['global', 'project'] as const).map((scope) => ({
        id: `${scope}:go`,
        name: 'go',
        scope,
        enabled: true,
        available: true,
      })),
      t
    ).filter((row) => row.name === 'go');
    expect(rows.map((row) => [row.id, row.scope])).toEqual([
      ['project:go', 'project'],
      ['global:go', 'global'],
    ]);
  });

  it('builds the Add and Commands sections in usage order with plugin rows sorted by name', () => {
    const rows = buildCommandMenuRows(catalogue(), t);
    expect(rows.map((row) => [row.section, row.name])).toEqual([
      ['add', 'file'],
      ['add', 'goal'],
      ['add', 'plan'],
      ['add', 'feedback'],
      ['commands', 'compact'],
      ['commands', 'permission'],
      ['commands', 'model'],
      ['commands', 'export'],
      ['commands', 'alpha'],
      ['commands', 'zebra'],
    ]);
  });

  it('gives each first-party row its glyph, localized title, description and alias rule', () => {
    const rows = buildCommandMenuRows(catalogue(), t);
    const byName = new Map(rows.map((row) => [row.name, row]));
    expect(byName.get('file')).toMatchObject({
      title: 'File',
      description: '',
      glyph: 'paperclip',
      alias: null,
      kind: 'action',
    });
    expect(byName.get('goal')).toMatchObject({
      title: 'Goal',
      description: 'Set or view the goal for a long-running task',
      glyph: 'target',
      alias: null,
      kind: 'leadingInput',
      hint: '[<objective>]',
      attachments: true,
    });
    expect(byName.get('plan')).toMatchObject({ glyph: 'clipboard-list', kind: 'action' });
    expect(byName.get('feedback')).toMatchObject({ glyph: 'send', kind: 'leadingInput' });
    expect(byName.get('compact')).toMatchObject({ glyph: 'arrows-minimize', kind: 'execute' });
    expect(byName.get('permission')).toMatchObject({ glyph: 'shield', kind: 'popupSelect' });
    expect(byName.get('model')).toMatchObject({ glyph: 'cpu', kind: 'popupSelect' });
    expect(byName.get('export')).toMatchObject({ glyph: 'download', kind: 'execute' });
    expect(byName.get('zebra')).toMatchObject({
      title: 'zebra',
      description: 'Zebra plugin command',
      kind: 'execute',
      alias: null,
    });
  });

  it('shows /name as the alias when a localized title differs from the name', () => {
    const pt: Record<string, string> = { ...EN, 'harness.commands.label.goal': 'Objetivo' };
    const rows = buildCommandMenuRows(catalogue(), (key) => pt[key] ?? key);
    expect(rows.find((row) => row.name === 'goal')?.alias).toBe('/goal');
  });

  it('resolves the four dispatch kinds from the definition identity and input hint', () => {
    expect(resolveCommandKind(descriptor('goal', { input: { hint: 'x' } }))).toBe('leadingInput');
    expect(resolveCommandKind(descriptor('plan', { input: { hint: '[on|off]' } }))).toBe('action');
    expect(resolveCommandKind(descriptor('compact'))).toBe('execute');
    expect(resolveCommandKind(descriptor('permission', { input: { hint: '<preset>' } }))).toBe(
      'popupSelect'
    );
    expect(resolveCommandKind({ name: 'custom', input: { hint: 'x' } })).toBe('leadingInput');
    expect(resolveCommandKind({ name: 'custom' })).toBe('execute');
  });

  it('C13 fuzzy subsequence matching ranks prefixes first', () => {
    const rows = buildCommandMenuRows(catalogue(), t);
    expect(normalizeMenuQuery(' /CO ')).toBe('co');
    expect(matchTextTier('cpt', 'Compact')).toBe(2);
    expect(filterCommandMenuRows(rows, 'co').map((row) => row.name)[0]).toBe('compact');
    expect(filterCommandMenuRows(rows, 'cpt').map((row) => row.name)).toEqual(['compact']);
    expect(filterCommandMenuRows(rows, 'xyz')).toEqual([]);
    expect(filterCommandMenuRows(rows, '').map((row) => row.name)).toEqual(
      rows.map((row) => row.name)
    );
  });

  it('appends user-invocable skills as the Skills section sorted by name', () => {
    const skills: SkillCatalogEntry[] = [
      {
        name: 'zskill',
        description: 'Zeta skill',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'askill',
        description: 'Alpha skill',
        source: 'user',
        invocation: { modelInvocable: false, userInvocable: true },
      },
      {
        name: 'model-only',
        description: 'Model only',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: false },
      },
    ];
    const rows = buildCommandMenuRows(catalogue(), t, skills);
    const skillRows = rows.filter((row) => row.section === 'skills');
    expect(skillRows.map((row) => row.name)).toEqual(['askill', 'zskill']);
    expect(skillRows.every((row) => row.skill === true && row.glyph === 'sparkles')).toBe(true);
    expect(skillRows[0].description).toMatch(/^.* · Alpha skill$/);
    expect(skillRows[0].description.startsWith('harness.commands.skill.userOnly')).toBe(true);
    expect(skillRows[1].description).toBe('Zeta skill');
    expect(rows.map((row) => row.name)).not.toContain('model-only');
  });

  it('keeps host commands ahead of skills with the same name', () => {
    const skills: SkillCatalogEntry[] = [
      {
        name: 'goal',
        description: 'Skill shadowed by the command',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: true },
      },
      {
        name: 'helper',
        description: 'Helper skill',
        source: 'project',
        invocation: { modelInvocable: true, userInvocable: true },
      },
    ];
    const rows = buildCommandMenuRows(catalogue(), t, skills);
    expect(rows.filter((row) => row.name === 'goal')).toHaveLength(1);
    expect(rows.find((row) => row.name === 'goal')?.section).toBe('add');
    expect(rows.filter((row) => row.section === 'skills').map((row) => row.name)).toEqual([
      'helper',
    ]);
  });

  it('matches the localized title and the /name alias of a typed query', () => {
    const pt: Record<string, string> = { ...EN, 'harness.commands.label.goal': 'Objetivo' };
    const rows = buildCommandMenuRows(catalogue(), (key) => pt[key] ?? key);
    expect(filterCommandMenuRows(rows, 'obj').map((row) => row.name)).toEqual(['goal']);
    expect(filterCommandMenuRows(rows, '/goal').map((row) => row.name)).toEqual(['goal']);
  });
});
