/**
 * @module harness-projects/ui/helpers/address.spec
 * @description Table of the parts read from a projects page address.
 */
import { describe, expect, it } from 'vitest';
import { projectsAddress } from './address';

describe('projectsAddress', () => {
  it.each([
    ['/projects', { projectId: null, view: null, project: null }],
    ['/projects?project=p1', { projectId: null, view: null, project: 'p1' }],
    ['/projects?view=tasks&project=p2', { projectId: null, view: 'tasks', project: 'p2' }],
    ['/projects/p1', { projectId: 'p1', view: null, project: null }],
    ['/projects/p1?view=settings', { projectId: 'p1', view: 'settings', project: null }],
    ['https://host.local/projects/p%201?project=x&view=overview', { projectId: 'p 1', view: 'overview', project: 'x' }],
    ['/projects/p1/extra', { projectId: 'p1', view: null, project: null }],
    ['/home', { projectId: null, view: null, project: null }],
    ['', { projectId: null, view: null, project: null }],
  ])('%s -> %o', (url, expected) => {
    expect(projectsAddress(url)).toEqual(expected);
  });
});
