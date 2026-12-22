/**
 * @module harness-ui/modal/harness-modal/harness-modal.component.spec
 * @summary Contract coverage for {@link DcfHarnessModalComponent}. Titles carry the check id of
 * the `harness-modal` spec they prove.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Component, ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfHarnessModalComponent } from '@harness/ui';
import { modalLayerCount, resetModalLayers } from './modal-layer-stack';
import { harnessModalTheme as theme } from './theme';

type PopoverElement = { showPopover?: () => void };

let mediaDark: WritableSignal<boolean>;
let showPopover: ReturnType<typeof vi.fn>;

/** Two sibling modals, the second opened from the first, plus the opener. */
@Component({
  imports: [DcfHarnessModalComponent],
  template: `
    @if (openerPresent()) {
      <button data-testid="opener">open</button>
    }
    @if (firstPresent()) {
      <ngx-decaf-harness-modal data-testid="first" title="First" [(open)]="first" (closeEvent)="closed.push('first')">
        <button data-testid="inner">inner</button>
        <a href="#x" data-testid="last">last</a>
      </ngx-decaf-harness-modal>
    }
    <ngx-decaf-harness-modal data-testid="second" title="Second" [(open)]="second" (closeEvent)="closed.push('second')">
      <span data-modal-autofocus data-testid="kit-host"><input data-testid="field" /></span>
    </ngx-decaf-harness-modal>
  `,
})
class StackHostComponent {
  readonly openerPresent = signal(true);
  readonly firstPresent = signal(true);
  readonly first = signal(false);
  readonly second = signal(false);
  readonly closed: string[] = [];
}

/** One modal with every slot behind a switch. */
@Component({
  imports: [DcfHarnessModalComponent],
  template: `
    <ngx-decaf-harness-modal
      [(open)]="open"
      title="Title"
      contentClassName="caller-body"
      titleClassName="caller-title"
      [headless]="headless()"
      (closeEvent)="closed.push(1)"
    >
      <i dcfModalTitleIcon data-testid="icon"></i>
      <button dcfModalActions data-testid="action">act</button>
      @if (body()) {
        @if (nested()) {
          <p data-testid="content">content</p>
        }
      }
      @if (footer()) {
        <div dcfModalFooter data-testid="foot">footer</div>
      }
    </ngx-decaf-harness-modal>
  `,
})
class SlotsHostComponent {
  readonly open = signal(true);
  readonly headless = signal(false);
  readonly body = signal(true);
  readonly nested = signal(true);
  readonly footer = signal(true);
  readonly closed: number[] = [];
}

