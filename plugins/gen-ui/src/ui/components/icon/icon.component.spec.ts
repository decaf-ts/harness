import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { vi } from 'vitest';
import { GenuiIconCatalogue } from '../../services/genui-icon-catalogue';
import { ICONS } from './data/icon-data';
import { ICONS_FULL } from './data/icon-data-full';
import { ICON_NAMES } from './data/icon-names';
import { DcfHarnessGenUiIconComponent } from './icon.component';
import { genuiIconTheme } from './theme';

let mediaDark: WritableSignal<boolean>;

const el = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;
const slot = (fixture: ComponentFixture<unknown>, name: string): HTMLElement | null =>
  el(fixture).querySelector<HTMLElement>(`[data-slot="${name}"]`);
const paths = (fixture: ComponentFixture<unknown>): (string | null)[] =>
  [...el(fixture).querySelectorAll('path')].map((path) => path.getAttribute('d'));
const pathsOf = (icon: (typeof ICONS)[string]): unknown[] =>
  icon.shapes.filter((shape) => shape.tag === 'path').map((shape) => shape.attrs['d']);

const hasClasses = (element: HTMLElement, classes: string): boolean =>
  classes.split(' ').every((name) => element.classList.contains(name));

function mount(inputs: Record<string, unknown>): ComponentFixture<DcfHarnessGenUiIconComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiIconComponent);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  fixture.detectChanges();
  return fixture;
}

