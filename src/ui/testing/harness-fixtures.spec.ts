import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { boardView, createHarnessApi, taskView, workflowView } from './harness-fixtures';

describe('harness-fixtures (framework-agnostic core)', () => {
  it('does not import vitest or test-only Angular modules', () => {
    const source = readFileSync(join(process.cwd(), '../../src/ui/testing/harness-fixtures.ts'), 'utf8');
    const specifiers = [...source.matchAll(/^\s*import\b[^;]*?from\s+['"]([^'"]+)['"]/gm)].map((match) => match[1]);
    expect(specifiers.some((specifier) => specifier === 'vitest' || specifier.startsWith('@angular/core/testing'))).toBe(
      false
    );
    expect(source).not.toMatch(/^\s*import\s+['"]vitest['"]/m);
  });

  it('defaults to plain functions returning synchronous of() values', () => {
    const api = createHarnessApi();
    expect(api.board()).toBeDefined();
    expect(api.copyHierarchy).toBeTypeOf('function');
    expect(api.workflowRunEvents).not.toHaveProperty('mock');
    expect(api.workflowRunEvents).not.toHaveProperty('workflowRunStreamUrl');
    expect(api).not.toHaveProperty('streamWorkflowRun');
    expect(api).not.toHaveProperty('agenticRunStreamUrl');
  });

  it('wraps every default implementation with the supplied spy', () => {
    const wrapped: unknown[] = [];
    const api = createHarnessApi((implementation) => {
      wrapped.push(implementation);
      return implementation;
    });
    expect(wrapped).toHaveLength(Object.keys(api).length);
  });

  it('builders keep their defaults', () => {
    expect(boardView().columns).toEqual([]);
    expect(taskView({ id: 't', title: 'T', status: 'todo' }).priority).toBe('medium');
    expect(workflowView({ id: 'w', name: 'W' }).valid).toBe(true);
  });
});
