import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService, provideTranslateService } from '@ngx-translate/core';
import { DcfHarnessMenuComponent, harnessMenuPoint } from './menu.component';
import { harnessMenuTheme } from './theme';
import type { IHarnessMenuItem } from './theme';

describe('DcfHarnessMenuComponent', () => {
  let fixture: ComponentFixture<DcfHarnessMenuComponent>;
  const items: IHarnessMenuItem[] = [
    { id: 'open', label: 'Open', literal: true },
    { id: 'with', label: 'Open with', literal: true, children: [{ id: 'code', label: 'Code', literal: true, action: { icon: 'pin', label: 'pin', pressed: false } }] },
  ];
  const keyed: IHarnessMenuItem[] = [
    { id: 'open', label: 'Open', literal: true, key: 'O' },
    {
      id: 'with',
      label: 'Open with',
      literal: true,
      key: 'R',
      children: [
        { id: 'code', label: 'Code', literal: true, key: 'C' },
        { id: 'disabled', label: 'Disabled', literal: true, key: 'D', disabled: true },
      ],
    },
    { id: 'pinned', label: 'Pinned', literal: true, icon: 'pin', checked: true, key: 'P' },
  ];

  const settle = async (): Promise<void> => {
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve));
    fixture.detectChanges();
  };
  const row = (id: string): HTMLButtonElement =>
    fixture.nativeElement.querySelector(`[data-testid="harness-menu-${id}"]`);
  const key = async (id: string, name: string): Promise<void> => {
    row(id).dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));
    await settle();
  };
  const create = async (inputs: Record<string, unknown> = {}): Promise<void> => {
    fixture = TestBed.createComponent(DcfHarnessMenuComponent);
    const all = { items, label: 'menu', open: true, point: { x: 10, y: 10 }, ...inputs };
    for (const [name, value] of Object.entries(all)) fixture.componentRef.setInput(name, value);
    document.body.appendChild(fixture.nativeElement);
    await settle();
  };

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideTranslateService()] }));
  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
  });

  it('opens a box beside the first one and keeps both, by the keys', async () => {
    await create();
    expect(document.activeElement).toBe(row('open'));
    await key('open', 'ArrowDown');
    await key('with', 'ArrowRight');
    expect(row('open')).not.toBeNull();
    expect(row('with').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(row('code'));
    await key('code', 'ArrowRight');
    expect(document.activeElement).toBe(row('code-action'));
    await key('code', 'ArrowLeft');
    expect(row('code')).toBeNull();
    expect(document.activeElement).toBe(row('with'));
  });

  it('[GP-C9] draws a row hint muted at the row end and leaves rows without one bare', async () => {
    const hinted: IHarnessMenuItem[] = [
      { id: 'goto', label: 'Go to file', literal: true, hint: 'Ctrl+P' },
      { id: 'plain', label: 'Plain', literal: true },
    ];
    await create({ items: hinted });
    const hint: HTMLElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-goto-hint"]');
    expect(hint).not.toBeNull();
    expect(hint.textContent!.trim()).toBe('Ctrl+P');
    expect(hint.classList.contains('text-[var(--dcf-harness-fg-muted)]')).toBe(true);
    expect(row('goto').lastElementChild).toBe(hint);
    expect(fixture.nativeElement.querySelector('[data-testid="harness-menu-plain-hint"]')).toBeNull();
  });

  it('indents a row by its level when asked and leaves the others to the theme padding', async () => {
    await create({
      items: [
        { id: 'one', label: 'One', literal: true },
        { id: 'two', label: 'Two', literal: true, indent: 2 },
      ],
    });
    expect(row('one').style.paddingInlineStart).toBe('');
    expect(row('two').style.paddingInlineStart).toBe('calc(2rem)');
  });

  it('tells the row and the second action; only a row closes it', async () => {
    await create();
    const chosen: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((item) => chosen.push(item.id));
    fixture.componentInstance.actionEvent.subscribe((item) => chosen.push(`action:${item.id}`));
    fixture.componentInstance.closeEvent.subscribe(() => chosen.push('close'));
    row('with').click();
    await settle();
    row('code-action').click();
    row('code').click();
    expect(chosen).toEqual(['action:code', 'close', 'code']);
  });

  it('filters the same list and chooses the pointed row', async () => {
    await create({ searchable: true });
    const field: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-search"]');
    expect(document.activeElement).toBe(field);
    field.value = 'with';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(row('open')).toBeNull();
    expect(row('with').getAttribute('role')).toBe('option');
  });

  it('ignores case, picks by mouse and keys, says when empty and gives the focus back', async () => {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', { harness: { menu: { empty: 'No matches' } } });
    translate.setDefaultLang('en');
    translate.use('en');
    const anchor = document.body.appendChild(document.createElement('div'));
    const trigger = anchor.appendChild(document.createElement('button'));
    trigger.focus();
    const listed: IHarnessMenuItem[] = [
      { id: 'one', label: 'One', literal: true, checked: true },
      { id: 'two', label: 'Two', literal: true },
      { id: 'tree', label: 'Tree', literal: true },
    ];
    await create({ items: listed, point: null, anchor, searchable: true });
    const searchField = (): HTMLInputElement =>
      fixture.nativeElement.querySelector('[data-testid="harness-menu-search"]');
    const field = searchField();
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('placeholder')).toBe('menu');
    const chosen: string[] = [];
    const closings: number[] = [];
    fixture.componentInstance.selectEvent.subscribe((item) => chosen.push(item.id));
    fixture.componentInstance.closeEvent.subscribe(() => closings.push(1));

    field.value = 'TWO';
    field.dispatchEvent(new Event('input'));
    await settle();
    expect(row('one')).toBeNull();
    expect(row('two').getAttribute('role')).toBe('option');
    expect(row('two').getAttribute('aria-selected')).toBe('false');
    expect(row('one')).toBeNull();

    row('two').click();
    await settle();
    expect(chosen).toEqual(['two']);
    expect(closings).toHaveLength(1);
    expect(document.activeElement).toBe(trigger);

    fixture.componentRef.setInput('open', false);
    await settle();
    fixture.componentRef.setInput('open', true);
    await settle();
    const press = async (key: string): Promise<KeyboardEvent> => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      searchField().dispatchEvent(event);
      await settle();
      return event;
    };
    const current = searchField();
    expect(document.activeElement).toBe(current);
    current.value = 't';
    current.dispatchEvent(new Event('input'));
    await settle();
    expect(searchField().getAttribute('aria-activedescendant')).toBe(row('two').id);
    await press('ArrowDown');
    expect(searchField().getAttribute('aria-activedescendant')).toBe(row('tree').id);
    for (const token of harnessMenuTheme.active.split(/\s+/).filter(Boolean)) {
      expect(row('tree').classList.contains(token), token).toBe(true);
    }
    await press('Enter');
    expect(chosen).toEqual(['two', 'tree']);
    expect(document.activeElement).toBe(trigger);

    fixture.componentRef.setInput('open', false);
    await settle();
    fixture.componentRef.setInput('open', true);
    await settle();
    const empty = searchField();
    empty.value = 'zzz';
    empty.dispatchEvent(new Event('input'));
    await settle();
    expect(fixture.nativeElement.querySelector('p[role="status"]')?.textContent).toContain('No matches');
    expect(row('one')).toBeNull();
    const escape = await press('Escape');
    expect(escape.defaultPrevented).toBe(true);
    expect(closings).toHaveLength(3);
    expect(document.activeElement).toBe(trigger);
    anchor.remove();
  });

  it('opens a searchable menu on the row it marks, scrolled into view', async () => {
    const scrolled: { id: string; options?: ScrollIntoViewOptions }[] = [];
    const proto = Element.prototype as Element & { scrollIntoView?: (options?: ScrollIntoViewOptions) => void };
    const original = proto.scrollIntoView;
    proto.scrollIntoView = function (this: Element, options?: ScrollIntoViewOptions) {
      scrolled.push({ id: this.id, options });
    };
    try {
      const marked: IHarnessMenuItem[] = Array.from({ length: 12 }, (_, index) => ({
        id: `row-${index}`,
        label: `Row ${index}`,
        literal: true,
        checked: index === 8,
      }));
      await create({ items: marked, searchable: true });
      const field: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-search"]');
      const current = row('row-8');
      expect(current.getAttribute('aria-selected')).toBe('true');
      expect(field.getAttribute('aria-activedescendant')).toBe(current.id);
      for (const token of harnessMenuTheme.active.split(/\s+/).filter(Boolean)) {
        expect(current.classList.contains(token), token).toBe(true);
      }
      expect(scrolled).toContainEqual({ id: current.id, options: { block: 'nearest' } });
    } finally {
      if (original) proto.scrollIntoView = original;
      else Reflect.deleteProperty(proto, 'scrollIntoView');
    }
  });

  it('caps the box at 20rem and scrolls only the rows under the fixed search field', () => {
    expect(harnessMenuTheme.panel).toContain('max-h-[min(20rem,calc(100dvh-1rem))]');
    for (const token of ['min-h-0', 'flex-1', 'overflow-y-auto']) {
      expect(harnessMenuTheme.list.split(/\s+/).filter(Boolean)).toContain(token);
    }
    expect(harnessMenuTheme.search.split(/\s+/).filter(Boolean)).toContain('shrink-0');
  });

  it('opens under the trigger by default, above with placement top, and a point ignores it', async () => {
    const anchor = document.body.appendChild(document.createElement('div'));
    try {
      await create({ point: null, anchor });
      const box = (): HTMLElement => fixture.nativeElement.querySelector('ngx-decaf-dropdown [role="menu"]');
      expect(box().classList.contains('top-full')).toBe(true);
      expect(box().classList.contains('bottom-full')).toBe(false);
      fixture.componentRef.setInput('placement', 'top');
      await settle();
      expect(box().classList.contains('bottom-full')).toBe(true);
      expect(box().classList.contains('mb-1')).toBe(true);
      expect(box().classList.contains('top-full')).toBe(false);
      fixture.componentRef.setInput('point', { x: 10, y: 10 });
      await settle();
      expect(box().classList.contains('top-full')).toBe(true);
      expect(box().classList.contains('bottom-full')).toBe(false);
    } finally {
      anchor.remove();
    }
  });

  it('ignores placement beside an anchor', async () => {
    const anchor = document.body.appendChild(document.createElement('div'));
    try {
      await create({ point: null, anchor, beside: true, placement: 'top' });
      const box: HTMLElement = fixture.nativeElement.querySelector('[data-testid="harness-menu"]');
      expect(box.classList.contains('bottom-full')).toBe(false);
      expect(box.classList.contains('top-full')).toBe(false);
    } finally {
      anchor.remove();
    }
  });

  it('draws the magnifier in the search field', async () => {
    await create({ searchable: true });
    const field: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-search"]');
    const glyph = field.parentElement?.querySelector('span[aria-hidden="true"]');
    expect(glyph).not.toBeNull();
    for (const token of harnessMenuTheme.searchGlyph.split(/\s+/).filter(Boolean)) {
      expect(glyph!.classList.contains(token), token).toBe(true);
    }
  });

  it('opens at a point from a right click or from the keyboard', () => {
    expect(harnessMenuPoint(new MouseEvent('contextmenu', { clientX: 3, clientY: 4 }))).toEqual({ x: 3, y: 4 });
    expect(harnessMenuPoint(new KeyboardEvent('keydown', { key: 'a' }))).toBeNull();
  });

  it('C18 draws the key at the end of the row, hidden from its name, and says it with aria-keyshortcuts', async () => {
    await create({ items: keyed });
    const withRow = row('with');
    expect(withRow.getAttribute('aria-keyshortcuts')).toBe('R');
    const keySpan = Array.from(withRow.querySelectorAll(':scope > span')).find((span) => span.textContent?.trim() === 'R')!;
    expect(keySpan.getAttribute('aria-hidden')).toBe('true');
    for (const token of harnessMenuTheme.key.split(/\s+/).filter(Boolean)) {
      expect(keySpan.classList.contains(token), token).toBe(true);
    }
    const chevron = withRow.querySelector('ngx-decaf-icon')!;
    expect(keySpan.compareDocumentPosition(chevron) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    const pinnedRow = row('pinned');
    expect(pinnedRow.getAttribute('aria-keyshortcuts')).toBe('P');
    const spans = Array.from(pinnedRow.querySelectorAll(':scope > span'));
    const checked = spans.findIndex((span) => span.getAttribute('aria-hidden') === 'true' && !!span.querySelector('ngx-decaf-icon'));
    const key = spans.findIndex((span) => span.textContent?.trim() === 'P');
    expect(checked).toBeGreaterThanOrEqual(0);
    expect(key).toBeGreaterThan(checked);
  });

  it('C18 runs the row of its key at the level of the focus, in small letters', async () => {
    await create({ items: keyed });
    const events: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((item) => events.push(item.id));
    fixture.componentInstance.closeEvent.subscribe(() => events.push('close'));
    row('open').focus();
    await key('open', 'o');
    expect(events).toEqual(['close', 'open']);

    fixture.componentRef.setInput('open', true);
    await settle();
    row('with').focus();
    await key('with', 'r');
    expect(row('with').getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(row('code'));

    // A key of the first box does nothing while the focus is in the box beside it.
    await key('code', 'o');
    expect(events).toEqual(['close', 'open']);
    expect(row('code')).not.toBeNull();

    // A disabled row of that level does nothing.
    await key('code', 'd');
    expect(events).toEqual(['close', 'open']);
    expect(row('code')).not.toBeNull();

    await key('code', 'C');
    expect(events).toEqual(['close', 'open', 'close', 'code']);
  });

  it('C18 leaves the letter alone with Ctrl, Alt or Meta, and in a searchable menu', async () => {
    await create({ items: keyed });
    const chosen: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((item) => chosen.push(item.id));
    for (const modifier of ['ctrlKey', 'altKey', 'metaKey']) {
      row('open').dispatchEvent(new KeyboardEvent('keydown', { key: 'o', bubbles: true, [modifier]: true }));
    }
    await settle();
    expect(chosen).toEqual([]);

    fixture.destroy();
    fixture.nativeElement.remove();
    await create({ items: keyed, searchable: true });
    const field: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-search"]');
    const typed: string[] = [];
    fixture.componentInstance.selectEvent.subscribe((item) => typed.push(item.id));
    expect(document.activeElement).toBe(field);
    const press = new KeyboardEvent('keydown', { key: 'o', bubbles: true, cancelable: true });
    field.dispatchEvent(press);
    await settle();
    expect(press.defaultPrevented).toBe(false);
    expect(typed).toEqual([]);
    expect(row('open')).not.toBeNull();
  });

  it('opens its first box beside an anchor, without the focus, and closes on the keys and outside', async () => {
    const anchor = document.body.appendChild(document.createElement('div'));
    const trigger = anchor.appendChild(document.createElement('button'));
    trigger.focus();
    await create({ point: null, anchor, beside: true });
    let closed = 0;
    fixture.componentInstance.closeEvent.subscribe(() => closed++);
    const box: HTMLElement = fixture.nativeElement.querySelector('[data-testid="harness-menu"]');
    expect(box.getAttribute('popover')).toBe('manual');
    expect(fixture.nativeElement.querySelector('ngx-decaf-dropdown')).toBeNull();
    expect(document.activeElement).toBe(trigger);

    box.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    trigger.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closed).toBe(0);
    row('open').focus();
    await key('open', 'ArrowLeft');
    expect(closed).toBe(1);
    expect(document.activeElement).toBe(trigger);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(closed).toBe(2);
    anchor.remove();
  });

  it('gives both boxes the shadow of the kit', async () => {
    for (const box of [harnessMenuTheme.panel, harnessMenuTheme.submenu]) {
      expect(box.split(/\s+/)).toContain('shadow-lg');
      expect(box).not.toContain('box-shadow');
    }
    await create({ items });
    await key('open', 'ArrowDown');
    await key('with', 'ArrowRight');
    const submenu: HTMLElement = fixture.nativeElement.querySelector('[data-testid="harness-menu-submenu"]');
    expect(submenu.classList.contains('shadow-lg')).toBe(true);
    expect(submenu.getAttribute('class')).not.toContain('box-shadow');
  });

  it('subtracts the origin of the fixed containing block from the marker', async () => {
    const wrapper = document.body.appendChild(document.createElement('div'));
    wrapper.style.transform = 'translate(240px, 0px)';
    const anchor = wrapper.appendChild(document.createElement('div'));
    const rects = new Map<Element, { left: number; top: number; width: number; height: number }>([
      [anchor, { left: 1235, top: 243, width: 42, height: 28 }],
    ]);
    const original = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const fixed = rects.get(this);
      if (fixed) return { ...fixed, right: fixed.left + fixed.width, bottom: fixed.top + fixed.height, x: fixed.left, y: fixed.top, toJSON() { return this; } } as DOMRect;
      if (this instanceof HTMLElement && this.style.position === 'fixed') {
        return { left: 240, top: 0, width: 0, height: 0, right: 240, bottom: 0, x: 240, y: 0, toJSON() { return this; } } as DOMRect;
      }
      return original.call(this);
    };
    try {
      await create({ point: null, anchor });
      const mark: HTMLElement = fixture.nativeElement.querySelector('span[ng-reflect-ng-style], span');

      // The marker is placed on the trigger, not 240 px to its right.
      const marks = [...fixture.nativeElement.querySelectorAll('span')].filter((el) => (el as HTMLElement).style.position === 'fixed' || (el as HTMLElement).style.left);
      const marker = marks.find((el) => (el as HTMLElement).style.left === '995px') as HTMLElement | undefined;
      expect(marker, mark?.outerHTML).toBeTruthy();
      expect(marker!.style.top).toBe('243px');
      expect(marker!.style.width).toBe('42px');
    } finally {
      Element.prototype.getBoundingClientRect = original;
      wrapper.remove();
    }
  });

});
