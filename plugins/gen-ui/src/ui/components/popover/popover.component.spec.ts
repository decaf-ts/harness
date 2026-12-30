import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { vi } from 'vitest';
import { provideGenui } from '../../helpers/genui.config';
import { DcfHarnessGenUiFenceComponent } from '../fence/fence.component';
import { DcfHarnessGenUiPopoverComponent } from './popover.component';
import { genuiPopoverTheme } from './theme';

let mediaDark: WritableSignal<boolean>;
/** A focusable element out of the popover, as the composer of the chat. */
let outside: HTMLButtonElement;

const el = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;
const slot = (fixture: ComponentFixture<unknown>, name: string): HTMLElement | null =>
  el(fixture).querySelector<HTMLElement>(`[data-slot="${name}"]`);
const button = (fixture: ComponentFixture<unknown>): HTMLButtonElement =>
  slot(fixture, 'trigger')!.querySelector('button')!;
const isOpen = (fixture: ComponentFixture<unknown>): boolean => {
  fixture.detectChanges();
  const open = slot(fixture, 'panel') !== null;
  expect(button(fixture).getAttribute('aria-expanded')).toBe(String(open));
  return open;
};
const pointer = (target: Element, type: string, pointerType = 'mouse'): void => {
  target.dispatchEvent(Object.assign(new Event(type), { pointerType }));
};
const escape = (): KeyboardEvent => {
  const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
  (document.activeElement ?? document.body).dispatchEvent(event);
  return event;
};

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessGenUiPopoverComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiPopoverComponent);
  for (const [name, value] of Object.entries({ label: 'Help', content: 'More about it', ...inputs })) {
    fixture.componentRef.setInput(name, value);
  }
  document.body.append(el(fixture));
  fixture.detectChanges();
  return fixture;
}

