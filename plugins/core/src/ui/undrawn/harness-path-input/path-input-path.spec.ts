/**
 * @module harness-core/ui/undrawn/harness-path-input/path-input-path.spec
 * @summary Pure path rules of the harness path input. Titles carry the check id they prove.
 */
import { describe, expect, it } from 'vitest';

import {
  fencePath,
  isInsidePath,
  joinPath,
  normalizePath,
  openingPath,
  parentPath,
  pathSegments,
  writtenPath,
} from './path-input-path';

describe('path-input-path', () => {
  it.each([
    ['/srv//a/./b/', '/srv/a/b'],
    ['/w/../etc', '/etc'],
    ['/../..', '/'],
    ['docs/./wiki/', 'docs/wiki'],
    ['', ''],
  ])('normalizes %s to %s', (path, expected) => {
    expect(normalizePath(path)).toBe(expected);
  });

  it.each([
    ['/srv/', 'a', '/srv/a'],
    ['/', 'a', '/a'],
    ['/srv', 'a b', '/srv/a b'],
  ])('[C10] joins %s and %s with one slash', (folder, name, expected) => {
    expect(joinPath(folder, name)).toBe(expected);
  });

  it.each([
    ['/srv/a/b', '/srv/a'],
    ['/srv/a/b/', '/srv/a'],
    ['/srv', '/'],
    ['/', '/'],
    ['docs/wiki', 'docs'],
    ['docs', ''],
  ])('[C12] gives the parent of %s', (path, expected) => {
    expect(parentPath(path)).toBe(expected);
  });

  it.each([
    ['/w', '/w', true],
    ['/w/a', '/w/', true],
    ['/work', '/w', false],
    ['/w/../etc', '/w', false],
    ['/etc', '/', true],
  ])('[C14] tells whether %s is inside %s', (path, folder, expected) => {
    expect(isInsidePath(path, folder)).toBe(expected);
  });

  it.each([
    ['/etc', '/w', '/w'],
    ['/work', '/w', '/w'],
    ['/w/../etc', '/w', '/w'],
    ['../etc', '/w', '/w'],
    ['', '/w/', '/w'],
    ['docs', '/w', '/w/docs'],
    ['/w/docs/', '/w', '/w/docs'],
    ['/etc', undefined, '/etc'],
    ['', '  ', ''],
  ])('[C14] keeps %s inside %s', (path, startDir, expected) => {
    expect(fencePath(path, startDir)).toBe(expected);
  });

  it.each([
    [' /srv/a ', 'folder', undefined, '/srv/a'],
    ['', 'folder', '/w', '/w'],
    ['', 'file', '/w', '/w'],
    ['', 'file', undefined, ''],
    ['/projeto/docs/leia.md', 'folder', undefined, '/projeto/docs/leia.md'],
    ['/projeto/docs/leia.md', 'file', undefined, '/projeto/docs'],
    ['/leia.md', 'file', undefined, '/'],
    ['/projeto/docs/', 'file', undefined, '/projeto/docs/'],
    ['docs/leia.md', 'file', '/w', '/w/docs'],
    ['leia.md', 'file', '/w', '/w'],
    ['/w', 'file', '/w', '/w'],
    ['/etc/hosts', 'file', '/w', '/w'],
    ['leia.md', 'file', undefined, ''],
  ] as const)('[C4] opens %s for a %s with startDir %s', (value, target, startDir, expected) => {
    expect(openingPath(value, target, startDir)).toBe(expected);
  });

  it.each([
    ['/w/docs/wiki', 'relative', '/w', 'docs/wiki'],
    ['/w', 'relative', '/w/', ''],
    ['/etc', 'relative', '/', 'etc'],
    ['/w/docs/wiki', 'absolute', '/w', '/w/docs/wiki'],
    ['/w/docs', 'relative', undefined, '/w/docs'],
    ['/work/a', 'relative', '/w', '/work/a'],
  ] as const)('[C22] writes %s as %s to %s', (path, pickMode, startDir, expected) => {
    expect(writtenPath(path, pickMode, startDir)).toBe(expected);
  });

  it('[C15] gives one segment per level and marks the ones above startDir', () => {
    expect(pathSegments('/srv/a/b')).toEqual([
      { name: '/', path: '/', inside: true },
      { name: 'srv', path: '/srv', inside: true },
      { name: 'a', path: '/srv/a', inside: true },
      { name: 'b', path: '/srv/a/b', inside: true },
    ]);
    expect(pathSegments('/srv/a/b', '/srv/a').map(({ inside }) => inside)).toEqual([false, false, true, true]);
    expect(pathSegments('docs/wiki').map(({ path }) => path)).toEqual(['docs', 'docs/wiki']);
    expect(pathSegments('/').map(({ path }) => path)).toEqual(['/']);
    expect(pathSegments('')).toEqual([]);
  });
});
