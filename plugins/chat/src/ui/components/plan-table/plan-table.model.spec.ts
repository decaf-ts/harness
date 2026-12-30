/**
 * @module harness-chat/ui/components/plan-table/plan-table.model.spec
 * @summary The plan read from a todo call: the stored list, the arguments in its place, and no plan from bad data.
 */
import { describe, expect, it } from 'vitest';
import { chatPlanSteps } from './plan-table.model';

const TODOS = [
  { content: ' Read the code ', status: 'completed' },
  { content: 'Write the test', status: 'in_progress' },
  { content: 'Run it', status: 'pending' },
];
const STEPS = [
  { id: 'plan-0', label: 'Read the code', status: 'completed' },
  { id: 'plan-1', label: 'Write the test', status: 'in_progress' },
  { id: 'plan-2', label: 'Run it', status: 'pending' },
];

describe('chatPlanSteps', () => {
  it('maps the result of both todo tools, in order', () => {
    expect(chatPlanSteps('todo_write', {}, { todos: TODOS })).toEqual(STEPS);
    expect(chatPlanSteps('todo_read', {}, { todos: TODOS })).toEqual(STEPS);
    expect(chatPlanSteps('todo_read', {}, { todos: [] })).toEqual([]);
  });

  it('prefers the stored list and falls back to the arguments of a write only', () => {
    expect(chatPlanSteps('todo_write', { todos: [] }, { todos: TODOS })).toEqual(STEPS);
    expect(chatPlanSteps('todo_write', { todos: TODOS }, {})).toEqual(STEPS);
    expect(chatPlanSteps('todo_read', { todos: TODOS }, {})).toBeNull();
  });

  it('gives no plan for another tool', () => {
    expect(chatPlanSteps('shell', { todos: TODOS }, { todos: TODOS })).toBeNull();
  });

  it.each([
    ['no list', undefined],
    ['a list that is text', '[{"content"'],
    ['an entry that is null', [TODOS[0], null]],
    ['an entry that is text', ['step']],
    ['an entry without a state', [TODOS[0], { content: 'Write' }]],
    ['an unknown state', [{ content: 'Write', status: 'blocked' }]],
    ['an empty text', [{ content: ' ', status: 'pending' }]],
    ['a text that is a number', [{ content: 1, status: 'pending' }]],
  ])('gives no plan, and never throws, for %s', (_name, todos) => {
    expect(chatPlanSteps('todo_write', { todos }, {})).toBeNull();
    expect(chatPlanSteps('todo_read', {}, { todos })).toBeNull();
  });
});
