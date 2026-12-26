import '@angular/compiler';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { DcfHarnessMenuComponent, harnessMenuPoint } from './menu.component';
import type { IHarnessMenuItem } from './theme';

describe('DcfHarnessMenuComponent', () => {
  let fixture: ComponentFixture<DcfHarnessMenuComponent>;
  const items: IHarnessMenuItem[] = [
    { id: 'open', label: 'Open', literal: true },
    { id: 'with', label: 'Open with', literal: true, children: [{ id: 'code', label: 'Code', literal: true, action: { icon: 'pin', label: 'pin', pressed: false } }] },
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

  it('opens at a point from a right click or from the keyboard', () => {
    expect(harnessMenuPoint(new MouseEvent('contextmenu', { clientX: 3, clientY: 4 }))).toEqual({ x: 3, y: 4 });
    expect(harnessMenuPoint(new KeyboardEvent('keydown', { key: 'a' }))).toBeNull();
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
});
