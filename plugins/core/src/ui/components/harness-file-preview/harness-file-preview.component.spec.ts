/**
 * @module harness-core/ui/components/harness-file-preview/harness-file-preview.component.spec
 * @summary Unit and contract coverage for {@link HarnessFilePreviewComponent}: the kind
 * classification, the markdown subset and safe-link policy, the four rendering modes, the
 * spinner loading state, the `theme.ts` slots, the `IDecafComponent` surface, the dark
 * palette reaction and the component README contract.
 */
import { Component, ElementRef, input, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';

import { vi } from 'vitest';
import { NgxMediaService } from '@decaf-ts/for-angular';
import { HARNESS_MERMAID_RENDERER } from './mermaid-renderer.token';
import { HarnessFilePreviewComponent, filePreviewKind } from './harness-file-preview.component';
import { type HarnessFilePreviewKind } from './theme';
import { createTranslateStub, expectNoAxeViolations, harnessRoot, mountHarness } from '@harness/testing/harness-ui-testing';
import { harnessFilePreviewTheme } from './theme';

const UNSAFE_HREFS = [
  '//evil.example',
  '/\\evil.example',
  '\\evil.example',
  '\\\\evil.example',
  'https://\\evil.example',
  'javascript:alert',
  'data:text/html,hello',
] as const;

const SAFE_HREFS = [
  '/local',
  './',
  '../',
  './foo.md',
  '../docs/guide.md',
  'foo.md',
  'docs/guide.md',
  'https://example.com',
  'mailto:user@example.com',
  '#anchor',
] as const;

const ALL_BLOCKS = [
  '# Level one',
  '## Level two',
  '### Level three',
  '#### Level four',
  '##### Level five',
  '###### Level six',
  '---',
  '> Quoted guidance',
  '- unordered item',
  '1. ordered item',
  '```ts',
  'const answer = 42;',
  '```',
  '| Name | Value |\n| --- | --- |\n| one | two |',
  'Paragraph with [docs](/local) and `inline` text.',
].join('\n\n');

let mediaDark: WritableSignal<boolean>;

function providers(): Array<{ provide: unknown; useValue: unknown }> {
  mediaDark = signal(false);
  return [
    { provide: TranslateService, useValue: createTranslateStub() },
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: mediaDark,
        toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
          host.nativeElement.classList.toggle(name, enabled),
      },
    },
  ];
}

