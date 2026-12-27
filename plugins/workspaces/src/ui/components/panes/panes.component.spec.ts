/**
 * @module harness-workspaces/ui/components/panes/panes.component.spec
 * @summary Split panes on screen: two headings, focus, divider, narrow region, keys and close.
 */
import { Component, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { NgxTranslateService } from '@decaf-ts/for-angular';
import { TranslateService } from '@ngx-translate/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DcfHarnessPanesService } from '../../services/panes.service';
import type { DcfHarnessPaneInfo } from '../../services/panes.service';
import { HARNESS_PANES_CHAT, DcfHarnessWorkspacesPanesComponent } from './panes.component';
import { harnessWorkspacesPanesTheme } from './theme';

@Component({
  selector: 'ngx-test-panes-chat',
  standalone: true,
  template: '<div data-testid="stub-chat">chat</div>',
})
class StubChatComponent {}

class FakePanes {
  readonly revision = signal(0);
  readonly focus = signal(0);
  readonly drawing = new Map<number, boolean>();
  readonly dragged = new Map<number, boolean>();
  readonly conversations = new Map<number, { activeTitle: () => string }>();
  countValue = 1;
  paneInfos = vi.fn((): readonly DcfHarnessPaneInfo[] => {
    this.revision();
    return Array.from({ length: this.countValue }, (_, index) => ({
      index,
      workspaceId: 'ws-1',
      sessionId: index === 0 ? 'one' : 'two',
      focused: this.focus() === index,
      hasObjects: true,
    }));
  });
  focusedIndex = () => this.focus();
  injectorAt = vi.fn(() => ({}));
  conversationAt = vi.fn((index: number) => {
    let entry = this.conversations.get(index);
    if (!entry) {
      entry = { activeTitle: () => (index === 0 ? 'One' : 'Two') };
      this.conversations.set(index, entry);
    }
    return entry;
  });
  focusPane = vi.fn(async (index: number) => {
    this.focus.set(index);
    this.revision.update((value) => value + 1);
  });
  closePane = vi.fn(async (index: number) => {
    this.lastClosed = index;
    this.countValue = 1;
    this.focus.set(0);
    this.revision.update((value) => value + 1);
    return true;
  });
  lastClosed = -1;
  setScreen = vi.fn();
  markDrawn = vi.fn((index: number, drawn: boolean) => {
    this.drawing.set(index, drawn);
  });
}

describe('DcfHarnessWorkspacesPanesComponent', () => {
  let panes: FakePanes;

  const mount = (count = 2) => {
    panes.countValue = count;
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesPanesComponent],
      providers: [
        { provide: DcfHarnessPanesService, useValue: panes },
        { provide: HARNESS_PANES_CHAT, useValue: StubChatComponent },
        { provide: NgxTranslateService, useValue: { instant: (key: string) => key } },
        { provide: TranslateService, useValue: { instant: (key: string) => key, get: (key: string) => of(key), onLangChange: { subscribe: () => ({ unsubscribe: () => undefined }) } } },
      ],
    });
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesPanesComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    panes = new FakePanes();
  });

  it('C21 the focus follows the click and the keyboard', async () => {
    const fixture = mount(2);
    const second = fixture.nativeElement.querySelector('[data-pane-index="1"]') as HTMLElement;
    second.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(panes.focusPane).toHaveBeenCalledWith(1);
    const first = fixture.nativeElement.querySelector('[data-pane-index="0"]') as HTMLElement;
    first.dispatchEvent(new Event('focusin', { bubbles: true }));
    expect(panes.focusPane).toHaveBeenCalledWith(0);
  });

  it('C22 says which pane has the focus', async () => {
    const fixture = mount(2);
    fixture.componentInstance['regionWidth'].set(1000);
    fixture.detectChanges();
    await fixture.whenStable();
    const regions = [...fixture.nativeElement.querySelectorAll('[role="region"]')] as HTMLElement[];
    expect(regions).toHaveLength(2);
    expect(regions.map((region) => region.getAttribute('aria-current'))).toEqual(['true', null]);
    expect(regions.map((region) => region.getAttribute('aria-label'))).toEqual(['One', 'Two']);
    const close = fixture.nativeElement.querySelector('[data-testid="workspace-pane-close-0"]') as HTMLElement;
    expect(close.getAttribute('aria-label')).toContain('One');
    panes.focus.set(1);
    fixture.detectChanges();
    expect([...fixture.nativeElement.querySelectorAll('[role="region"]')].map((region: HTMLElement) => region.getAttribute('aria-current'))).toEqual([null, 'true']);
  });

  it('C23 the other heading keeps 4.5 to 1', () => {
    const classes = harnessWorkspacesPanesTheme.titleOther;
    expect(classes).toContain('--dcf-harness-fg-muted');
    expect(classes).not.toMatch(/opacity-|text-\[var\(--dcf-harness-fg-muted\)\]\/\d/);
    const luminance = (hex: string): number => {
      const value = hex.replace('#', '');
      const channels = [0, 2, 4].map((at) => parseInt(value.slice(at, at + 2), 16) / 255);
      const linear = channels.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    };
    const contrast = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    // oklch(0.48 0 0) has zero chroma; its cube is the relative luminance of the muted token.
    expect(contrast(luminance('#fafafa'), 0.48 ** 3)).toBeGreaterThanOrEqual(4.5);
    // dark: oklch(0.72 0.002 250) on #18191a
    expect(contrast(0.72 ** 3, luminance('#18191a'))).toBeGreaterThanOrEqual(4.5);
  });

  it('C25 one pane draws nothing new', () => {
    const fixture = mount(1);
    expect(fixture.nativeElement.querySelector('[data-testid="stub-chat"]')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('[role="region"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[data-testid="workspace-panes-divider"]')).toBeNull();
    expect(fixture.nativeElement.querySelector('[role="heading"]')).toBeNull();
  });

  it('C26 the divider keeps 360 px for each', () => {
    const fixture = mount(2);
    fixture.componentInstance['regionWidth'].set(1000);
    fixture.detectChanges();
    expect(fixture.componentInstance['firstWidth']()).toBe(500);
    fixture.componentInstance['handleResize'](100);
    expect(fixture.componentInstance['firstWidth']()).toBe(360);
    expect(fixture.componentInstance['secondWidth']()).toBe(639);
    fixture.componentInstance['handleResize'](999);
    expect(fixture.componentInstance['firstWidth']()).toBe(639);
    expect(fixture.componentInstance['secondWidth']()).toBe(360);
    fixture.componentInstance['ratio'].set(0.5);
    expect(fixture.componentInstance['firstWidth']()).toBe(500);
  });

  it('C27 shows one pane when there is no room', () => {
    const fixture = mount(2);
    fixture.componentInstance['regionWidth'].set(720);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="region"]')).toHaveLength(1);
    expect(fixture.nativeElement.querySelector('[data-testid="workspace-panes-show-other"]')).not.toBeNull();
    fixture.componentInstance['regionWidth'].set(721);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="region"]')).toHaveLength(2);
  });

  it('C31 the keys close the pane with the focus', async () => {
    const fixture = mount(2);
    fixture.componentInstance['regionWidth'].set(1000);
    fixture.detectChanges();
    const event = new KeyboardEvent('keydown', { code: 'KeyW', ctrlKey: true, altKey: true, bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    await fixture.whenStable();
    expect(panes.closePane).toHaveBeenCalledWith(0);
    panes.closePane.mockClear();
    const altGraph = new KeyboardEvent('keydown', { code: 'KeyW', ctrlKey: true, altKey: true });
    Object.defineProperty(altGraph, 'getModifierState', { value: () => true });
    document.dispatchEvent(altGraph);
    expect(panes.closePane).not.toHaveBeenCalled();
    panes.countValue = 1;
    panes.revision.update((value) => value + 1);
    fixture.detectChanges();
    document.dispatchEvent(event);
    expect(panes.closePane).not.toHaveBeenCalled();
  });
});
