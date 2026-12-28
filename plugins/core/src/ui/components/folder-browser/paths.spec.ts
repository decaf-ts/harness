import { describe, expect, it } from 'vitest';
import { childFolder, folderRoot, folderSteps, isRootFolder, parentFolder } from './paths';

describe('folder paths', () => {
  it('knows the root of each kind of path', () => {
    expect(folderRoot('/home/ana')).toBe('/');
    expect(folderRoot('C:\\Users\\Ana')).toBe('C:\\');
    expect(folderRoot('C:')).toBe('C:\\');
    expect(folderRoot('D:/work')).toBe('D:\\');
    expect(folderRoot('\\\\server\\share\\docs')).toBe('\\\\server\\share\\');
    expect(folderRoot('docs/ai')).toBe('');
  });

  it('goes up to the root and stops there', () => {
    expect(parentFolder('/home/ana/')).toBe('/home');
    expect(parentFolder('/home')).toBe('/');
    expect(parentFolder('C:\\Users\\Ana')).toBe('C:\\Users');
    expect(parentFolder('C:\\Users')).toBe('C:\\');
    expect(parentFolder('\\\\server\\share\\docs')).toBe('\\\\server\\share\\');
    for (const root of ['/', 'C:\\', 'C:', '\\\\server\\share', '\\\\server\\share\\', '']) {
      expect(isRootFolder(root), root).toBe(true);
      expect(parentFolder(root), root).toBeNull();
    }
    expect(parentFolder('docs/ai')).toBeNull();
  });

  it('goes into a folder with the separator of the path', () => {
    expect(childFolder('/', 'home')).toBe('/home');
    expect(childFolder('/home', 'a\\b')).toBe('/home/a\\b');
    expect(childFolder('C:\\', 'Users')).toBe('C:\\Users');
    expect(childFolder('\\\\server\\share', 'docs')).toBe('\\\\server\\share\\docs');
  });

  it('gives the steps to a folder, from the home of the server when it is inside it', () => {
    const labels = (path: string, home: string | null): string[] => folderSteps(path, home).map((step) => step.label);
    expect(labels('/home/ana/loja', '/home/ana')).toEqual(['~', 'loja']);
    expect(labels('/home/anabela', '/home/ana')).toEqual(['/', 'home', 'anabela']);
    expect(labels('C:\\Users\\Ana Maria\\loja', 'C:\\Users\\Ana Maria')).toEqual(['~', 'loja']);
    expect(labels('D:\\work', 'C:\\Users\\Ana Maria')).toEqual(['D:\\', 'work']);
    expect(folderSteps('\\\\server\\share\\docs', null)).toEqual([
      { label: '\\\\server\\share\\', path: '\\\\server\\share\\' },
      { label: 'docs', path: '\\\\server\\share\\docs' },
    ]);
    expect(labels('', null)).toEqual([]);
  });
});
