import { describe, expect, it } from 'vitest';

import { frontMatterFields, jsonlRecords, markdownSegments, splitFrontMatter } from './preview-content';

describe('file preview content', () => {
  it('keeps raw HTML apart from Markdown and leaves fences alone', () => {
    expect(markdownSegments('# t\n\n<p>a</p>\n\n```\n\n<b>\n```\n<http://x>')).toEqual([
      { markdown: '# t\n' },
      { html: '<p>a</p>' },
      { markdown: '\n```\n\n<b>\n```\n<http://x>' },
    ]);
  });

  it('splits only a closed front matter on the first line, closed by --- or ...', () => {
    expect(splitFrontMatter('---\ntitle: a\n---\n# b')).toEqual({ source: 'title: a', body: '# b' });
    expect(splitFrontMatter('\uFEFF---\r\ntitle: a\r\n...\r\n# b\r\n---\r\n')).toEqual({
      source: 'title: a',
      body: '# b\r\n---\r\n',
    });
    expect(splitFrontMatter('---\n---\ntext')).toEqual({ source: '', body: 'text' });
    expect(splitFrontMatter('---\na: b\n---')).toEqual({ source: 'a: b', body: '' });
    for (const kept of [
      '---\ntitle: a\n# b',
      '\n---\na: b\n---\n',
      '---\n\ntext\n\n---\nmore',
      'x\n---\na\n---\n',
      '----\na\n---\n',
      '---',
    ]) {
      expect(splitFrontMatter(kept)).toBeUndefined();
    }
  });

  it('reads top-level mapping fields and keeps nested values and lists authored', () => {
    expect(frontMatterFields('title: a\ntags: [x, y]\nmeta:\n  owner: me\n  list:\n    - one\n    - two')).toEqual([
      { key: 'title', value: 'a', block: false },
      { key: 'tags', value: '[x, y]', block: true },
      { key: 'meta', value: 'owner: me\nlist:\n  - one\n  - two', block: true },
    ]);
  });

  it('resolves quoted, plain multi-line and block scalars, and drops comments', () => {
    expect(
      frontMatterFields(
        'name: "my skill"\ndescription: \'It\'\'s fine\'\nsummary: >-\n  first line\n  second line\nnotes: |\n  one\n  two\nplain: a long\n  continued line\nempty: # none'
      )
    ).toEqual([
      { key: 'name', value: 'my skill', block: false },
      { key: 'description', value: "It's fine", block: false },
      { key: 'summary', value: 'first line second line', block: false },
      { key: 'notes', value: 'one\ntwo', block: false },
      { key: 'plain', value: 'a long continued line', block: false },
      { key: 'empty', value: '', block: false },
    ]);
  });

  it('answers undefined for a document that is not a top-level mapping, and nothing for an empty one', () => {
    for (const source of [
      'This file is a note.\n\nLong real text.',
      '# Slide 1\ntext one',
      'title:foo',
      '"unclosed: x',
      'a: "unclosed',
      '- one\n- two',
    ]) {
      expect(frontMatterFields(source), source).toBeUndefined();
    }
    expect(frontMatterFields('')).toEqual([]);
    expect(frontMatterFields('# only a comment')).toEqual([]);
  });

  it('reads the records', () => {
    expect(jsonlRecords('{"a":1}\n\nnope\n').map((record) => [record.number, record.invalid])).toEqual([[1, false], [3, true]]);
  });
});
