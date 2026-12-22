/**
 * @module harness-browser/ui/helpers/inspect-picks.spec
 * @description The pick list behind the composer chip.
 */
import { describe, expect, it } from 'vitest';
import type { IBrowserSelectionItem } from '../../shared/protocol.js';
import { INSPECT_PICK_CAP, accumulatePicks, inspectReferenceText, pickRows, withoutPick } from './inspect-picks.js';

const item = (selector: string, text = 'Save'): IBrowserSelectionItem => ({
  selector,
  tag: 'button',
  text,
  html: '',
  rect: { x: 0, y: 0, width: 1, height: 1 },
  styles: {},
});

describe('inspect picks', () => {
  it('appends in click order, ignores a listed selector and starts over on another page', () => {
    const one = accumulatePicks(undefined, 'https://a.test/', item('#a'));
    const two = accumulatePicks(one, 'https://a.test/', item('#b'));
    expect(two.items.map((entry) => entry.selector)).toEqual(['#a', '#b']);
    expect(accumulatePicks(two, 'https://a.test/', item('#a')).items).toBe(two.items);
    expect(accumulatePicks(two, 'https://b.test/', item('#c')).items.map((e) => e.selector)).toEqual(['#c']);
  });

  it('stops at the cap', () => {
    let list = accumulatePicks(undefined, 'u', item('#0'));
    for (let index = 1; index < INSPECT_PICK_CAP; index += 1) list = accumulatePicks(list, 'u', item(`#${index}`));
    const full = accumulatePicks(list, 'u', item('#more'));
    expect(full.full).toBe(true);
    expect(full.items).toHaveLength(20);
  });

  it('drops one pick, and the list with its last one', () => {
    const list = { url: 'u', items: [item('#a'), item('#b')] };
    expect(withoutPick(list, 0)?.items.map((e) => e.selector)).toEqual(['#b']);
    expect(withoutPick({ url: 'u', items: [item('#a')] }, 0)).toBeNull();
  });

  it('writes the block the agent reads, with a fence longer than any backtick run', () => {
    expect(inspectReferenceText({ url: 'https://a.test/', items: [item('#a', 'two\n  lines')] })).toBe(
      '```text\nURL: https://a.test/\n1. button #a\n   Text: two lines\n```'
    );
    expect(inspectReferenceText({ url: 'u', items: [item('#a', '```x')] }).startsWith('````text\n')).toBe(true);
  });

  it('names a row by its text, else by tag and selector', () => {
    expect(pickRows({ url: 'u', items: [item('#a', '')] })).toEqual([
      { name: 'button · #a', code: 'button · #a', page: 'u' },
    ]);
  });
});
