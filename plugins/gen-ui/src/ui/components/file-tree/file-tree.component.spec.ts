import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import { provideGenui } from '../../helpers/genui.config';
import type { GenuiFileTreeNode } from '../../helpers/types/data';
import { DcfHarnessGenUiFenceComponent } from '../fence/fence.component';
import { DcfHarnessGenUiFileTreeComponent } from './file-tree.component';
import { genuiFileTreeTheme } from './theme';

/** Fresh objects at each call, as a new chunk of the answer brings them. */
const tree = (): GenuiFileTreeNode[] => [
  {
    name: 'src',
    type: 'dir',
    children: [
      { name: 'components', children: [{ name: 'button.ts', type: 'file' }, { name: 'card.ts' }] },
      { name: 'main.ts' },
    ],
  },
  { name: 'README.md', type: 'file' },
];

let mediaDark: WritableSignal<boolean>;

const el = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;

const names = (fixture: ComponentFixture<unknown>): string[] =>
  [...el(fixture).querySelectorAll('[data-slot="name"]')].map((name) => name.textContent!.trim());

const folders = (fixture: ComponentFixture<unknown>, name: string): HTMLButtonElement[] =>
  [...el(fixture).querySelectorAll('button')].filter((button) => button.textContent!.trim() === name);

function click(fixture: ComponentFixture<unknown>, name: string, index = 0): void {
  folders(fixture, name)[index]!.click();
  fixture.detectChanges();
}

const row = (fixture: ComponentFixture<unknown>, name: string): HTMLElement =>
  [...el(fixture).querySelectorAll<HTMLElement>('[data-slot="row"]')].find((line) => line.textContent!.trim() === name)!;

function mount(items: unknown): ComponentFixture<DcfHarnessGenUiFileTreeComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiFileTreeComponent);
  fixture.componentRef.setInput('items', items);
  fixture.detectChanges();
  return fixture;
}

