/**
 * @module harness-workspaces/ui/components/folder-browser/folder-browser.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessWorkspacesFolderBrowserComponent}:
 * directory listing, Git badges, breadcrumb with `~` and middle cut, navigation, inline folder
 * creation, keyboard model, loading/empty/refused/cut states, path typing, theme slots, axe and
 * that the new-workspace dialog draws this shared component.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { I18nParser, NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { expectNoAxeViolations } from '@harness/testing/harness-ui-testing';
import { createHarnessApi } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { DcfHarnessWorkspacesFolderBrowserComponent } from './folder-browser.component';
import { folderBrowserTheme } from './theme';
import { DcfHarnessNewWorkspaceDialogComponent } from '../harness-new-workspace-dialog/harness-new-workspace-dialog.component';

const TRANSLATIONS = {
  harness: {
    common: { cancel: 'Cancel' },
    workspaces: {
      field: {
        browse: 'Browse folders',
        useFolder: 'Use this folder',
        newFolder: 'New folder name',
        createFolder: 'Create folder',
      },
      picker: {
        up: 'Up one folder',
        path: 'Folder path',
        list: 'Folders',
        git: 'Git',
        empty: 'No folders here.',
        loading: 'Loading folders…',
        truncated: 'Only the first {count} folders are shown.',
        newFolder: 'New folder',
      },
    },
  },
};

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
      providers: [{ provide: HarnessUiApi, useValue: api }, provideRouter([]), provideTranslateService({ parser: provideTranslateParser(I18nParser) }), mediaProvider()],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', TRANSLATIONS);
    translate.use('en');
  }

  beforeEach(() => {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    configure();
  });

  afterEach(() => {
    vi.useRealTimers();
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

  function typeFolderName(fixture: ComponentFixture<unknown>, value: string): void {
    const input = byTestId(fixture, 'new-workspace-browser-folder-name')?.querySelector('input');
    expect(input, 'new folder input').toBeTruthy();
    input!.value = value;
    input!.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function listing(path: string, entries: unknown[] = [], extra: Record<string, unknown> = {}) {
    return { path, entries, truncated: false, home: '/home/voce', ...extra };
  }

  it('lists visible directories only, with Git badges the server reports', () => {
    api.workspacePickerList.mockReturnValue(
      of(
        listing('/home/voce/projetos', [
          { name: 'docs', type: 'directory' },
          { name: 'repo', type: 'directory', git: true },
          { name: '.git', type: 'directory' },
          { name: 'notes.txt', type: 'file' },
        ])
      )
    );
    const fixture = mount({ path: '/home/voce/projetos' });
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/voce/projetos');
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-repo')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-.git')).toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-notes.txt')).toBeNull();
    const repo = byTestId(fixture, 'new-workspace-browser-entry-repo');
    expect(repo?.textContent).toContain('Git');
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')?.textContent).not.toContain('Git');
  });

  it('shows the path as clickable breadcrumbs with ~ for the home and the last one stronger', () => {
    api.workspacePickerList.mockReturnValue(
      of(listing('/home/voce/projetos/loja', [{ name: 'api', type: 'directory' }]))
    );
    const fixture = mount({ path: '/home/voce/projetos/loja' });
    const crumbs = Array.from(root(fixture).querySelectorAll<HTMLButtonElement>('[data-testid^="new-workspace-browser-crumb-"] button'));
    expect(crumbs.map((crumb) => crumb.textContent?.trim())).toEqual(['~', 'projetos', 'loja']);
    expect(crumbs[crumbs.length - 1].classList.contains('font-medium')).toBe(true);
    expect(crumbs[0].classList.contains('font-medium')).toBe(false);
    const separators = root(fixture).querySelectorAll('[data-testid="new-workspace-browser"] header nav span');
    expect(Array.from(separators).map((node) => node.textContent?.trim())).toEqual(['/', '/']);
    crumbs[0].click();
    fixture.detectChanges();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/voce');
  });

  it('cuts the middle of a long breadcrumb with an ellipsis', () => {
    api.workspacePickerList.mockReturnValue(
      of(listing('/home/voce/um/caminho/muito/comprido/projetos', [{ name: 'api', type: 'directory' }]))
    );
    const fixture = mount({ path: '/home/voce/um/caminho/muito/comprido/projetos' });
    fixture.componentInstance.crumbsWidth.set(60);
    fixture.detectChanges();
    const crumbs = Array.from(root(fixture).querySelectorAll<HTMLButtonElement>('[data-testid^="new-workspace-browser-crumb-"] button'));
    expect(crumbs.map((crumb) => crumb.textContent?.trim())).toEqual(['~', 'projetos']);
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser"] header nav')?.textContent).toContain('…');
  });

  it('lists the server root when no path is given', () => {
    api.workspacePickerList.mockReturnValue(of(listing('/home', [{ name: 'docs', type: 'directory' }])));
    const fixture = mount();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith(undefined);
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
  });

  it('goes into a folder and back up to the parent', () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of(listing(path ?? '/home', [{ name: 'docs', type: 'directory' }]))
    );
    const fixture = mount({ path: '/home' });
    clickTestId(fixture, 'new-workspace-browser-entry-docs');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/docs');
    clickTestId(fixture, 'new-workspace-browser-up');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home');
  });

  it('shows loading skeleton rows, then the listing', () => {
    const pending = new Subject<ReturnType<typeof listing>>();
    api.workspacePickerList.mockReturnValue(pending.asObservable());
    const fixture = mount({ path: '/home' });
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser-loading"]')?.textContent).toContain(
      'Loading folders…'
    );
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser-list"]')?.getAttribute('aria-busy')).toBe('true');
    expect(root(fixture).querySelectorAll('[data-testid="new-workspace-browser-list"] li[aria-hidden="true"]').length).toBe(4);
    pending.next(listing('/home', [{ name: 'docs', type: 'directory' }]));
    fixture.detectChanges();
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser-list"]')?.getAttribute('aria-busy')).toBeNull();
  });

  it('shows the empty state when the folder has no visible subfolder', () => {
    api.workspacePickerList.mockReturnValue(of(listing('/home/empty', [])));
    const fixture = mount({ path: '/home/empty' });
    expect(byTestId(fixture, 'new-workspace-browser-empty')?.textContent).toContain('No folders here.');
  });

  it('lists the nearest folder that exists when the chosen folder does not, and creates a folder there', () => {
    let created = false;
    api.workspacePickerList.mockImplementation((path?: string) => {
      if (path === '/home/me/new-project' && !created)
        return throwError(() => new Error('This folder does not exist'));
      if (path === '/home/me')
        return of(listing('/home/me', [{ name: 'other', type: 'directory' }]));
      return of(listing(path ?? '/home', []));
    });
    api.workspacePickerCreate.mockImplementation(() => {
      created = true;
      return of('/home/me/new-project');
    });
    const fixture = mount({ path: '/home/me/new-project' });
    // The nearest folder that exists is listed; the message of the refused path stays.
    expect(byTestId(fixture, 'new-workspace-browser-entry-other')).not.toBeNull();
    expect(root(fixture).querySelector('[role="alert"]')?.textContent).toContain('This folder does not exist');
    expect(fixture.componentInstance.browsePath()).toBe('/home/me');
    // New folder works in that folder and creates the folder that was typed.
    clickTestId(fixture, 'new-workspace-browser-new');
    typeFolderName(fixture, 'new-project');
    clickTestId(fixture, 'new-workspace-browser-create');
    expect(api.workspacePickerCreate).toHaveBeenCalledWith('/home/me', 'new-project');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/me/new-project');
    expect(root(fixture).querySelector('[role="alert"]')).toBeNull();
  });

  it('shows an alert when listing fails', () => {
    api.workspacePickerList.mockReturnValue(throwError(() => new Error('denied')));
    const fixture = mount();
    const alert = root(fixture).querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('denied');
    expect(byTestId(fixture, 'new-workspace-browser-use')?.querySelector('button')?.disabled).toBe(true);
  });

  it('notes a cut list when the server reports truncated entries', () => {
    api.workspacePickerList.mockReturnValue(
      of(listing('/home/big', [{ name: 'docs', type: 'directory' }], { truncated: true }))
    );
    const fixture = mount({ path: '/home/big' });
    expect(root(fixture).textContent).toContain('Only the first 1 folders are shown.');
  });

  it('emits useEvent with the listed path', () => {
    api.workspacePickerList.mockReturnValue(of(listing('/home/projetos', [])));
    const fixture = mount({ path: '/home/projetos' });
    const used: string[] = [];
    fixture.componentInstance.useEvent.subscribe((path) => used.push(path));
    clickTestId(fixture, 'new-workspace-browser-use');
    expect(used).toEqual(['/home/projetos']);
  });

  it('turns New folder into an inline name, create and cancel row', () => {
    api.workspacePickerList.mockImplementation((path?: string) => of(listing(path ?? '/home', [])));
    api.workspacePickerCreate.mockReturnValue(of('/home/fresh'));
    const fixture = mount({ path: '/home' });
    expect(byTestId(fixture, 'new-workspace-browser-folder-name')).toBeNull();
    clickTestId(fixture, 'new-workspace-browser-new');
    expect(byTestId(fixture, 'new-workspace-browser-folder-name')).not.toBeNull();
    typeFolderName(fixture, 'fresh');
    clickTestId(fixture, 'new-workspace-browser-create');
    expect(api.workspacePickerCreate).toHaveBeenCalledWith('/home', 'fresh');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/fresh');
    expect(fixture.componentInstance.newFolderName()).toBe('');
    expect(byTestId(fixture, 'new-workspace-browser-folder-name')).toBeNull();

    clickTestId(fixture, 'new-workspace-browser-new');
    typeFolderName(fixture, 'throw-away');
    clickTestId(fixture, 'new-workspace-browser-cancel-create');
    expect(byTestId(fixture, 'new-workspace-browser-folder-name')).toBeNull();
    expect(api.workspacePickerCreate).toHaveBeenCalledTimes(1);
  });

  it('creates the folder on Enter in the inline name field', () => {
    api.workspacePickerList.mockImplementation((path?: string) => of(listing(path ?? '/home', [])));
    api.workspacePickerCreate.mockReturnValue(of('/home/enter'));
    const fixture = mount({ path: '/home' });
    clickTestId(fixture, 'new-workspace-browser-new');
    typeFolderName(fixture, 'enter');
    const input = byTestId(fixture, 'new-workspace-browser-folder-name')!.querySelector('input')!;
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(api.workspacePickerCreate).toHaveBeenCalledWith('/home', 'enter');
  });

  it('moves the list when the host field names an existing folder and keeps it otherwise', () => {
    vi.useFakeTimers();
    api.workspacePickerList.mockImplementation((path?: string) => {
      if (path === '/missing') return throwError(() => new Error('not found'));
      if (path === '/home/outra') return of(listing('/home/outra', [{ name: 'novo', type: 'directory' }]));
      return of(listing(path ?? '/home', [{ name: 'docs', type: 'directory' }]));
    });
    const fixture = mount({ path: '/home' });
    fixture.componentRef.setInput('path', '/home/outra');
    fixture.detectChanges();
    vi.advanceTimersByTime(250);
    fixture.detectChanges();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/outra');
    expect(byTestId(fixture, 'new-workspace-browser-entry-novo')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).toBeNull();

    fixture.componentRef.setInput('path', '/missing');
    fixture.detectChanges();
    vi.advanceTimersByTime(250);
    fixture.detectChanges();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/missing');
    expect(byTestId(fixture, 'new-workspace-browser-entry-novo')).not.toBeNull();
    expect(root(fixture).querySelector('[role="alert"]')).toBeNull();
  });

  it('moves through the list with the arrow keys, goes up on Backspace and enters on the row button', async () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of(
        listing(path ?? '/home', [
          { name: 'alpha', type: 'directory' },
          { name: 'beta', type: 'directory' },
          { name: 'gamma', type: 'directory' },
        ])
      )
    );
    const fixture = mount({ path: '/home' });
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement?.textContent).toContain('alpha');
    });
    const list = byTestId(fixture, 'new-workspace-browser-list')!;
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(document.activeElement?.textContent).toContain('beta');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(document.activeElement?.textContent).toContain('alpha');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(document.activeElement?.textContent).toContain('gamma');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }));
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/');
    list.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    clickTestId(fixture, 'new-workspace-browser-entry-gamma');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/gamma');
  });

  it('closes alone on Escape and ignores an Escape already handled', () => {
    api.workspacePickerList.mockReturnValue(of(listing('/home', [])));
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

  it('renders every theme slot through the DOM', () => {
    const pending = new Subject<ReturnType<typeof listing>>();
    api.workspacePickerList.mockReturnValue(pending.asObservable());
    const fixture = mount({ path: '/home/voce/projetos/loja' });
    const expectSlot = (slot: string): void => {
      const tokens = slot.split(/\s+/).filter(Boolean);
      const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
        tokens.every((token) => candidate.classList.contains(token))
      );
      expect(rendered, `theme slot classes: ${slot}`).toBeTruthy();
    };
    expectSlot(folderBrowserTheme.browser);
    expectSlot(folderBrowserTheme.toolbar);
    expectSlot(folderBrowserTheme.upButton);
    expectSlot(folderBrowserTheme.crumbs);
    expectSlot(folderBrowserTheme.button);
    expectSlot(folderBrowserTheme.list);
    expectSlot(folderBrowserTheme.skeletonIcon);
    expectSlot(folderBrowserTheme.skeletonBar);
    expectSlot(folderBrowserTheme.footer);
    expectSlot(folderBrowserTheme.newFolder);
    expectSlot(folderBrowserTheme.hint);

    pending.next(listing('/home/voce/projetos/loja', [{ name: 'repo', type: 'directory', git: true }]));
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.crumb);
    expectSlot(folderBrowserTheme.crumbLast);
    expectSlot(folderBrowserTheme.crumbSeparator);
    expectSlot(folderBrowserTheme.entryHost);
    expectSlot(folderBrowserTheme.entry);
    expectSlot(folderBrowserTheme.entryIcon);
    expectSlot(folderBrowserTheme.entryName);
    expectSlot(folderBrowserTheme.gitBadge);
    expectSlot(folderBrowserTheme.chevron);
    fixture.componentInstance.crumbsWidth.set(30);
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.crumbEllipsis);

    fixture.componentInstance.handleStartCreate();
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.createRow);
    expectSlot(folderBrowserTheme.createInput);

    fixture.componentInstance.browseEntries.set([]);
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.state);
    fixture.componentInstance.browseError.set('boom');
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.error);
    fixture.componentInstance.browseError.set(null);
    fixture.componentInstance.browseTruncated.set(true);
    fixture.componentInstance.browseEntries.set([{ name: 'docs', type: 'directory' }]);
    fixture.detectChanges();
    expectSlot(folderBrowserTheme.notice);
  });

  it('has no WCAG A/AA axe violations in the open picker', async () => {
    api.workspacePickerList.mockReturnValue(
      of(listing('/home/voce/projetos', [{ name: 'repo', type: 'directory', git: true }]))
    );
    const fixture = mount({ path: '/home/voce/projetos' });
    await expectNoAxeViolations(root(fixture));
  });

  it('the dialog draws the shared folder browser', () => {
    TestBed.resetTestingModule();
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.workspacePickerList.mockReturnValue(of(listing('/home', [{ name: 'docs', type: 'directory' }])));
    TestBed.configureTestingModule({
      imports: [DcfHarnessNewWorkspaceDialogComponent],
      providers: [{ provide: HarnessUiApi, useValue: api }, provideRouter([]), provideTranslateService({ parser: provideTranslateParser(I18nParser) }), mediaProvider()],
    });
    const fixture = TestBed.createComponent(DcfHarnessNewWorkspaceDialogComponent);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();
    clickTestId(fixture, 'new-workspace-browse');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-browser-entry-docs')).not.toBeNull();
  });
});
