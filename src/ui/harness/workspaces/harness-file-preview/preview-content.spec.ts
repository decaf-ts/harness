import { describe, expect, it } from 'vitest';

import { jsonlRecords, markdownSegments, withoutFrontMatter } from './preview-content';

describe('file preview content', () => {
  it('keeps raw HTML apart from Markdown and leaves fences alone', () => {
    expect(markdownSegments('# t\n\n<p>a</p>\n\n```\n\n<b>\n```\n<http://x>')).toEqual([
      { markdown: '# t\n' },
      { html: '<p>a</p>' },
      { markdown: '\n```\n\n<b>\n```\n<http://x>' },
    ]);
  });

  it('leaves out only a closed front matter on the first line', () => {
    expect(withoutFrontMatter('---\ntitle: a\n---\n# b')).toBe('# b');
    expect(withoutFrontMatter('\uFEFF---\r\ntitle: a\r\n---\r\n# b\r\n---\r\n')).toBe('# b\r\n---\r\n');
    expect(withoutFrontMatter('---\n---\ntext')).toBe('text');
    expect(withoutFrontMatter('---\na: b\n---')).toBe('');
    for (const kept of ['---\ntitle: a\n# b', '\n---\na: b\n---\n', '---\n\ntext\n\n---\nmore', 'x\n---\na\n---\n', '----\na\n---\n', '---']) {
      expect(withoutFrontMatter(kept)).toBe(kept);
    }
  });

  it('reads the records', () => {
    expect(jsonlRecords('{"a":1}\n\nnope\n').map((record) => [record.number, record.invalid])).toEqual([[1, false], [3, true]]);
  });
});
