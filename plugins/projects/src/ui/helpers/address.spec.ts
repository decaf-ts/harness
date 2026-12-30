/**
 * @module harness-projects/ui/helpers/address.spec
 * @description Table of the parts read from a projects page address.
 */
import { describe, expect, it } from 'vitest';
import { projectsAddress, projectsScreen } from './address';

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

describe('projectsScreen', () => {
  it.each([
    ['/projects', 'portfolio'],
    ['/projects?view=tasks', 'tasks'],
    ['/projects?view=attention&project=p1', 'attention'],
    ['/projects/p1', 'overview'],
    ['/projects/p1?view=overview', 'overview'],
    ['/projects/p1?view=tasks', 'project-tasks'],
    ['/projects/p1?view=settings', 'project-settings'],
  ])('the form of %s is %s', (url, expected) => {
    expect(projectsScreen(projectsAddress(url))).toBe(expected);
  });

  it('an unknown view is the default of its form', () => {
    expect(projectsScreen(projectsAddress('/projects?view=settings'))).toBe('portfolio');
    expect(projectsScreen(projectsAddress('/projects/p1?view=attention'))).toBe('overview');
  });
});