describe('DcfHarnessGenUiIconComponent', () => {
  beforeEach(() => {
    mediaDark = signal(false);
    TestBed.configureTestingModule({
      providers: [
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

  it('shows the dot for a name out of the inline set and swaps it for the icon when the set arrives', async () => {
    const fixture = mount({ name: 'Calendar' });
    expect(slot(fixture, 'dot')).not.toBeNull();

    await fixture.whenStable();

    expect(slot(fixture, 'dot')).toBeNull();
    expect(paths(fixture)).toEqual(pathsOf(ICONS_FULL['Calendar']!));
  });

  it('draws an inline icon at once, as SVG', () => {
    const fixture = mount({ name: 'Check' });
    const path = el(fixture).querySelector('path')!;

    expect(path.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(path.getAttribute('fill-rule')).toBe('evenodd');
    expect(paths(fixture)).toEqual(pathsOf(ICONS['Check']!));
    expect(slot(fixture, 'glyph')!.getAttribute('fill')).toBe('currentColor');
  });

  it.each(['NoSuchIcon', 'constructor', '__proto__', '', undefined, 3])('keeps the dot for the name %s', async (name) => {
    const fixture = mount({ name });
    await fixture.whenStable();
    expect(slot(fixture, 'dot')).not.toBeNull();
    expect(slot(fixture, 'glyph')).toBeNull();
  });

  it.each([
    ['check', 'Check'],
    ['x', 'X'],
    ['close', 'X'],
    ['Close', 'X'],
    ['star', 'Star'],
    ['heart', 'Heart'],
    ['check-circle', 'CheckCircle'],
    ['SHIELD_CHECK', 'ShieldCheck'],
    ['arrow up', 'ArrowUp'],
  ])('draws %s as %s', async (written, name) => {
    const fixture = mount({ name: written });
    await fixture.whenStable();
    expect(paths(fixture)).toEqual(pathsOf(ICONS_FULL[name]!));
  });

  it('has no two names that differ only in case and separators', () => {
    const folded = [...ICON_NAMES].map((name) => name.toLowerCase().replace(/[-_\s]/g, ''));
    expect(new Set([...folded, 'close']).size).toBe(ICON_NAMES.size + 1);
  });

  it('keeps the dot when the set fails to load, and the next icon that asks brings both', async () => {
    const catalogue = TestBed.inject(GenuiIconCatalogue) as unknown as { read: () => Promise<unknown> };
    const read = vi.spyOn(catalogue, 'read').mockRejectedValueOnce(new Error('offline'));
    const first = mount({ name: 'Calendar' });
    await first.whenStable();
    expect(slot(first, 'dot')).not.toBeNull();
    // A failure alone starts no loop.
    expect(read).toHaveBeenCalledTimes(1);

    const second = mount({ name: 'Mail' });
    await second.whenStable();
    first.detectChanges();
    expect(read).toHaveBeenCalledTimes(2);
    expect([slot(first, 'dot'), slot(second, 'dot')]).toEqual([null, null]);
  });

  it('loads the set once for many icons, and never for an unknown name', async () => {
    const read = vi.spyOn(TestBed.inject(GenuiIconCatalogue) as unknown as { read: () => Promise<unknown> }, 'read');
    await mount({ name: 'NoSuchIcon' }).whenStable();
    await mount({ name: 'Check' }).whenStable();
    expect(read).not.toHaveBeenCalled();
    await Promise.all([mount({ name: 'Calendar' }).whenStable(), mount({ name: 'Mail' }).whenStable()]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('has every name of the list, and draws every tag and attribute of the data', async () => {
    await TestBed.inject(GenuiIconCatalogue).load();
    expect([...ICON_NAMES]).toEqual(Object.keys(ICONS_FULL));
    expect(ICON_NAMES.size).toBe(749);
    expect(Object.keys(ICONS)).toHaveLength(64);
    for (const [name, icon] of Object.entries(ICONS_FULL)) {
      const fixture = mount({ name });
      const root = slot(fixture, 'glyph')!;
      const drawn = [root, ...root.children];
      expect(root.getAttribute('viewBox'), name).toBe(icon.viewBox);
      expect([...root.children].map((shape) => shape.tagName), name).toEqual(icon.shapes.map((shape) => shape.tag));
      [icon.attrs, ...icon.shapes.map((shape) => shape.attrs)].forEach((attrs, index) => {
        for (const [key, value] of Object.entries(attrs)) {
          expect(drawn[index]!.getAttribute(key), `${name} ${key}`).toBe(String(value));
        }
      });
      fixture.destroy();
    }
  });

  it.each([
    [undefined, '20'],
    [8, '16'],
    [21, '20'],
    [24, '24'],
    [96, '32'],
  ])('draws the size %s at %s px', (size, drawn) => {
    const glyph = slot(mount({ name: 'Check', size }), 'glyph')!;
    expect([glyph.getAttribute('width'), glyph.getAttribute('height')]).toEqual([drawn, drawn]);
  });

  it('puts the icon on a plate 14 px larger', () => {
    const root = slot(mount({ name: 'Check', size: 16, tile: true }), 'root')!;
    expect([root.style.width, root.style.height]).toEqual(['30px', '30px']);
    expect(hasClasses(root, genuiIconTheme.tile)).toBe(true);
    expect(slot(mount({ name: 'Check' }), 'root')!.classList.contains('bg-current/10')).toBe(false);
  });

  it('is an image with a label and decorative without one', () => {
    const named = slot(mount({ name: 'Check', label: 'Done' }), 'root')!;
    expect([named.getAttribute('role'), named.getAttribute('aria-label'), named.getAttribute('aria-hidden')]).toEqual(['img', 'Done', null]);

    for (const label of [undefined, '  ']) {
      const plain = slot(mount({ name: 'Check', label }), 'root')!;
      expect([plain.getAttribute('role'), plain.getAttribute('aria-label'), plain.getAttribute('aria-hidden')]).toEqual([null, null, 'true']);
    }
  });

  it('colours each tone, and leaves the default one to the text around', () => {
    for (const [tone, classes] of Object.entries(genuiIconTheme.tones)) {
      expect(hasClasses(slot(mount({ name: 'Check', tone }), 'root')!, classes), tone).toBe(true);
    }
    expect([...slot(mount({ name: 'Check', tone: 'default' }), 'root')!.classList].sort()).toEqual(genuiIconTheme.root.split(' ').sort());
  });

  it('has the shared surface, joins the caller classes, follows the dark palette and is registered', () => {
    const fixture = mount({ name: 'Check', className: 'caller-class' });
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(fixture.componentInstance[name]), name).toBe(true);
    }
    mediaDark.set(true);
    fixture.detectChanges();

    expect(slot(fixture, 'root')!.classList.contains('caller-class')).toBe(true);
    expect(el(fixture).classList.contains('dcf-palette-dark')).toBe(true);
    expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-icon').constructor).toBe(DcfHarnessGenUiIconComponent);
  });
});