function expectSlotRendered(fixture: ComponentFixture<HarnessFilePreviewComponent>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

@Component({ selector: 'app-mermaid-stub', template: '<svg data-testid="mermaid-stub">{{ code() }}</svg>' })
class MermaidStubComponent {
  readonly code = input('');
}

describe('HarnessFilePreviewComponent mermaid renderer', () => {
  const MARKDOWN = '```mermaid\ngraph TD; A-->B\n```';
  const CODE = 'graph TD; A-->B';

  afterEach(() => TestBed.resetTestingModule());

  async function preview(loader?: () => Promise<unknown>): Promise<HTMLElement> {
    TestBed.configureTestingModule({
      imports: [HarnessFilePreviewComponent],
      providers: [...providers(), ...(loader ? [{ provide: HARNESS_MERMAID_RENDERER, useValue: loader }] : [])],
    });
    const fixture = mountHarness(HarnessFilePreviewComponent, { kind: 'markdown', text: MARKDOWN });
    await fixture.whenStable();
    fixture.detectChanges();
    return harnessRoot(fixture);
  }

  it('GU8: draws a mermaid block with the provided component and its code', async () => {
    const root = await preview(async () => MermaidStubComponent);
    expect(root.querySelector('[data-testid="mermaid-stub"]')?.textContent?.trim()).toBe(CODE);
    expect(root.querySelector('[data-testid="harness-file-preview-pre"]')).toBeNull();
  });

  it('GU9: shows the code of the block with no renderer', async () => {
    const root = await preview();
    expect(root.querySelector('[data-testid="harness-file-preview-pre"] code')?.textContent).toBe(CODE);
  });

  it('GU9: shows the code of the block when the renderer fails to load', async () => {
    const root = await preview(() => Promise.reject(new Error('offline')));
    expect(root.querySelector('[data-testid="harness-file-preview-pre"] code')?.textContent).toBe(CODE);
  });
});

describe('HarnessFilePreviewComponent preview classification', () => {
  it('classifies raster images, markdown and code, and renders SVG as code instead of an image', () => {
    expect(filePreviewKind('assets/image.png')).toBe('image');
    expect(filePreviewKind('assets/photo.JPEG')).toBe('image');
    expect(filePreviewKind('README.md')).toBe('markdown');
    expect(filePreviewKind('src/app.ts')).toBe('code');
    expect(filePreviewKind('assets/logo.svg')).toBe('code');
    expect(filePreviewKind('settings.env')).toBe('text');
    expect(filePreviewKind('notes.txt')).toBe('text');
  });
});

describe('HarnessFilePreviewComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HarnessFilePreviewComponent],
      providers: providers(),
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function render(inputs: {
    kind?: HarnessFilePreviewKind;
    text?: string;
    path?: string;
    imageUrl?: string | null;
    className?: string;
  }): ComponentFixture<HarnessFilePreviewComponent> {
    return mountHarness(HarnessFilePreviewComponent, inputs);
  }

  describe('markdown link sanitizer (SAA-4567 A3)', () => {
    it.each(UNSAFE_HREFS)('leaves the unsafe link [link](%s) as text and renders no anchor', (href) => {
      const markdown = `[link](${href})`;
      const fixture = render({ kind: 'markdown', text: markdown });
      const root = harnessRoot(fixture);

      expect(root.querySelectorAll('a')).toHaveLength(0);
      expect(root.textContent?.replace(/\s+/g, ' ').trim()).toBe('link');
    });

    it.each(SAFE_HREFS)('renders a safe anchor for %s with the expected target and rel', (href) => {
      const fixture = render({ kind: 'markdown', text: `[link](${href})` });
      const anchors = harnessRoot(fixture).querySelectorAll('a');
      const external = /^https?:\/\//i.test(href);

      expect(anchors).toHaveLength(1);
      expect(anchors[0].getAttribute('href')).toBe(href);
      expect(anchors[0].textContent?.replace(/\s+/g, ' ').trim()).toBe('link');
      expect(anchors[0].getAttribute('target')).toBe(external ? '_blank' : null);
      expect(anchors[0].getAttribute('rel')).toBe(external ? 'noopener noreferrer' : null);
    });

    it('renders only the safe link when safe and unsafe links share a markdown document', () => {
      const fixture = render({
        kind: 'markdown',
        text: '[safe](/local) and [unsafe](//evil.example) and [data](data:text/html,hello)',
      });
      const root = harnessRoot(fixture);
      const anchors = Array.from(root.querySelectorAll('a'));

      expect(anchors).toHaveLength(1);
      expect(anchors[0].getAttribute('href')).toBe('/local');
      expect(root.textContent).toContain('unsafe');
      expect(root.textContent).toContain('data');
      expect(root.textContent).not.toContain('](data:');
    });
  });

  describe('rendering modes', () => {
    it('renders markdown blocks from the text input', () => {
      const fixture = render({
        kind: 'markdown',
        text: '# Heading\n\nBody with **bold** text.',
      });
      const root = harnessRoot(fixture);

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Heading');
      expect(root.querySelector('strong')?.textContent).toBe('bold');
      expect(root.querySelector('[data-testid="harness-file-preview-surface"]')?.getAttribute('data-preview-kind')).toBe('markdown');
    });

    it('reads the markdown the old parser drew wrong', () => {
      const fixture = render({
        kind: 'markdown',
        text: 'in [0, 1) with **see [docs](./d_(x)) here**, ~~gone~~, 2 * 3 * 4 and snake_case_name\n\n> - a\n> - b\n\n| `a \\| b` |\n| --- |\n\n<p>raw <b>html</b></p>\n\nlast',
      });
      const root = harnessRoot(fixture).querySelector('[data-testid="harness-file-preview-markdown"]')!;

      expect(root.querySelector('p')!.textContent).toBe('in [0, 1) with see docs here, gone, 2 * 3 * 4 and snake_case_name');
      expect(root.querySelector('strong a')!.getAttribute('href')).toBe('./d_(x)');
      expect(root.querySelectorAll('blockquote li')).toHaveLength(2);
      expect(root.querySelector('th code')!.textContent).toBe('a | b');
      expect(root.querySelector('p b')!.textContent).toBe('html');
    });

    it('loads the relative images once, also inside a link, and shows the description of the others', async () => {
      const resolveImage = vi.fn(async (source: string) => (source === 'lost.png' ? null : `blob:${source}`));
      const fixture = mountHarness(HarnessFilePreviewComponent, {
        kind: 'markdown',
        text: '[![logo](img/a.png)](./d) ![web](https://a.test/b.png) ![lost](lost.png) ![bad](data:image/png,x)\n\n<p><img src="c.png"></p>',
        resolveImage,
      });
      await fixture.whenStable();
      fixture.detectChanges();
      const root = harnessRoot(fixture);

      expect(resolveImage.mock.calls.flat().sort()).toEqual(['c.png', 'img/a.png', 'lost.png']);
      expect(root.querySelector('a[href="./d"] img')!.getAttribute('src')).toBe('blob:img/a.png');
      expect(Array.from(root.querySelectorAll('img')).map((image) => image.getAttribute('src'))).toContain('https://a.test/b.png');
      expect(root.textContent).toContain('lost bad');
    });

    it('offers the headings in a menu button right after the document title instead of a contents box', async () => {
      const root = harnessRoot(render({ kind: 'markdown', text: '# The `API` (v2)\n\n## [Use](./d)\n\n<p>x</p>\n\n#### Deep' }));
      expect(root.querySelector('[data-testid="harness-file-preview-toc"]')).toBeNull();
      expect(root.querySelector('details')).toBeNull();
      const title = root.querySelector('[data-testid="harness-file-preview-title"]')!;
      expect(title.querySelector('h1')?.textContent?.trim()).toBe('The API (v2)');
      const toggle = title.querySelector<HTMLElement>('[data-testid="harness-file-preview-toc-toggle"]')!;
      expect(toggle).toBeTruthy();
      expect(toggle.querySelector('button')?.getAttribute('aria-label')).toBe('harness.workspaces.preview.contents');
      expect(toggle.hasAttribute('title')).toBe(false);
      expect(toggle.querySelector('button')?.hasAttribute('title')).toBe(false);
      const navButton = toggle.querySelector('button')!;
      const controls = navButton.getAttribute('aria-controls')!;
      expect(controls).toMatch(/-nav$/);
      expect(toggle.hasAttribute('aria-controls')).toBe(false);
      expect(navButton.getAttribute('aria-haspopup')).toBe('menu');
      expect(navButton.getAttribute('aria-expanded')).toBe('false');
      expect(Array.from(root.querySelectorAll('[data-slug]')).map((title) => [title.tagName, title.getAttribute('data-slug')])).toEqual([
        ['H1', 'the-api-v2'],
        ['H2', 'use'],
        ['H4', 'deep'],
      ]);
      (toggle.querySelector('button') ?? toggle).click();
      await new Promise((resolve) => setTimeout(resolve));
      expect(navButton.getAttribute('aria-expanded')).toBe('true');
      expect(document.getElementById(controls)).not.toBeNull();
      const rows = ['heading-0', 'heading-1', 'heading-2'].map((id) =>
        document.querySelector<HTMLElement>(`[data-testid="harness-file-preview-nav-${id}"]`)
      );
      expect(rows.map((row) => row?.textContent?.trim())).toEqual(['The API (v2)', 'Use', 'Deep']);
      expect(rows[0]?.style.paddingInlineStart ?? '').toBe('');
      expect(rows[1]?.style.paddingInlineStart).toBe('calc(1.25rem)');
      expect(rows[2]?.style.paddingInlineStart).toBe('calc(2.75rem)');
      const scroll = vi.fn();
      root.querySelector<HTMLElement>('[data-slug="deep"]')!.scrollIntoView = scroll;
      rows[2]!.click();
      await new Promise((resolve) => setTimeout(resolve));
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'smooth' });
      expect(scroll.mock.contexts[0]).toBe(root.querySelector('[data-slug="deep"]'));
    });

    it('puts the navigation button at the top of the content when there is no title, and hides it without headings', async () => {
      const untitled = harnessRoot(render({ kind: 'markdown', text: 'Intro paragraph\n\n## Section\n\nText' }));
      expect(untitled.querySelector('[data-testid="harness-file-preview-title"]')).toBeNull();
      const row = untitled.querySelector('[data-testid="harness-file-preview-nav-row"]')!;
      const toggle = row.querySelector('[data-testid="harness-file-preview-toc-toggle"]')!;
      expect(toggle).toBeTruthy();
      const markdown = untitled.querySelector('[data-testid="harness-file-preview-markdown"]')!;
      const children = Array.from(markdown.children);
      expect(children.indexOf(row)).toBeLessThan(children.findIndex((child) => child.tagName.toLowerCase().includes('markdown')));
      const plain = harnessRoot(render({ kind: 'markdown', text: 'Only prose, no headings at all.' }));
      expect(plain.querySelector('[data-testid="harness-file-preview-toc-toggle"]')).toBeNull();
      expect(plain.querySelector('[data-testid="harness-file-preview-nav-row"]')).toBeNull();
    });

    it('draws a front matter closed with ... as fields above the whole body', () => {
      const root = harnessRoot(
        render({
          kind: 'markdown',
          text: '---\ntitle: a\n...\n# Body\n\nreal text\n\n---\n\nafter',
        })
      );
      const box = root.querySelector('[data-testid="harness-file-preview-frontmatter"]')!;
      expect(box.querySelector('dt')?.textContent).toBe('title');
      expect(box.querySelector('dd')?.textContent).toBe('a');
      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Body');
      expect(root.querySelector('hr')).not.toBeNull();
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('real text');
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('after');
    });

    it('draws prose between two rules as written, keeping it on screen', () => {
      const root = harnessRoot(
        render({
          kind: 'markdown',
          text: '---\nThis file is a note.\n\nLong real text.\n\n---\nafter',
        })
      );
      const box = root.querySelector('[data-testid="harness-file-preview-frontmatter"]')!;
      expect(box.querySelector('dl')).toBeNull();
      expect(box.querySelector('pre')?.textContent).toBe('This file is a note.\n\nLong real text.\n');
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('after');
    });

    it('keeps the first slide as written and draws the rest of the slides', () => {
      const root = harnessRoot(
        render({
          kind: 'markdown',
          text: '---\n# Slide 1\ntext one\n---\n# Slide 2\ntext two',
        })
      );
      const box = root.querySelector('[data-testid="harness-file-preview-frontmatter"]')!;
      expect(box.querySelector('pre')?.textContent).toBe('# Slide 1\ntext one');
      expect(Array.from(root.querySelectorAll('h1')).map((heading) => heading.textContent?.trim())).toEqual(['Slide 2']);
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('text one');
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('text two');
    });

    it('shows the name and description of a SKILL.md above its body, with lists and nested values readable', () => {
      const root = harnessRoot(
        render({
          kind: 'markdown',
          text: '---\nname: my-skill\ndescription: |\n  Does things.\n  More text.\ntags:\n  - one\n  - two\nmeta:\n  owner: me\n---\n\n# Usage\n\nBody',
        })
      );
      const box = root.querySelector('[data-testid="harness-file-preview-frontmatter"]')!;
      expect(Array.from(box.querySelectorAll('dt')).map((item) => item.textContent)).toEqual(['name', 'description', 'tags', 'meta']);
      const values = Array.from(box.querySelectorAll('dd'));
      expect(values[0].textContent).toBe('my-skill');
      expect(values[1].textContent).toBe('Does things.\nMore text.');
      expect(values[2].textContent).toBe('- one\n- two');
      expect(values[3].textContent).toBe('owner: me');
      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Usage');
      expect(root.querySelector('[data-testid="harness-file-preview-markdown"]')!.textContent).toContain('Body');
    });

    it('keeps a long value wrapping and never interprets its text as HTML', () => {
      const hidden = '<img src=x onerror="alert(1)">';
      const root = harnessRoot(render({ kind: 'markdown', text: `---\ntitle: '${hidden}'\nlong: ${'word '.repeat(80)}\n---\n\nbody` }));
      const box = root.querySelector('[data-testid="harness-file-preview-frontmatter"]')!;
      expect(box.querySelector('img')).toBeNull();
      expect(box.querySelector('dd')?.textContent).toBe(hidden);
      for (const value of Array.from(box.querySelectorAll('dd'))) expect(value.classList.contains('[overflow-wrap:anywhere]')).toBe(true);
    });

    it('hides an empty front matter block and does not read it as a rule', () => {
      const root = harnessRoot(render({ kind: 'markdown', text: '---\n---\ntext' }));
      expect(root.querySelector('[data-testid="harness-file-preview-frontmatter"]')).toBeNull();
      expect(root.querySelector('hr')).toBeNull();
      expect(root.querySelector('p')?.textContent).toBe('text');
    });

    it('finds a definition on the other side of raw HTML', () => {
      const root = harnessRoot(render({ kind: 'markdown', text: 'see [docs][1]\n\n<p>raw</p>\n\n[more][2]\n\n[1]: ./first\n[1]: ./second\n\n<p>raw</p>\n\n[2]: ./more' }));
      expect(Array.from(root.querySelectorAll('a')).map((link) => [link.textContent, link.getAttribute('href')])).toEqual([['docs', './first'], ['more', './more']]);
    });

    it('keeps a click on a link in the page: a fragment scrolls, a web address opens outside, a file goes to the host', () => {
      const open = vi.spyOn(window, 'open').mockReturnValue(null);
      // jsdom has no `CSS`.
      vi.stubGlobal('CSS', { escape: (value: string) => value });
      const fixture = render({ kind: 'markdown', text: '# Top\n\n[frag](#top) [web](https://a.test/x) [mail](mailto:a@b.test) [file](./d.md)\n\ntext' });
      const opened: string[] = [];
      fixture.componentInstance.linkOpened.subscribe((href) => opened.push(href));
      const root = harnessRoot(fixture);
      const title = root.querySelector<HTMLElement>('[data-slug="top"]')!;
      const scroll = vi.fn();
      title.scrollIntoView = scroll;
      try {
        const prevented = Array.from(root.querySelectorAll('a')).map((link) => !link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })));
        expect(prevented).toEqual([true, true, true, true]);
        expect(scroll).toHaveBeenCalledTimes(1);
        expect(open.mock.calls).toEqual([['https://a.test/x', '_blank', 'noopener,noreferrer'], ['mailto:a@b.test', '_blank', 'noopener,noreferrer']]);
        expect(opened).toEqual(['./d.md']);
      } finally {
        open.mockRestore();
        vi.unstubAllGlobals();
      }
    });

    it('renders code and text kinds in a preformatted block', () => {
      const code = render({ kind: 'code', path: 'src/app.ts', text: 'const x = 1;' });
      const text = render({ kind: 'text', path: 'notes.txt', text: 'plain note' });

      expect(harnessRoot(code).querySelector('pre[data-testid="harness-file-preview-pre"]')?.textContent).toBe('const x = 1;');
      expect(harnessRoot(text).querySelector('pre[data-testid="harness-file-preview-pre"]')?.textContent).toBe('plain note');
    });

    it('renders image previews from the authenticated blob URL and the spinner while loading', () => {
      const loaded = render({
        kind: 'image',
        path: 'image.png',
        imageUrl: 'blob:http://127.0.0.1/example',
      });
      const img = harnessRoot(loaded).querySelector('img');

      expect(img).not.toBeNull();
      expect(img?.getAttribute('src')).toBe('blob:http://127.0.0.1/example');
      expect(img?.getAttribute('alt')).toBe('image.png');

      const loading = render({ kind: 'image', path: 'image.png', imageUrl: null });
      const root = harnessRoot(loading);
      const spinner = root.querySelector('ngx-decaf-spinner');
      const status = spinner?.querySelector("[role='status']");
      expect(spinner).not.toBeNull();
      expect(status).not.toBeNull();
      expect(status?.textContent).toContain('harness.workspaces.fileLoading');
      expect(root.querySelector('[data-testid="harness-file-preview-empty"]')?.textContent).toContain(
        'harness.workspaces.fileLoading'
      );
      expect(root.querySelector('img')).toBeNull();
    });
  });

  describe('theme contract', () => {
    it('renders every theme slot through the DOM', () => {
      const text = render({ kind: 'text', text: 'plain note' });
      const image = render({ kind: 'image', path: 'image.png', imageUrl: 'blob:http://127.0.0.1/example' });
      const loading = render({ kind: 'image', path: 'image.png', imageUrl: null });
      const markdown = render({ kind: 'markdown', text: ALL_BLOCKS });
      const fields = render({ kind: 'markdown', text: '---\ntitle: a\ntags: [x]\n---\n\nbody' });
      const prose = render({ kind: 'markdown', text: '---\nnot a mapping\n---\n\nbody' });

      expectSlotRendered(text, harnessFilePreviewTheme.root);
      expectSlotRendered(text, harnessFilePreviewTheme.surface);
      expectSlotRendered(text, harnessFilePreviewTheme.pre);
      expectSlotRendered(markdown, harnessFilePreviewTheme.codeBlock);
      expectSlotRendered(image, harnessFilePreviewTheme.image);
      expectSlotRendered(loading, harnessFilePreviewTheme.loading);
      expectSlotRendered(loading, harnessFilePreviewTheme.empty);
      expectSlotRendered(markdown, harnessFilePreviewTheme.markdown);
      expectSlotRendered(markdown, harnessFilePreviewTheme.titleRow);
      expectSlotRendered(markdown, harnessFilePreviewTheme.navButton);
      expectSlotRendered(markdown, harnessFilePreviewTheme.heading1);
      expectSlotRendered(markdown, harnessFilePreviewTheme.heading2);
      expectSlotRendered(markdown, harnessFilePreviewTheme.heading3);
      expectSlotRendered(markdown, harnessFilePreviewTheme.heading4);
      expectSlotRendered(markdown, harnessFilePreviewTheme.heading5);
      expectSlotRendered(markdown, harnessFilePreviewTheme.list);
      expectSlotRendered(markdown, harnessFilePreviewTheme.tableWrap);
      expectSlotRendered(markdown, harnessFilePreviewTheme.table);
      expectSlotRendered(markdown, harnessFilePreviewTheme.tableRow);
      expectSlotRendered(markdown, harnessFilePreviewTheme.tableHead);
      expectSlotRendered(markdown, harnessFilePreviewTheme.tableCell);
      expectSlotRendered(markdown, harnessFilePreviewTheme.quote);
      expectSlotRendered(markdown, harnessFilePreviewTheme.hr);
      expectSlotRendered(markdown, harnessFilePreviewTheme.link);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatter);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatterFields);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatterField);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatterKey);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatterValue);
      expectSlotRendered(fields, harnessFilePreviewTheme.frontmatterBlock);
      expectSlotRendered(prose, harnessFilePreviewTheme.frontmatterSource);
    });

    it('renders headings one to five and both list marker styles', () => {
      const fixture = render({ kind: 'markdown', text: ALL_BLOCKS });
      const root = harnessRoot(fixture);

      expect(root.querySelector('h1')?.textContent?.trim()).toBe('Level one');
      expect(root.querySelector('h2')?.textContent?.trim()).toBe('Level two');
      expect(root.querySelector('h3')?.textContent?.trim()).toBe('Level three');
      expect(root.querySelector('h4')?.textContent?.trim()).toBe('Level four');
      expect(root.querySelector('h5')?.textContent?.trim()).toBe('Level five');
      // Level six reuses the level-five presentation.
      expect(root.querySelectorAll('h5')).toHaveLength(2);
      expect(root.querySelector('ul')?.classList.contains('list-disc')).toBe(true);
      expect(root.querySelector('ol')?.classList.contains('list-decimal')).toBe(true);
    });
  });

  describe('component contract', () => {
    it('keeps the selector and exposes the inputs as signals and the link and end outputs', () => {
      const component = render({}).componentInstance;
      for (const name of ['path', 'kind', 'text', 'imageUrl', 'resolveImage'] as const) {
        expect(isSignal(component[name])).toBe(true);
      }
      const metadata = (
        HarnessFilePreviewComponent as unknown as { ɵcmp: { selectors: string[][]; outputs: Record<string, string> } }
      ).ɵcmp;
      expect(metadata.selectors).toEqual([['ngx-decaf-harness-file-preview']]);
      expect(Object.keys(metadata.outputs).sort()).toEqual(['endReached', 'linkOpened', 'localeChange', 'refreshingChange']);
    });

    it('implements IDecafComponent with its signal members and OnPush', () => {
      const fixture = render({ className: 'caller-class' });
      const component = fixture.componentInstance;
      for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
        expect(isSignal(component[name])).toBe(true);
      }
      expect(isSignal(component.elementClass)).toBe(true);
      expect(component.elementClass()).toContain('harness-file-preview');
      expect(component.elementClass()).toContain('caller-class');
      expect(component.uid()).toMatch(/^dcf-harness-file-preview-/);
      expect(harnessRoot(fixture).querySelector('[data-testid="harness-file-preview"]')?.classList.contains('caller-class')).toBe(
        true
      );
    });

    it('keeps every consumer data-testid hook on the rendered elements', () => {
      const text = harnessRoot(render({ kind: 'text', text: 'plain note' }));
      const markdown = harnessRoot(render({ kind: 'markdown', text: '# title' }));
      const image = harnessRoot(render({ kind: 'image', path: 'a.png', imageUrl: 'blob:http://127.0.0.1/a' }));
      const loading = harnessRoot(render({ kind: 'image', path: 'a.png', imageUrl: null }));

      expect(text.querySelector('[data-testid="harness-file-preview"]')).not.toBeNull();
      expect(text.querySelector('[data-testid="harness-file-preview-surface"]')).not.toBeNull();
      expect(text.querySelector('[data-testid="harness-file-preview-pre"]')).not.toBeNull();
      expect(markdown.querySelector('[data-testid="harness-file-preview-markdown"]')).not.toBeNull();
      expect(image.querySelector('[data-testid="harness-file-preview-image"]')).not.toBeNull();
      expect(loading.querySelector('[data-testid="harness-file-preview-empty"]')).not.toBeNull();
    });

    it('follows the media service dark palette and honours enableDarkMode', () => {
      const fixture = render({ kind: 'markdown', text: 'x' });
      const reader = harnessRoot(fixture).querySelector('ngx-decaf-harness-markdown')!;
      mediaDark.set(true);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(true);
      expect(reader.classList.contains('dcf-palette-dark')).toBe(true);

      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(false);
      expect(reader.classList.contains('dcf-palette-dark')).toBe(false);
    });
  });

  describe('accessibility (SAA-4664)', () => {
    const CASES: Array<[string, Parameters<typeof render>[0]]> = [
      [
        'markdown',
        {
          kind: 'markdown',
          path: 'README.md',
          text: '# Guide\n\nHello **world** [safe](/local) [bad](//evil.example).\n\n- one\n- two',
        },
      ],
      ['code', { kind: 'code', path: 'src/app.ts', text: 'export const x = 1;' }],
      ['text', { kind: 'text', path: 'notes.txt', text: 'plain text note' }],
      [
        'image',
        {
          kind: 'image',
          path: 'image.png',
          imageUrl: 'blob:http://127.0.0.1/example',
        },
      ],
    ];

    it.each(CASES)('has no WCAG A/AA axe violations for the %s preview', async (_name, inputs) => {
      const fixture = render(inputs);

      await expectNoAxeViolations(harnessRoot(fixture));
    });
  });
});
