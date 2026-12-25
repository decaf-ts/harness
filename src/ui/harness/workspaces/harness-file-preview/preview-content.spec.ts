import { describe, expect, it } from 'vitest';

import { jsonlRecords, markdownSegments } from './preview-content';

describe('file preview content', () => {
  it('keeps raw HTML apart from Markdown and leaves fences alone', () => {
    expect(markdownSegments('# t\n\n<p>a</p>\n\n```\n\n<b>\n```\n<http://x>')).toEqual([
      { markdown: '# t\n' },
      { html: '<p>a</p>' },
      { markdown: '\n```\n\n<b>\n```\n<http://x>' },
    ]);
  });

  it('reads the records', () => {
    expect(jsonlRecords('{"a":1}\n\nnope\n').map((record) => [record.number, record.invalid])).toEqual([[1, false], [3, true]]);
  });
});