describe('DcfHarnessGenUiFileTreeComponent', () => {
  beforeEach(() => {
    mediaDark = signal(false);
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGenui({ autoRelay: false }),
        {
          provide: NgxMediaService,
          useValue: {
            isDarkModeSignal: mediaDark,
            toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
              host.nativeElement.classList.toggle(name, enabled),
          },
        },
      ],
    });
  });

  afterEach(() => TestBed.resetTestingModule());

  it('starts open and draws the files of every level, each level one step further in', () => {
    const fixture = mount(tree());

    expect(names(fixture)).toEqual(['src', 'components', 'button.ts', 'card.ts', 'main.ts', 'README.md']);
    const level = (name: string): string => row(fixture, name).style.getPropertyValue('--dcf-genui-tree-level');
    expect(['src', 'components', 'button.ts', 'main.ts'].map(level)).toEqual(['0', '1', '2', '1']);
  });

  it('takes an item with children as a folder without a type', () => {
    const fixture = mount([
      { name: 'lib', children: [{ name: 'a.ts' }] },
      { name: 'odd', type: 'file', children: [{ name: 'b.ts' }] },
      { name: 'plain', type: 'file', children: [] },
    ]);

    expect(folders(fixture, 'lib')).toHaveLength(1);
    expect(folders(fixture, 'odd')).toHaveLength(1);
    expect(folders(fixture, 'plain')).toHaveLength(0);
    expect(names(fixture)).toEqual(['lib', 'a.ts', 'odd', 'b.ts', 'plain']);
  });

  it('closes and opens a folder, with its state in aria-expanded and in the chevron', () => {
    const fixture = mount(tree());
    const folder = folders(fixture, 'components')[0]!;
    const turned = (): boolean =>
      folder.querySelector('ngx-decaf-icon')!.classList.contains(genuiFileTreeTheme.chevronOpen);
    expect(folder.type).toBe('button');
    expect(folder.getAttribute('aria-expanded')).toBe('true');
    expect(turned()).toBe(true);

    click(fixture, 'components');
    expect(folder.getAttribute('aria-expanded')).toBe('false');
    expect(turned()).toBe(false);
    expect(names(fixture)).toEqual(['src', 'components', 'main.ts', 'README.md']);

    click(fixture, 'components');
    expect(folder.getAttribute('aria-expanded')).toBe('true');
    expect(names(fixture)).toContain('button.ts');
  });

  it('closes only the clicked one of two siblings with the same name', () => {
    const fixture = mount([
      { name: 'test', children: [{ name: 'one.ts' }] },
      { name: 'test', children: [{ name: 'two.ts' }] },
    ]);

    click(fixture, 'test', 1);

    expect(names(fixture)).toEqual(['test', 'one.ts', 'test']);
    expect(folders(fixture, 'test').map((folder) => folder.getAttribute('aria-expanded'))).toEqual(['true', 'false']);
  });

  it('draws a dir without children as an empty folder', () => {
    const fixture = mount([{ name: 'dist', type: 'dir' }]);

    expect(folders(fixture, 'dist')).toHaveLength(1);
    expect(el(fixture).querySelector('[data-slot="sublist"]')).toBeNull();
    click(fixture, 'dist');
    expect(folders(fixture, 'dist')[0]!.getAttribute('aria-expanded')).toBe('false');
  });

  it('draws a file as text: no button, no focus, no link', () => {
    const file = row(mount(tree()), 'README.md');

    expect(file.dataset['type']).toBe('file');
    expect(file.querySelector('button, a, [tabindex], [role]:not(ngx-decaf-icon, ngx-decaf-icon *)')).toBeNull();
  });

  it('hides every icon from assistive technology', () => {
    const icons = [...el(mount(tree())).querySelectorAll('ngx-decaf-icon')];

    // Two folders with a chevron each, and four files.
    expect(icons).toHaveLength(8);
    expect(icons.every((icon) => icon.getAttribute('aria-hidden') === 'true')).toBe(true);
  });

  it('keeps a closed folder closed when a longer list replaces the items', () => {
    const fixture = mount(tree());
    click(fixture, 'components');

    const longer = tree();
    longer[0]!.children![0]!.children!.push({ name: 'dialog.ts' });
    longer[0]!.children!.push({ name: 'app.ts' });
    fixture.componentRef.setInput('items', [...longer, { name: 'docs', children: [{ name: 'guide.md' }] }]);
    fixture.detectChanges();

    expect(folders(fixture, 'components')[0]!.getAttribute('aria-expanded')).toBe('false');
    expect(names(fixture)).toEqual(['src', 'components', 'main.ts', 'app.ts', 'README.md', 'docs', 'guide.md']);
  });

  it('keeps a closed folder closed in a message that goes on after the block', () => {
    const block = `\`\`\`decaf-ui\n${JSON.stringify({ items: [{ type: 'file-tree', items: tree() }] })}\n\`\`\`\n`;
    const fixture = TestBed.createComponent(DcfHarnessGenUiFenceComponent);
    fixture.componentRef.setInput('text', block);
    fixture.componentRef.setInput('context', { sessionId: 's', blockId: 'b', specId: 'p' });
    fixture.detectChanges();
    expect(names(fixture)).toContain('button.ts');
    click(fixture, 'components');

    fixture.componentRef.setInput('text', `${block}And the text goes on.`);
    fixture.detectChanges();

    expect(el(fixture).textContent).toContain('And the text goes on.');
    expect(folders(fixture, 'components')[0]!.getAttribute('aria-expanded')).toBe('false');
    expect(names(fixture)).not.toContain('button.ts');
  });

  it('names an item of a fence by its label, and draws no row without a name', () => {
    const items = [
      { label: 'src', children: [{ name: 'a.ts' }, { label: 'b.ts' }, { type: 'file' }] },
      { children: [{ name: 'lost.ts' }] },
      { name: '  ', type: 'dir' },
      { name: 'docs', label: 'ignored', type: 'dir' },
    ];
    const fixture = TestBed.createComponent(DcfHarnessGenUiFenceComponent);
    fixture.componentRef.setInput('text', `\`\`\`decaf-ui\n${JSON.stringify({ items: [{ type: 'file-tree', items }] })}\n\`\`\`\n`);
    fixture.componentRef.setInput('context', { sessionId: 's', blockId: 'b', specId: 'p' });
    fixture.detectChanges();

    expect(names(fixture)).toEqual(['src', 'a.ts', 'b.ts', 'docs']);
    expect(folders(fixture, '')).toEqual([]);
    click(fixture, 'src');
    expect(names(fixture)).toEqual(['src', 'docs']);
  });

  it('stops at the depth of the schema', () => {
    let items: GenuiFileTreeNode[] = [{ name: 'too-deep' }];
    for (let level = GENUI_LIMITS.maxTreeDepth; level >= 0; level -= 1) items = [{ name: `level-${level}`, children: items }];

    const drawn = names(mount(items));

    expect(drawn).toHaveLength(GENUI_LIMITS.maxTreeDepth + 1);
    expect(drawn.at(-1)).toBe(`level-${GENUI_LIMITS.maxTreeDepth}`);
  });

  it.each([
    ['no list', 'src', []],
    ['nothing', undefined, []],
    ['broken items', [null, 3, { type: 'file' }, { name: 'a.ts', children: 'x' }, { name: 'b.ts' }], ['a.ts', 'b.ts']],
  ])('does not fail with %s', (_label, items, expected) => {
    expect(names(mount(items))).toEqual(expected);
  });

  it('draws every theme slot', () => {
    const fixture = mount(tree());
    for (const [slot, classes] of Object.entries(genuiFileTreeTheme)) {
      const tokens = classes.split(' ');
      const found = [...el(fixture).querySelectorAll('*')].some((node) => tokens.every((token) => node.classList.contains(token)));
      expect(found, slot).toBe(true);
    }
  });

  it('has the shared surface, joins the caller classes, follows the dark palette and is registered', () => {
    const fixture = mount(tree());
    const component = fixture.componentInstance;
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(component[name]), name).toBe(true);
    }
    fixture.componentRef.setInput('className', 'caller-class');
    mediaDark.set(true);
    fixture.detectChanges();

    expect(el(fixture).querySelector('[data-slot="root"]')!.classList.contains('caller-class')).toBe(true);
    expect(el(fixture).classList.contains('dcf-palette-dark')).toBe(true);
    expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-file-tree').constructor).toBe(
      DcfHarnessGenUiFileTreeComponent
    );
  });
});
