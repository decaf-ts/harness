/**
 * @module harness-chat/ui/components/markdown/markdown.component.spec
 * @summary What {@link DcfHarnessChatMarkdownComponent} draws: blocks, links and the streaming caret.
 */
import { TestBed } from '@angular/core/testing';
import { TranslateModule } from '@ngx-translate/core';
import { afterEach, describe, expect, it } from 'vitest';
import { DcfHarnessChatMarkdownComponent } from './markdown.component';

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
    return { root, all };
  }

  afterEach(() => {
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
});
