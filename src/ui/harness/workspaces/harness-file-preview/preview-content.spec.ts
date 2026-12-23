import { describe, expect, it } from 'vitest';
import { tokenizeChatMarkdownInline } from '@decaf-ts/harness-chat/shared';

import { headingSlug, jsonlRecords, markdownSegments, withImages } from './preview-content';

describe('file preview content', () => {
  it('keeps raw HTML apart from Markdown and leaves fences alone', () => {
    expect(markdownSegments('# t\n\n<p>a</p>\n\n```\n\n<b>\n```\n<http://x>')).toEqual([
      { markdown: '# t\n' },
      { html: '<p>a</p>' },
      { markdown: '\n```\n\n<b>\n```\n<http://x>' },
    ]);
  });

  it('reads images, heading anchors and records', () => {
    expect(withImages(tokenizeChatMarkdownInline('see ![logo](img/a.png)')).map((token) => token.type)).toEqual(['text', 'image']);
    expect(headingSlug('Using the API (v2)!')).toBe('using-the-api-v2');
    expect(jsonlRecords('{"a":1}\n\nnope\n').map((record) => [record.number, record.invalid])).toEqual([[1, false], [3, true]]);
  });
});
