/**
 * @module harness-workspaces/ui/components/folder-browser/folder-browser.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessWorkspacesFolderBrowserComponent}:
 * directory listing, navigation, creation, folder use, Escape, failure alert, theme slots, and
 * that the new-workspace dialog draws this shared component.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { createHarnessApi } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { DcfHarnessWorkspacesFolderBrowserComponent } from './folder-browser.component';
import { folderBrowserTheme } from './theme';
import { DcfHarnessNewWorkspaceDialogComponent } from '../harness-new-workspace-dialog/harness-new-workspace-dialog.component';

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement> | HTMLElement | undefined, name: string, enabled: boolean) =>
        ((host as ElementRef<HTMLElement>)?.nativeElement ?? (host as HTMLElement | undefined))?.classList?.toggle(
          name,
          enabled
        ),
    },
  };
}

describe('DcfHarnessWorkspacesFolderBrowserComponent', () => {
  let api: Record<HarnessApiMethod, Mock>;

  function configure(): void {
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesFolderBrowserComponent],
      providers: [{ provide: HarnessUiApi, useValue: api }, provideRouter([]), provideTranslateService(), mediaProvider()],
    });
  }

  beforeEach(() => {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    configure();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(
    inputs: Record<string, unknown> = {}
  ): ComponentFixture<DcfHarnessWorkspacesFolderBrowserComponent> {
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesFolderBrowserComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  }

  function root(fixture: ComponentFixture<unknown>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function byTestId<T extends HTMLElement = HTMLElement>(fixture: ComponentFixture<unknown>, testId: string): T | null {
    return root(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function clickTestId(fixture: ComponentFixture<unknown>, testId: string): void {
    const button = byTestId(fixture, testId)?.querySelector('button');
    expect(button, `inner button of ${testId}`).toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  it('lists directories only from the given path', () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of({
        path: path ?? '/home',
        entries: [
          { name: 'docs', type: 'directory' },
          { name: 'notes.txt', type: 'file' },
        ],
        truncated: false,
      })
    );
    const fixture = mount({ path: '/home' });
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home');
    expect(byTestId(fixture, 'new-workspace-browser-path')?.textContent?.trim()).toBe('/home');
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-notes.txt')).toBeNull();
  });

  it('lists the server root when no path is given', () => {
    api.workspacePickerList.mockReturnValue(
      of({ path: '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    const fixture = mount();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith(undefined);
    expect(byTestId(fixture, 'new-workspace-browser-path')?.textContent?.trim()).toBe('/home');
  });

  it('goes into a folder and back up to the parent', () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of({ path: path ?? '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    const fixture = mount({ path: '/home' });
    clickTestId(fixture, 'new-workspace-browser-entry-docs');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/docs');
    clickTestId(fixture, 'new-workspace-browser-up');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home');
  });

  it('creates a folder under the listed directory and clears the name', () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of({ path: path ?? '/home', entries: [], truncated: false })
    );
    api.workspacePickerCreate.mockReturnValue(of('/home/fresh'));
    const fixture = mount({ path: '/home' });
    fixture.componentInstance.newFolderName.set('fresh');
    fixture.detectChanges();
    clickTestId(fixture, 'new-workspace-browser-create');
    expect(api.workspacePickerCreate).toHaveBeenCalledWith('/home', 'fresh');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/fresh');
    expect(fixture.componentInstance.newFolderName()).toBe('');
  });

  it('emits useEvent with the listed path', () => {
    api.workspacePickerList.mockReturnValue(of({ path: '/home/projetos', entries: [], truncated: false }));
    const fixture = mount({ path: '/home/projetos' });
    const used: string[] = [];
    fixture.componentInstance.useEvent.subscribe((path) => used.push(path));
    clickTestId(fixture, 'new-workspace-browser-use');
    expect(used).toEqual(['/home/projetos']);
  });

  it('closes alone on Escape and ignores an Escape already handled', () => {
    const fixture = mount();
    const closed: number[] = [];
    fixture.componentInstance.closeEvent.subscribe(() => closed.push(1));
    const handled = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    handled.preventDefault();
    document.dispatchEvent(handled);
    expect(closed).toEqual([]);

    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(event);
    expect(closed).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });

  it('shows an alert when listing fails', () => {
    api.workspacePickerList.mockReturnValue(throwError(() => new Error('denied')));
    const fixture = mount();
    const alert = root(fixture).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('denied');
  });

  it('renders every theme slot through the DOM', () => {
    api.workspacePickerList.mockReturnValue(
      of({ path: '/work', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    const fixture = mount({ path: '/work' });
    const expectSlot = (slot: string): void => {
      const tokens = slot.split(/\s+/).filter(Boolean);
      const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
        tokens.every((token) => candidate.classList.contains(token))
      );
      expect(rendered, `theme slot classes: ${slot}`).toBeTruthy();
    };
    for (const [name, slot] of Object.entries(folderBrowserTheme)) {
      if (name === 'error' || name === 'hint') continue;
      expectSlot(slot);
    }
    fixture.componentInstance.browseError.set('boom');
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.error);
    fixture.componentInstance.browseError.set(null);
    fixture.componentInstance.browseEntries.set([]);
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.hint);
  });

  it('the dialog draws the shared folder browser', () => {
    TestBed.resetTestingModule();
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.workspacePickerList.mockReturnValue(
      of({ path: '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    TestBed.configureTestingModule({
      imports: [DcfHarnessNewWorkspaceDialogComponent],
      providers: [{ provide: HarnessUiApi, useValue: api }, provideRouter([]), provideTranslateService(), mediaProvider()],
    });
    const fixture = TestBed.createComponent(DcfHarnessNewWorkspaceDialogComponent);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();
    clickTestId(fixture, 'new-workspace-browse');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-path')?.textContent?.trim()).toBe('/home');
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
  });
});
