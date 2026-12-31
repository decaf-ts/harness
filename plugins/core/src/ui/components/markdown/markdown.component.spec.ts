/**
 * @module harness-core/ui/components/markdown/markdown.component.spec
 * @summary What {@link DcfHarnessMarkdownComponent} draws: blocks, links and the streaming caret.
 */
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import axe from 'axe-core';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessMarkdownComponent } from './markdown.component';
import { parseMarkdown } from './parse';
import { MARKDOWN_FADE_MS, harnessMarkdownTheme } from './theme';

/** Draws the code blocks and the images its own way. */
@Component({
  selector: 'app-markdown-host',
  imports: [DcfHarnessMarkdownComponent],
  template: `<ng-template #code let-node><b data-testid="code">{{ node.lang }}|{{ node.value }}</b></ng-template>
    <ng-template #image let-node><i data-testid="image">{{ node.alt }}|{{ node.url }}</i></ng-template>
    <ngx-decaf-harness-markdown [text]="text" [codeTemplate]="code" [imageTemplate]="image" />`,
})
class MarkdownHostComponent {
  readonly text = '```ts\nx\n```\n\nsee [![logo](a.png)](./d)';
}

describe('DcfHarnessMarkdownComponent', () => {
  function mount(text: string, streaming = false, linkHandler?: ((url: string) => boolean) | null) {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessMarkdownComponent);
    fixture.componentRef.setInput('text', text);
    fixture.componentRef.setInput('streaming', streaming);
    if (linkHandler !== undefined) fixture.componentRef.setInput('linkHandler', linkHandler);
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
    const code = all('pre code')[0];
    expect(code.getAttribute('data-lang')).toBe('ts');
    expect(code.textContent).toBe('const a = 1;');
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
    expect(open.all('pre code')[0].textContent).toBe('const a');
    expect(open.all('[data-slot="caret"]')).toHaveLength(0);

    for (const text of ['one\n\ntwo', '# head', '> quote', '- a\n- b\n  - c']) {
      expect(mount(text, true).all('[data-slot="caret"]')).toHaveLength(1);
    }
    expect(mount('done').all('[data-slot="caret"]')).toHaveLength(0);
  });

  it('draws the syntax inside other syntax, and what GitHub draws', () => {
    const html = (text: string, streaming = false) => {
      const root = mount(text, streaming).root.querySelector('[data-slot="root"]')!.cloneNode(true) as HTMLElement;
      root.querySelectorAll('*').forEach((element) => element.getAttributeNames().forEach((name) => !['href', 'title'].includes(name) && element.removeAttribute(name)));
      root.querySelectorAll('span').forEach((element) => element.remove());
      return root.innerHTML.replace(/<!--.*?-->/gs, '').trim();
    };
    for (const [source, expected] of [
      ['[w](https://a.test/x_(y))', '<p><a href="https://a.test/x_(y)">w</a></p>'],
      ['in [0, 1) with **bold** and [docs](./d)', '<p>in [0, 1) with <strong>bold</strong> and <a href="./d">docs</a></p>'],
      ['**see [docs](./d) here**', '<p><strong>see <a href="./d">docs</a> here</strong></p>'],
      ['[**bold**](./d)', '<p><a href="./d"><strong>bold</strong></a></p>'],
      ['***both***', '<p><em><strong>both</strong></em></p>'],
      ['2 * 3 * 4', '<p>2 * 3 * 4</p>'],
      ['\\*literal\\*', '<p>*literal*</p>'],
      ['snake_case_name', '<p>snake_case_name</p>'],
      ['~~gone~~', '<p><del>gone</del></p>'],
      ['a https://a.test/x b', '<p>a <a href="https://a.test/x">https://a.test/x</a> b</p>'],
      ['`` a ` b ``', '<p><code>a ` b</code></p>'],
      ['one\\\ntwo', '<p>one<br>two</p>'],
      ['[t](https://a.test "Title")', '<p><a href="https://a.test" title="Title">t</a></p>'],
      ['> - a\n> - b', '<blockquote><ul><li>a</li><li>b</li></ul></blockquote>'],
      ['- a\n\n  b', '<ul><li><p>a</p><p>b</p></li></ul>'],
      ['| h |\n| - |\n| `a \\| b` |', '<div><table><thead><tr><th>h</th></tr></thead><tbody><tr><td><code>a | b</code></td></tr></tbody></table></div>'],
      ['![logo](https://a.test/a.png)', '<p><a href="https://a.test/a.png">logo</a></p>'],
      ['[click](javascript:alert(1))', '<p>click</p>'],
    ]) {
      expect(html(source), source).toBe(expected);
      expect(html(`${source}\n\n`, true), source).toBe(expected);
    }
  });

  it('lets the host draw code and images, also inside a link', () => {
    TestBed.configureTestingModule({ imports: [MarkdownHostComponent, TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(MarkdownHostComponent);
    fixture.detectChanges();
    const root = fixture.nativeElement as HTMLElement;
    expect(root.querySelector('[data-testid="code"]')!.textContent).toBe('ts|x');
    expect(root.querySelector('a[href="./d"] [data-testid="image"]')!.textContent).toBe('logo|a.png');
  });

  it('draws an image inside a link as its description, with no link inside the link', () => {
    const { all } = mount('[![logo](a.png)](./d) [![](b.png)](./e) ![alone](c.png)');
    expect(all('a').map((link) => [link.getAttribute('href'), link.textContent])).toEqual([['./d', 'logo'], ['./e', 'b.png'], ['c.png', 'alone']]);
    expect(all('a a, img')).toHaveLength(0);
  });

  it('draws given blocks, headings down to the asked level and their anchors', () => {
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessMarkdownComponent);
    fixture.componentRef.setInput('blocks', parseMarkdown('# One `x`\n\n#### Four\n\n###### Six'));
    fixture.detectChanges();
    const drawn = () => Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('[data-level]')).map((e) => [e.tagName, e.getAttribute('data-level'), e.getAttribute('data-slug')]);
    expect(drawn()).toEqual([['H1', '1', null], ['H3', '4', null], ['H3', '6', null]]);
    fixture.componentRef.setInput('headingLevels', 5);
    fixture.componentRef.setInput('anchors', true);
    fixture.detectChanges();
    expect(drawn()).toEqual([['H1', '1', 'one-x'], ['H4', '4', 'four'], ['H5', '6', 'six']]);
  });

  it('puts every slot of the theme on screen and takes the one of the caller', () => {
    const { all } = mount(
      '# a\n\n## b\n\n### c\n\ntext **s** *e* ~~d~~ `i` [l](./d)\n\n> q\n\n> q\n>\n> - r\n\n- u\n  1. n\n\n| h |\n| - |\n| d |\n\n```\nx\n```\n\n---\n\nend',
      true
    );
    const unseen = Object.entries(harnessMarkdownTheme).filter(
      ([, classes]) => !all('*').some((element) => classes.split(' ').every((name) => element.classList.contains(name)))
    );
    // One text, so nothing fades; the levels under 3 are drawn as 3, with the same classes.
    expect(unseen.map(([slot]) => slot)).toEqual(['fade']);
    expect(all('blockquote').map((quote) => quote.classList.contains('[&>:first-child]:mt-0'))).toEqual([false, true]);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [TranslateModule.forRoot()] });
    const fixture = TestBed.createComponent(DcfHarnessMarkdownComponent);
    fixture.componentRef.setInput('text', 'one **two**');
    fixture.componentRef.setInput('theme', { strong: 'font-mine' });
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('strong')!.className).toBe('font-mine');
    expect(element.querySelector('p')!.classList).toContain('my-2');
  });

  it('draws the caret after the last text, wherever it is', () => {
    for (const [text, parent] of [
      ['one', 'P'],
      ['> one\n>\n> - two', 'LI'],
      ['- a\n\n- b', 'P'],
      ['# head', 'H1'],
    ]) {
      const carets = mount(text, true).all('[data-slot="caret"]');
      expect(carets.map((caret) => [caret.parentElement!.tagName, caret.nextElementSibling])).toEqual([[parent, null]]);
    }
    expect(mount('| a |\n| - |\n| b |', true).all('[data-slot="caret"]')).toHaveLength(0);
  });

  it('draws a hostile source without overflowing', () => {
    const quotes = mount('> '.repeat(5000) + 'end');
    expect(quotes.all('blockquote').length).toBeLessThanOrEqual(40);
    expect(quotes.root.textContent).toContain('end');
    const lists = mount(Array.from({ length: 100 }, (_, index) => `${'  '.repeat(index)}- l${index}`).join('\n'));
    expect(lists.all('li').length).toBeLessThanOrEqual(20);
    expect(lists.root.textContent).toContain('l99');
  });

  it('has no accessibility violation', async () => {
    const { root } = mount('# a\n\ntext [l](./d) `i`\n\n- u\n  - n\n\n| h |\n| - |\n| d |\n\n```ts\nx\n```');
    document.body.append(root);
    const { violations } = await axe.run(root, { runOnly: ['wcag2a', 'wcag2aa'] });
    expect(violations.map(({ id }) => id)).toEqual([]);
  });

  it('asks an optional link handler about a pressed link and stops the browser when it takes it', () => {
    const seen: string[] = [];
    const handler = vi.fn((url: string) => {
      seen.push(url);
      return url.startsWith('/workspace/');
    });
    const { all } = mount('[web](https://a.test/x) and [file](/workspace/a.ts)', false, handler);
    const [web, file] = all('a');
    const webClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    web.dispatchEvent(webClick);
    expect(webClick.defaultPrevented).toBe(false);
    const fileClick = new MouseEvent('click', { bubbles: true, cancelable: true });
    file.dispatchEvent(fileClick);
    expect(fileClick.defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledTimes(2);
    expect(seen).toEqual(['https://a.test/x', '/workspace/a.ts']);
  });

  it('asks the link handler on Enter too and leaves the native link when there is none', () => {
    const handler = vi.fn(() => true);
    const taken = mount('[file](/workspace/a.ts)', false, handler);
    const key = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    taken.all('a')[0].dispatchEvent(key);
    expect(key.defaultPrevented).toBe(true);
    expect(handler).toHaveBeenCalledExactlyOnceWith('/workspace/a.ts');

    const plain = mount('[file](/workspace/a.ts)');
    expect(plain.all('a')[0].getAttribute('href')).toBe('/workspace/a.ts');
    const native = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true });
    plain.all('a')[0].dispatchEvent(native);
    expect(native.defaultPrevented).toBe(false);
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
      expect(two.className).toContain('dcf-fade-in');
      expect(two.className).toContain(`${MARKDOWN_FADE_MS}ms`);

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