describe('DcfHarnessModalComponent', () => {
  beforeEach(() => {
    resetModalLayers();
    mediaDark = signal(false);
    // jsdom has no Popover API and no layout.
    showPopover = vi.fn();
    (HTMLElement.prototype as PopoverElement).showPopover = showPopover as unknown as () => void;
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList);
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService(),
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
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', {
      harness: { modal: { close: 'Close it', expand: 'Expand it', collapse: 'Collapse it' } },
    });
    translate.use('en');
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as PopoverElement).showPopover;
  });

  function render<T>(type: new () => T): ComponentFixture<T> {
    const fixture = TestBed.createComponent(type);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    return fixture;
  }

  function mount(inputs: Record<string, unknown> = {}): {
    fixture: ComponentFixture<DcfHarnessModalComponent>;
    closed: () => number;
  } {
    const fixture = TestBed.createComponent(DcfHarnessModalComponent);
    document.body.appendChild(fixture.nativeElement);
    let count = 0;
    fixture.componentInstance.closeEvent.subscribe(() => count++);
    for (const [key, value] of Object.entries({ open: true, title: 'Title', ...inputs })) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    return { fixture, closed: () => count };
  }

  function byTestId<T extends HTMLElement = HTMLElement>(fixture: ComponentFixture<unknown>, testId: string): T | null {
    return (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
  }

  function dialogOf(fixture: ComponentFixture<unknown>, scope = ''): HTMLElement | null {
    return (fixture.nativeElement as HTMLElement).querySelector(`${scope} [role="dialog"]`);
  }

  function overlayOf(fixture: ComponentFixture<unknown>): HTMLElement {
    return (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[popover]')!;
  }

  function innerButton(fixture: ComponentFixture<unknown>, testId: string): HTMLButtonElement {
    return byTestId(fixture, testId)!.querySelector('button')!;
  }

  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.activeElement!): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  function expectClasses(element: Element | null, classes: string, present = true): void {
    for (const token of classes.split(/\s+/).filter(Boolean)) {
      expect(element?.classList.contains(token), `class ${token}`).toBe(present);
    }
  }

  describe('open, close and layering', () => {
    it('[C1] renders no dialog while closed', () => {
      const { fixture } = mount({ open: false });
      expect(dialogOf(fixture)).toBeNull();
      expect(overlayOf(fixture)).toBeNull();
      expect(modalLayerCount()).toBe(0);
    });

    it('[C2] renders one labelled modal dialog in a manual popover shown once', () => {
      const { fixture } = mount({ title: 'Settings' });
      const dialogs = (fixture.nativeElement as HTMLElement).querySelectorAll('[role="dialog"]');
      expect(dialogs.length).toBe(1);
      expect(dialogs[0].getAttribute('aria-modal')).toBe('true');
      expect(dialogs[0].getAttribute('aria-label')).toBe('Settings');
      expect(dialogs[0].closest('[popover="manual"]')).toBe(overlayOf(fixture));
      expect(showPopover).toHaveBeenCalledTimes(1);
      expect(showPopover.mock.contexts[0]).toBe(overlayOf(fixture));
      expectClasses(overlayOf(fixture), theme.overlay);
      expectClasses(dialogs[0], theme.dialog);
    });

    it('[C2] opens without the Popover API', () => {
      delete (HTMLElement.prototype as PopoverElement).showPopover;
      const { fixture } = mount();
      expect(document.activeElement).toBe(dialogOf(fixture));
    });

    it('[C2] leaves no native tooltip on the host for a static title', () => {
      const fixture = render(StackHostComponent);
      expect(byTestId(fixture, 'first')?.hasAttribute('title')).toBe(false);
    });

    it.each([
      ['the close button', (f: ComponentFixture<unknown>): void => innerButton(f, 'modal-close').click()],
      ['Escape', (): void => void press('Escape')],
      ['Escape with focus outside the dialog', (): void => void press('Escape', {}, document.body)],
      ['a mask click', (f: ComponentFixture<unknown>): void => overlayOf(f).click()],
    ])('[C3] closes once with %s', (_name, act) => {
      const { fixture, closed } = mount();
      act(fixture);
      act(fixture);
      fixture.detectChanges();
      expect(fixture.componentInstance.open()).toBe(false);
      expect(closed()).toBe(1);
      expect(dialogOf(fixture)).toBeNull();
    });

    it('[C3] stays open on a click inside the dialog', () => {
      const { fixture, closed } = mount();
      dialogOf(fixture)!.click();
      expect(fixture.componentInstance.open()).toBe(true);
      expect(closed()).toBe(0);
    });

    it('[C3] emits nothing when the caller closes it', () => {
      const { fixture, closed } = mount();
      fixture.componentRef.setInput('open', false);
      fixture.detectChanges();
      expect(dialogOf(fixture)).toBeNull();
      expect(closed()).toBe(0);
    });

    it('[C4] ignores an Escape an inner control already handled', () => {
      const { fixture, closed } = mount();
      const dialog = dialogOf(fixture)!;
      dialog.addEventListener('keydown', (event) => event.preventDefault());
      press('Escape', {}, dialog);
      expect(fixture.componentInstance.open()).toBe(true);
      expect(closed()).toBe(0);
    });

    it('[C5] closes only the modal opened last on each Escape', () => {
      const fixture = render(StackHostComponent);
      // Opened in reverse DOM order, so the order of opening decides and not the order in the page.
      fixture.componentInstance.second.set(true);
      fixture.detectChanges();
      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      press('Escape');
      fixture.detectChanges();
      expect(fixture.componentInstance.first()).toBe(false);
      expect(fixture.componentInstance.second()).toBe(true);
      press('Escape');
      expect(fixture.componentInstance.second()).toBe(false);
      expect(fixture.componentInstance.closed).toEqual(['first', 'second']);
    });

    it('[C6] focuses the dialog, or the control of the marked element', () => {
      const fixture = render(StackHostComponent);
      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      expect(document.activeElement).toBe(dialogOf(fixture, '[data-testid="first"]'));

      fixture.componentInstance.second.set(true);
      fixture.detectChanges();
      expect(document.activeElement).toBe(byTestId(fixture, 'field'));
    });

    it('[C7] wraps Tab and Shift+Tab inside the topmost modal', () => {
      const fixture = render(StackHostComponent);
      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      const close = innerButton(fixture, 'modal-close');
      const last = byTestId(fixture, 'last')!;

      last.focus();
      expect(press('Tab').defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(close);
      expect(press('Tab', { shiftKey: true }).defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(last);

      byTestId(fixture, 'inner')!.focus();
      expect(press('Tab').defaultPrevented).toBe(false);

      byTestId(fixture, 'opener')!.focus();
      press('Tab');
      expect(document.activeElement).toBe(close);

      dialogOf(fixture)!.focus();
      press('Tab', { shiftKey: true });
      expect(document.activeElement).toBe(last);

      fixture.componentInstance.second.set(true);
      fixture.detectChanges();
      const field = byTestId(fixture, 'field')!;
      field.focus();
      press('Tab');
      expect(document.activeElement).toBe(innerButton(fixture, 'second'));
    });

    it('[C8] returns focus to the opener, and tolerates an opener that is gone', () => {
      const fixture = render(StackHostComponent);
      const opener = byTestId(fixture, 'opener')!;
      opener.focus();
      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      expect(document.activeElement).not.toBe(opener);
      press('Escape');
      fixture.detectChanges();
      expect(document.activeElement).toBe(opener);

      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      fixture.componentInstance.openerPresent.set(false);
      fixture.detectChanges();
      press('Escape');
      expect(() => fixture.detectChanges()).not.toThrow();
      expect(dialogOf(fixture)).toBeNull();
    });

    it('[C9] writes data-shortcut-modal only when asked', () => {
      const { fixture } = mount();
      expect(dialogOf(fixture)!.hasAttribute('data-shortcut-modal')).toBe(false);
      fixture.componentRef.setInput('shortcutModal', 'x');
      fixture.detectChanges();
      expect(dialogOf(fixture)!.getAttribute('data-shortcut-modal')).toBe('x');
    });

    it('[C10] blurs the backdrop by default and not when backdropBlur is false', () => {
      const { fixture } = mount();
      expect(theme.overlayBlur).toContain('backdrop-blur');
      expectClasses(overlayOf(fixture), theme.overlayBlur);
      fixture.componentRef.setInput('backdropBlur', false);
      fixture.detectChanges();
      expect(overlayOf(fixture).className).not.toContain('backdrop-blur');
    });

    it('[C29] leaves the stack when destroyed while open', () => {
      const fixture = render(StackHostComponent);
      fixture.componentInstance.second.set(true);
      fixture.detectChanges();
      fixture.componentInstance.first.set(true);
      fixture.detectChanges();
      expect(modalLayerCount()).toBe(2);

      fixture.componentInstance.firstPresent.set(false);
      fixture.detectChanges();
      expect(modalLayerCount()).toBe(1);
      expect(fixture.componentInstance.closed).toEqual([]);
      press('Escape');
      fixture.detectChanges();
      expect(fixture.componentInstance.second()).toBe(false);
      expect(modalLayerCount()).toBe(0);
    });

    it('[C31] exposes the IDecafComponent surface and follows the dark palette', () => {
      const { fixture } = mount({ className: 'caller-class' });
      const component = fixture.componentInstance;
      const surface = [component.className, component.uid, component.locale, component.refreshing, component.enableDarkMode];
      for (const member of surface) expect(isSignal(member)).toBe(true);
      expect(component.uid()).toMatch(/^dcf-harness-modal-/);
      expectClasses(dialogOf(fixture), 'caller-class');

      const host = fixture.nativeElement as HTMLElement;
      expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
      mediaDark.set(true);
      fixture.detectChanges();
      expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
    });
  });

  describe('header, body and footer projection', () => {
    function isBefore(first: Element | null, second: Element | null): boolean {
      return !!(first!.compareDocumentPosition(second!) & Node.DOCUMENT_POSITION_FOLLOWING);
    }

    it('[C12] renders the title as the header h2, after the projected icon', () => {
      const fixture = render(SlotsHostComponent);
      const header = byTestId(fixture, 'modal-header')!;
      const heading = header.querySelector('h2');
      expect(heading?.textContent?.trim()).toBe('Title');
      expectClasses(heading, `${theme.title} caller-title`);
      expect(header.contains(byTestId(fixture, 'icon'))).toBe(true);
      expect(isBefore(byTestId(fixture, 'icon'), heading)).toBe(true);
    });

    it('[C13] renders the projected actions before the built-in buttons', () => {
      const fixture = render(SlotsHostComponent);
      const buttons = Array.from(byTestId(fixture, 'modal-controls')!.querySelectorAll('button'));
      expect(buttons).toEqual([byTestId(fixture, 'action'), innerButton(fixture, 'modal-close')]);
    });

    it('[C14] renders the description only when it has text', () => {
      const { fixture } = mount({ description: 'More' });
      const description = byTestId(fixture, 'modal-description');
      expect(description?.textContent?.trim()).toBe('More');
      expectClasses(description, theme.description);
      expect(isBefore((fixture.nativeElement as HTMLElement).querySelector('h2'), description)).toBe(true);
      expect(dialogOf(fixture)!.getAttribute('aria-describedby')).toBe(description!.id);
      for (const empty of [undefined, '']) {
        fixture.componentRef.setInput('description', empty);
        fixture.detectChanges();
        expect(byTestId(fixture, 'modal-description')).toBeNull();
        expect(dialogOf(fixture)!.hasAttribute('aria-describedby')).toBe(false);
      }
    });

    it('[C15] renders the body region only while default content is projected', () => {
      expect(byTestId(mount().fixture, 'modal-body')).toBeNull();

      const fixture = render(SlotsHostComponent);
      const body = byTestId(fixture, 'modal-body');
      expect(body?.contains(byTestId(fixture, 'content'))).toBe(true);
      expectClasses(body, `${theme.body} caller-body`);

      for (const [set, present] of [
        [(): void => fixture.componentInstance.nested.set(false), false],
        [(): void => fixture.componentInstance.nested.set(true), true],
        [(): void => fixture.componentInstance.body.set(false), false],
        [(): void => fixture.componentInstance.body.set(true), true],
      ] as const) {
        set();
        fixture.detectChanges();
        expect(byTestId(fixture, 'modal-body') !== null).toBe(present);
        expect(byTestId(fixture, 'content') !== null).toBe(present);
      }
    });

    it('[C16] renders the footer row after the body only while a footer is projected', () => {
      expect(byTestId(mount().fixture, 'modal-footer')).toBeNull();

      const fixture = render(SlotsHostComponent);
      const footer = byTestId(fixture, 'modal-footer');
      expect(footer?.contains(byTestId(fixture, 'foot'))).toBe(true);
      expectClasses(footer, theme.footer);
      expect(isBefore(byTestId(fixture, 'modal-body'), footer)).toBe(true);

      fixture.componentInstance.footer.set(false);
      fixture.detectChanges();
      expect(byTestId(fixture, 'modal-footer')).toBeNull();
      fixture.componentInstance.footer.set(true);
      fixture.detectChanges();
      expect(byTestId(fixture, 'modal-footer')?.textContent?.trim()).toBe('footer');
    });

    it('[C16] keeps the projected content across a close and reopen', () => {
      const fixture = render(SlotsHostComponent);
      const content = byTestId(fixture, 'content');
      fixture.componentInstance.open.set(false);
      fixture.detectChanges();
      expect(byTestId(fixture, 'content')).toBeNull();
      fixture.componentInstance.open.set(true);
      fixture.detectChanges();
      expect(byTestId(fixture, 'content')).toBe(content);
    });

    it('[C17] names the close button with the translation, or with closeLabel as given', () => {
      const { fixture } = mount();
      expect(innerButton(fixture, 'modal-close').getAttribute('aria-label')).toBe('Close it');
      fixture.componentRef.setInput('closeLabel', 'Dismiss');
      fixture.detectChanges();
      expect(innerButton(fixture, 'modal-close').getAttribute('aria-label')).toBe('Dismiss');
    });

    it('[C18] renders only the default content when headless, and still behaves as a modal', () => {
      const fixture = render(SlotsHostComponent);
      const host = fixture.componentInstance;
      host.open.set(false);
      host.headless.set(true);
      fixture.detectChanges();
      showPopover.mockClear();
      host.open.set(true);
      fixture.detectChanges();

      const dialog = dialogOf(fixture)!;
      expect(byTestId(fixture, 'content')?.parentElement).toBe(dialog);
      expect(dialog.querySelectorAll('*').length).toBe(1);
      expectClasses(dialog, theme.headless);
      for (const part of ['header', 'close', 'body', 'footer', 'resize-handle']) {
        expect(byTestId(fixture, `modal-${part}`), part).toBeNull();
      }
      expect(dialog.getAttribute('aria-label')).toBe('Title');
      expect(showPopover).toHaveBeenCalledTimes(1);
      expect(document.activeElement).toBe(dialog);

      const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
      handled.preventDefault();
      dialog.dispatchEvent(handled);
      expect(host.open()).toBe(true);
      press('Escape');
      fixture.detectChanges();
      expect(host.open()).toBe(false);
      host.open.set(true);
      fixture.detectChanges();
      overlayOf(fixture).click();
      expect(host.open()).toBe(false);
      expect(host.closed.length).toBe(2);
      fixture.detectChanges();

      host.headless.set(false);
      host.open.set(true);
      fixture.detectChanges();
      expect(byTestId(fixture, 'modal-body')?.contains(byTestId(fixture, 'content'))).toBe(true);
    });

    it('[C7] keeps focus on a dialog that has nothing to focus', () => {
      const { fixture } = mount({ headless: true });
      expect(press('Tab').defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(dialogOf(fixture));
    });
  });
});
