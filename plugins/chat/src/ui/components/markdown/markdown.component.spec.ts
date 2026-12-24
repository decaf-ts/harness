/**
 * @module harness-chat/ui/components/markdown/markdown.component.spec
 * @summary What {@link DcfHarnessChatMarkdownComponent} draws: blocks, links and the streaming caret.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessChatMarkdownComponent } from './markdown.component';
import { CHAT_MARKDOWN_FADE_MS } from './theme';

describe('DcfHarnessChatMarkdownComponent', () => {
  function mount(text: string, streaming = false) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessChatMarkdownComponent);
    fixture.componentRef.setInput('text', text);
    fixture.componentRef.setInput('streaming', streaming);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    const all = (selector: string) => Array.from(root.querySelectorAll<HTMLElement>(selector));
    const update = (next: string, isStreaming = true) => {
      fixture.componentRef.setInput('text', next);
      fixture.componentRef.setInput('streaming', isStreaming);
      fixture.detectChanges();
    };
    const fading = () => all('[data-slot="fade"]').map((e) => e.textContent);
    return { root, all, update, fading };
  }

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
    document.body.innerHTML = '';
  });

  it('C49 draws each block as its element', () => {
    const { all } = mount('## Title\n\n3. three\n4. four\n   - nested\n\n| h |\n| --- |\n| d |\n\n```ts\nconst a = 1;\n```');
    expect(all('h2').map((e) => e.textContent!.trim())).toEqual(['Title']);
    const list = all('ol')[0];
    expect(list.getAttribute('start')).toBe('3');
    expect(list.querySelector('li ul li')!.textContent!.trim()).toBe('nested');
    expect(all('th').map((e) => e.textContent!.trim())).toEqual(['h']);
    expect(all('td').map((e) => e.textContent!.trim())).toEqual(['d']);
    const figure = all('ngx-decaf-harness-chat-code-block figure')[0];
    expect(figure.getAttribute('data-language')).toBe('ts');
    expect(figure.querySelector('code')!.textContent).toBe('const a = 1;');
  });

  it('C50 draws an unsafe target as text and opens only http links in a new tab', () => {
    const unsafe = mount('[click](javascript:alert(1))');
    expect(unsafe.all('a')).toHaveLength(0);
    expect(unsafe.root.textContent).toContain('click');

    for (const href of ['http://a.test/x', 'https://a.test/x']) {
      const link = mount(`[out](${href})`).all('a')[0];
      expect(link.getAttribute('href')).toBe(href);
      expect(link.getAttribute('target')).toBe('_blank');
      expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    }

    const local = mount('[here](./file)').all('a')[0];
    expect(local.getAttribute('href')).toBe('./file');
    expect(local.hasAttribute('target')).toBe(false);

    const html = mount('<img src=x>');
    expect(html.root.textContent!.trim()).toBe('<img src=x>');
    expect(html.all('img')).toHaveLength(0);
  });

  it('C51 keeps an open fence as code and draws one caret on streaming text', () => {
    const open = mount('before\n\n```js\nconst a', true);
    expect(open.all('ngx-decaf-harness-chat-code-block code')[0].textContent).toBe('const a');
    expect(open.all('[data-slot="caret"]')).toHaveLength(0);

    for (const text of ['one\n\ntwo', '# head', '> quote', '- a\n- b\n  - c']) {
      expect(mount(text, true).all('[data-slot="caret"]')).toHaveLength(1);
    }
    expect(mount('done').all('[data-slot="caret"]')).toHaveLength(0);
  });

  describe('streaming fade', () => {
    /** Mounts a streaming text at a clock the test moves. */
    function stream(text: string) {
      const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
      const view = mount(text, true);
      return { ...view, at: (ms: number) => clock.mockReturnValue(1000 + ms) };
    }

    it('fades only the added text and keeps the element of the text shown before', () => {
      const { all, at, update, fading } = stream('one');
      expect(fading()).toEqual([]);
      const paragraph = all('p')[0];

      update('one two');
      expect(fading()).toEqual([' two']);
      const two = all('[data-slot="fade"]')[0];
      expect(two.classList.contains('motion-reduce:animate-none')).toBe(true);
      expect(two.className).toContain('dcfh-fade-in');
      expect(two.className).toContain(`${CHAT_MARKDOWN_FADE_MS}ms`);

      at(100);
      update('one two three');
      expect(fading()).toEqual([' two', ' three']);
      expect(all('[data-slot="fade"]')[0]).toBe(two);
      const three = all('[data-slot="fade"]')[1];

      at(250);
      update('one two three four');
      expect(fading()).toEqual([' three', ' four']);
      expect(all('[data-slot="fade"]')[0]).toBe(three);
      expect(all('p')[0]).toBe(paragraph);
      expect(paragraph.textContent).toBe('one two three four');
    });

    it('draws open bold as bold and keeps its elements when the marker closes', () => {
      const { root, all, update, fading } = stream('say');
      update('say **bol');
      const strong = all('strong')[0];
      const bol = all('strong [data-slot="fade"]')[0];
      expect(root.textContent!.trim()).toBe('say bol');

      update('say **bold** now');
      expect(all('strong')).toEqual([strong]);
      expect(all('strong [data-slot="fade"]')[0]).toBe(bol);
      expect(fading()).toEqual([' ', 'bol', 'd', ' now']);
    });

    it('never fades shown text again when Markdown closes a token', () => {
      for (const [open, closed, fresh] of [
        ['say **bol', 'say **bold** now', ['d', ' now']],
        ['say **bold', 'say **bold**', []],
        ['see [docs](https://a.te', 'see [docs](https://a.test) next', [' next']],
        ['foo**bar', 'foo**bar** ok', [' ok']],
        ['run `a*b', 'run `a*b` ok', [' ok']],
        ['a\n\n-', 'a\n\n- item', ['item']],
        ['| a | b |\n| --- | --', '| a | b |\n| --- | --- |\n| c', ['c']],
      ] as const) {
        const { at, update, fading } = stream('');
        update(open);
        at(300);
        update(closed);
        expect(fading()).toEqual(fresh);
      }

      const { all, update } = stream('see');
      update('see [docs](https://a.te');
      expect(all('a')).toHaveLength(0);
      update('see [docs](https://a.test)');
      expect(all('a')[0].getAttribute('href')).toBe('https://a.test');
      expect(all('a [data-slot="fade"]')).toHaveLength(0);
    });

    it('fades only the new block, and never fenced code', () => {
      const { at, update, fading } = stream('one');
      update('one\n\n- two');
      expect(fading()).toEqual(['two']);
      at(300);
      update('one\n\n- two\n\n```js\nconst a');
      expect(fading()).toEqual([]);
    });

    it('fades the first prose after an answer that opens with a fence', () => {
      const { update, fading } = stream('```js\nconst a');
      update('```js\nconst a = 1;\n```');
      update('```js\nconst a = 1;\n```\n\nfirst');
      expect(fading()).toEqual(['first']);
    });

    it('draws no fade for a replaced text, a finished one or one from history', () => {
      const { root, all, update, fading } = stream('one');
      update('one two');
      update('other text');
      expect(fading()).toEqual([]);
      update('other text **more');
      expect(fading()).toEqual([' ', 'more']);
      update('other text **more', false);
      expect(fading()).toEqual([]);
      expect(all('p span')).toHaveLength(0);
      expect(root.textContent!.trim()).toBe('other text **more');
      expect(mount('done').fading()).toEqual([]);
    });

    it('leaves the text content of the finished answer as it is and never cuts an emoji', () => {
      const source = '# Hi 😀\n\nA **bold** [link](https://a.test) and `code`, _em_.\n\n- a\n  - b\n\n| h | i |\n| --- | --- |\n| c | d |\n';
      const { root, update, fading } = stream('');
      for (let end = 1; end <= source.length; end += 1) {
        update(source.slice(0, end));
        expect(fading().some((text) => /^[\uDC00-\uDFFF]/.test(text!))).toBe(false);
      }
      const streamed = root.textContent;
      update(source, false);
      expect(root.textContent).toBe(streamed);
      expect(root.textContent).toBe(mount(source).root.textContent);
    });
  });
});
