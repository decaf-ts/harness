/**
 * @module harness-ui/workspaces/harness-file-preview/harness-file-preview.component.spec
 * @summary Unit and contract coverage for {@link HarnessFilePreviewComponent}: the kind
 * classification, the markdown subset and safe-link policy, the four rendering modes, the
 * spinner loading state, the `theme.ts` slots, the `IDecafComponent` surface, the dark
 * palette reaction and the component README contract.
 */
import { Component, ElementRef, input, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';

import { NgxMediaService } from '@decaf-ts/for-angular';
import {
  HARNESS_MERMAID_RENDERER,
  HarnessFilePreviewComponent,
  filePreviewKind,
  type HarnessFilePreviewKind,
} from '@harness/ui';
import {
  createTranslateStub,
  expectNoAxeViolations,
  harnessRoot,
  mountHarness,
} from '../../testing/harness-ui-testing';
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
      const tokens = fixture.componentInstance.inline(markdown);
      const root = harnessRoot(fixture);

      expect(tokens.some((token) => token.type === 'link')).toBe(false);
      expect(tokens).toEqual([{ type: 'text', value: 'link' }]);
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

      expectSlotRendered(text, harnessFilePreviewTheme.root);
      expectSlotRendered(text, harnessFilePreviewTheme.surface);
      expectSlotRendered(text, harnessFilePreviewTheme.pre);
      expectSlotRendered(markdown, harnessFilePreviewTheme.codeBlock);
      expectSlotRendered(image, harnessFilePreviewTheme.image);
      expectSlotRendered(loading, harnessFilePreviewTheme.loading);
      expectSlotRendered(loading, harnessFilePreviewTheme.empty);
      expectSlotRendered(markdown, harnessFilePreviewTheme.markdown);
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
      const fixture = render({});
      mediaDark.set(true);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(true);

      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(harnessRoot(fixture).classList.contains('dcf-palette-dark')).toBe(false);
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