describe('DcfHarnessGenUiPopoverComponent', () => {
  beforeEach(() => {
    mediaDark = signal(false);
    outside = document.createElement('button');
    document.body.append(outside);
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

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    outside.remove();
    TestBed.resetTestingModule();
  });

  it('opens and closes by click, moves the focus into the panel and back, and ignores the pointer', () => {
    const fixture = mount();
    pointer(slot(fixture, 'root')!, 'pointerenter');
    button(fixture).focus();
    expect(isOpen(fixture)).toBe(false);

    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    expect(slot(fixture, 'content')!.textContent).toBe('More about it');
    expect(document.activeElement).toBe(slot(fixture, 'panel'));

    button(fixture).click();
    expect(isOpen(fixture)).toBe(false);
    expect(document.activeElement).toBe(button(fixture));
  });

  it('is a dialog named by the label and tied to its button while open', () => {
    const fixture = mount({ trigger: 'hover' });
    expect(button(fixture).getAttribute('aria-haspopup')).toBe('dialog');
    expect(button(fixture).hasAttribute('aria-controls')).toBe(false);

    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    const panel = slot(fixture, 'panel')!;
    const content = slot(fixture, 'content')!;
    expect([panel.getAttribute('role'), panel.getAttribute('aria-label')]).toEqual(['dialog', 'Help']);
    expect(panel.getAttribute('aria-describedby')).toBe(content.id);
    expect(button(fixture).getAttribute('aria-controls')).toBe(panel.id);
    expect(button(fixture).getAttribute('aria-describedby')).toBe(content.id);
    expect(slot(fixture, 'close')!.querySelector('button')!.getAttribute('aria-label')).toBe('Close details');
  });

  it('opens by hover without taking the focus, stays open over the panel and closes after the pointer leaves', () => {
    vi.useFakeTimers();
    const fixture = mount({ trigger: 'hover' });
    const root = slot(fixture, 'root')!;
    outside.focus();
    pointer(root, 'pointerenter');
    expect(isOpen(fixture)).toBe(true);
    expect(document.activeElement).toBe(outside);

    // From the trigger to the panel, over the gap between them.
    pointer(root, 'pointerleave');
    vi.advanceTimersByTime(100);
    pointer(root, 'pointerenter');
    vi.advanceTimersByTime(1000);
    expect(isOpen(fixture)).toBe(true);

    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);

    pointer(root, 'pointerleave');
    vi.advanceTimersByTime(200);
    expect(isOpen(fixture)).toBe(false);
  });

  it('opens by keyboard focus in hover mode, whatever the pointer does, and closes when the focus leaves', () => {
    vi.useFakeTimers();
    const fixture = mount({ trigger: 'hover' });
    button(fixture).focus();
    expect(isOpen(fixture)).toBe(true);
    pointer(slot(fixture, 'root')!, 'pointerleave');
    vi.advanceTimersByTime(1000);
    expect(isOpen(fixture)).toBe(true);

    slot(fixture, 'close')!.querySelector('button')!.focus();
    expect(isOpen(fixture)).toBe(true);
    outside.focus();
    expect(isOpen(fixture)).toBe(false);
  });

  it('opens by a tap in hover mode and stays open after the finger is lifted, also at a second tap', () => {
    vi.useFakeTimers();
    const fixture = mount({ trigger: 'hover' });
    const root = slot(fixture, 'root')!;
    // Some touch browsers never focus a button, so the click alone has to open it.
    const tap = (): void => {
      pointer(root, 'pointerenter', 'touch');
      pointer(root, 'pointerleave', 'touch');
      button(fixture).click();
      vi.advanceTimersByTime(1000);
    };
    tap();
    expect(isOpen(fixture)).toBe(true);
    tap();
    expect(isOpen(fixture)).toBe(true);
    outside.click();
    expect(isOpen(fixture)).toBe(false);
  });

  it.each(['click', 'hover'])('closes a %s popover on Escape, alone, with the focus back on the button', (trigger) => {
    const fixture = mount({ trigger });
    const heard = vi.fn();
    document.addEventListener('keydown', heard);
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    slot(fixture, 'panel')!.focus();

    expect(escape().defaultPrevented).toBe(true);
    expect(isOpen(fixture)).toBe(false);
    expect(document.activeElement).toBe(button(fixture));
    expect(heard).not.toHaveBeenCalled();

    expect(escape().defaultPrevented).toBe(false);
    document.removeEventListener('keydown', heard);
  });

  it('closes the last opened of two on Escape, then the other', () => {
    const first = mount();
    const second = mount({ trigger: 'hover' });
    button(first).click();
    expect(isOpen(first)).toBe(true);
    pointer(slot(second, 'root')!, 'pointerenter');
    expect(isOpen(second)).toBe(true);

    escape();
    expect([isOpen(first), isOpen(second)]).toEqual([true, false]);
    escape();
    expect(isOpen(first)).toBe(false);
  });

  it('leaves the focus where the user is writing when Escape closes a hovered popover', () => {
    const fixture = mount({ trigger: 'hover' });
    outside.focus();
    pointer(slot(fixture, 'root')!, 'pointerenter');
    expect(isOpen(fixture)).toBe(true);
    escape();
    expect(isOpen(fixture)).toBe(false);
    expect(document.activeElement).toBe(outside);
  });

  it('closes on a click outside, not on one inside, and with its close button', () => {
    const fixture = mount();
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    slot(fixture, 'content')!.click();
    expect(isOpen(fixture)).toBe(true);
    outside.click();
    expect(isOpen(fixture)).toBe(false);

    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    slot(fixture, 'close')!.querySelector('button')!.click();
    expect(isOpen(fixture)).toBe(false);
    expect(document.activeElement).toBe(button(fixture));
  });

  it('goes to the top layer, by its placement, and flips where it does not fit', () => {
    const shown = vi.fn();
    Object.defineProperty(HTMLElement.prototype, 'showPopover', { configurable: true, value: shown });
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(500, 400, 60, 20));
    try {
      const fixture = mount({ placement: 'right-start' });
      button(fixture).click();
      expect(isOpen(fixture)).toBe(true);
      const panel = slot(fixture, 'panel')!;
      expect(shown).toHaveBeenCalledTimes(1);
      expect([panel.dataset['side'], panel.style.left, panel.style.top]).toEqual(['right', '568px', '400px']);
      fixture.destroy();

      rect.mockReturnValue(new DOMRect(500, 50, 60, 20));
      const other = mount({ placement: undefined });
      button(other).click();
      expect(isOpen(other)).toBe(true);
      expect(slot(other, 'panel')!.dataset['side']).toBe('bottom');
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    }
  });

  it('follows its trigger while it is open, and cuts a panel taller than the room', async () => {
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(document.documentElement, 'clientHeight', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(200);
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(500, 400, 60, 20));
    const fixture = mount({ placement: 'bottom' });
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    const panel = slot(fixture, 'panel')!;
    expect([panel.style.top, panel.style.maxHeight]).toEqual(['428px', '']);

    // No event tells it: the page scrolled, or text above the block arrived.
    rect.mockReturnValue(new DOMRect(500, 300, 60, 20));
    await vi.waitFor(() => expect(panel.style.top).toBe('328px'));

    height.mockReturnValue(420);
    rect.mockReturnValue(new DOMRect(500, 390, 60, 20));
    await vi.waitFor(() => expect(panel.style.maxHeight).toBe('370px'));
  });

  it('stops following the trigger and listening when it is destroyed open', () => {
    const removed = vi.spyOn(document, 'removeEventListener');
    const cancelled = vi.spyOn(globalThis, 'cancelAnimationFrame');
    const fixture = mount();
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    fixture.destroy();
    expect(removed.mock.calls.map(([type]) => type)).toEqual(expect.arrayContaining(['keydown', 'click']));
    expect(cancelled).toHaveBeenCalled();
  });

  it('stays open in a message that goes on after the block', () => {
    const spec = { items: [{ type: 'popover', label: 'Help', content: 'More about it' }] };
    const block = `\`\`\`decaf-ui\n${JSON.stringify(spec)}\n\`\`\`\n`;
    const fixture = TestBed.createComponent(DcfHarnessGenUiFenceComponent);
    fixture.componentRef.setInput('text', block);
    fixture.componentRef.setInput('context', { sessionId: 's', blockId: 'b', specId: 'p' });
    fixture.detectChanges();
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);

    fixture.componentRef.setInput('text', `${block}And the text goes on.`);
    fixture.detectChanges();
    expect(el(fixture).textContent).toContain('And the text goes on.');
    expect(isOpen(fixture)).toBe(true);
  });

  it('draws every theme slot', () => {
    const fixture = mount();
    button(fixture).click();
    expect(isOpen(fixture)).toBe(true);
    for (const [name, classes] of Object.entries(genuiPopoverTheme)) {
      const tokens = classes.split(' ');
      const found = [...el(fixture).querySelectorAll('*')].some((node) => tokens.every((token) => node.classList.contains(token)));
      expect(found, name).toBe(true);
    }
  });

  it('has the shared surface, joins the caller classes, follows the dark palette and is registered', () => {
    const fixture = mount({ className: 'caller-class' });
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(fixture.componentInstance[name]), name).toBe(true);
    }
    mediaDark.set(true);
    fixture.detectChanges();

    expect(slot(fixture, 'root')!.classList.contains('caller-class')).toBe(true);
    expect(el(fixture).classList.contains('dcf-palette-dark')).toBe(true);
    expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-popover').constructor).toBe(DcfHarnessGenUiPopoverComponent);
  });
});
