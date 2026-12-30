/**
 * @module for-angular/harness-ui/recovery/harness-recoverable-group/harness-recoverable-group.component.spec
 * @summary Unit and contract coverage for {@link HarnessRecoverableGroupComponent}
 * (SAA-4363 / SAA-4390): it renders nothing for an empty list, lists one
 * button per interrupted session with the `interrupted` badge, falls back to
 * the session id for a blank title, emits `openSession` with the id, paints
 * every `theme.ts` slot, exposes the `IDecafComponent` surface and follows the
 * dark palette.
 */
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';

import { NgxMediaService } from '@decaf-ts/for-angular';

import { HarnessRecoverableGroupComponent } from './harness-recoverable-group.component';
import type { SessionAutoResumeItem } from '../harness-recovery.types';
import { harnessRecoverableGroupTheme } from './theme';

function item(sessionId: string, overrides: Partial<SessionAutoResumeItem> = {}): SessionAutoResumeItem {
  return { sessionId, status: 'awaiting-decision', ...overrides };
}

function mount(items: readonly SessionAutoResumeItem[]): ComponentFixture<HarnessRecoverableGroupComponent> {
  const fixture = TestBed.createComponent(HarnessRecoverableGroupComponent);
  fixture.componentRef.setInput('items', items);
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<HarnessRecoverableGroupComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function byTestId(fixture: ComponentFixture<HarnessRecoverableGroupComponent>, id: string): HTMLElement | null {
  return root(fixture).querySelector(`[data-testid="${id}"]`);
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function expectSlotRendered(fixture: ComponentFixture<HarnessRecoverableGroupComponent>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

let mediaDark: WritableSignal<boolean>;

/** Media-service stub: records the dark signal and toggles the class on the host. */
function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
        host.nativeElement.classList.toggle(name, enabled),
    },
  };
}

describe('HarnessRecoverableGroupComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HarnessRecoverableGroupComponent],
      providers: [mediaProvider(), provideTranslateService()],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders nothing for an empty list', () => {
    const fixture = mount([]);

    expect(byTestId(fixture, 'recoverable-group')).toBeNull();
    expect(normalize(root(fixture).textContent)).toBe('');
  });

  it('renders one labelled row per interrupted session', () => {
    const fixture = mount([item('s-1', { title: 'Crashed deploy' }), item('s-2')]);

    const group = byTestId(fixture, 'recoverable-group');
    expect(group).not.toBeNull();
    expect(normalize(byTestId(fixture, 'recoverable-label')?.textContent)).toBe('Recoverable');

    const first = byTestId(fixture, 'recoverable-s-1');
    const second = byTestId(fixture, 'recoverable-s-2');
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    const firstButton = first!.querySelector<HTMLButtonElement>('button');
    const secondButton = second!.querySelector<HTMLButtonElement>('button');
    expect(firstButton).not.toBeNull();
    expect(secondButton).not.toBeNull();
    expect(firstButton!.getAttribute('title')).toBe('Crashed deploy');
    expect(normalize(first!.querySelector('[data-testid="recoverable-title"]')?.textContent)).toBe('Crashed deploy');
    expect(normalize(first!.querySelector('[data-testid="recoverable-badge"]')?.textContent)).toBe('interrupted');
    expect(normalize(second!.querySelector('[data-testid="recoverable-title"]')?.textContent)).toBe('s-2');
    expect(normalize(second!.querySelector('[data-testid="recoverable-badge"]')?.textContent)).toBe('interrupted');
  });

  it('uses the session id for a blank title', () => {
    const fixture = mount([item('session-blank', { title: '  ' })]);

    const host = byTestId(fixture, 'recoverable-session-blank')!;
    expect(normalize(host.querySelector('[data-testid="recoverable-title"]')?.textContent)).toBe('session-blank');
  });

  it('emits openSession with the chosen session id', () => {
    const fixture = mount([item('s-1', { title: 'One' }), item('s-2')]);

    const opened: string[] = [];
    fixture.componentInstance.openSession.subscribe((id) => opened.push(id));

    byTestId(fixture, 'recoverable-s-2')!.querySelector<HTMLButtonElement>('button')!.click();
    byTestId(fixture, 'recoverable-s-1')!.querySelector<HTMLButtonElement>('button')!.click();

    expect(opened).toEqual(['s-2', 's-1']);
  });

  it('renders every theme slot through the DOM from the theme constant', () => {
    const fixture = mount([item('s-1', { title: 'Crashed deploy' }), item('s-2')]);

    expect(Object.keys(harnessRecoverableGroupTheme)).toHaveLength(6);
    for (const slot of ['root', 'label', 'list', 'item', 'itemTitle', 'badge'] as const) {
      expectSlotRendered(fixture, harnessRecoverableGroupTheme[slot]);
    }
  });

  it('implements IDecafComponent and joins caller classes on the root slot', () => {
    const fixture = mount([item('s-1', { title: 'One' })]);
    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    const component = fixture.componentInstance;

    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(component[name]), name).toBe(true);
    }
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-recoverable-group-/);
    expect(component.elementClass()).toContain(harnessRecoverableGroupTheme.root);
    expect(component.elementClass()).toContain('caller-class');
    expect(byTestId(fixture, 'recoverable-group')!.classList.contains('caller-class')).toBe(true);

    const metadata = (
      HarnessRecoverableGroupComponent as unknown as {
        ɵcmp: { selectors: string[][]; outputs: Record<string, string> };
      }
    ).ɵcmp;
    expect(metadata.selectors).toEqual([['ngx-decaf-harness-recoverable-group']]);
    expect(Object.keys(metadata.outputs)).toEqual(expect.arrayContaining(['openSession']));
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const fixture = mount([item('s-1')]);
    const host = root(fixture);

    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(true);

    mediaDark.set(false);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);

    mediaDark.set(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
  });
});
