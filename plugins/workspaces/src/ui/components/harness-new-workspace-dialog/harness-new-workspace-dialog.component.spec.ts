/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessNewWorkspaceDialogComponent}: open/close
 * through the `open` model, form reset, project catalog, create (with and without a project),
 * create failure, cancel/Escape/backdrop, the folder browser, every `theme.ts` slot through the
 * DOM, focus, the `IDecafComponent` surface, and the dark palette reaction.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfHarnessNewWorkspaceDialogComponent } from './harness-new-workspace-dialog.component';
import type { WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { createHarnessApi, projectView, workspaceView } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { harnessNewWorkspaceDialogTheme } from './theme';

// `harness-ui-testing` is not used here: it imports `axe-core`, which this package does not install.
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

describe('DcfHarnessNewWorkspaceDialogComponent', () => {
  let api: Record<HarnessApiMethod, Mock>;

  beforeEach(() => {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    TestBed.configureTestingModule({
      imports: [DcfHarnessNewWorkspaceDialogComponent],
      providers: [{ provide: HarnessUiApi, useValue: api }, provideRouter([]), provideTranslateService(), mediaProvider()],
    });
  });

  function harnessRoot(fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = { open: true }): ComponentFixture<DcfHarnessNewWorkspaceDialogComponent> {
    const fixture = TestBed.createComponent(DcfHarnessNewWorkspaceDialogComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  }

  function byTestId<T extends HTMLElement = HTMLElement>(
    fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>,
    testId: string
  ): T | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function clickTestId(fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>, testId: string): void {
    const button = byTestId(fixture, testId)?.querySelector('button');
    expect(button, `inner button of ${testId}`).toBeTruthy();
    button!.click();
    fixture.detectChanges();
  }

  function expectSlotRendered(fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>, classes: string): void {
    const tokens = classes.split(/\s+/).filter(Boolean);
    const rendered = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
      tokens.every((token) => candidate.classList.contains(token))
    );
    expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
  }

  it('renders nothing while closed and the labelled modal dialog when opened', () => {
    const fixture = mount({ open: false });
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
    expect(api.projects).not.toHaveBeenCalled();

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    const dialog = byTestId(fixture, 'new-workspace-form');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    const labelledBy = dialog?.getAttribute('aria-labelledby') ?? '';
    expect(harnessRoot(fixture).querySelector(`[id="${labelledBy}"]`)?.textContent?.trim()).toBeTruthy();
    expect(api.projects).toHaveBeenCalledTimes(1);
  });

  it('moves focus into the dialog when it opens', async () => {
    const fixture = mount();
    await fixture.whenStable();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(byTestId(fixture, 'new-workspace-form'));
    });
  });

  it('offers the "no project" entry plus the loaded project catalog', () => {
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Alpha', key: 'ALP' })]));
    const fixture = mount();
    expect(fixture.componentInstance.projectOptions().map((option) => option.value)).toEqual(['', 'p1']);
    expect(fixture.componentInstance.projectOptions()[1].text).toBe('Alpha (ALP)');
  });

  it('creates a workspace, emits createdEvent and closes', () => {
    const created = workspaceView({ workspaceId: 'ws-9', title: 'New one' });
    api.createWorkspace.mockReturnValue(of({ workspace: created, created: true }));
    const fixture = mount();
    const emitted: WorkspaceView[] = [];
    fixture.componentInstance.createdEvent.subscribe((workspace) => emitted.push(workspace));

    fixture.componentInstance.newPath.set(' /work/new ');
    fixture.componentInstance.newTitle.set('New one');
    fixture.detectChanges();
    clickTestId(fixture, 'new-workspace-submit');

    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/work/new', title: 'New one' });
    expect(api.assignProjectWorkspace).not.toHaveBeenCalled();
    expect(emitted).toEqual([created]);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
  });

  it('shows an inline error tied to the path input when submitted without a path', () => {
    const fixture = mount();
    clickTestId(fixture, 'new-workspace-submit');
    expect(api.createWorkspace).not.toHaveBeenCalled();
    const error = byTestId(fixture, 'new-workspace-path-error');
    const alert = error?.querySelector('[role="alert"]');
    expect(alert).toBeTruthy();
    expect(byTestId(fixture, 'new-workspace-path')?.querySelector('input')?.getAttribute('aria-describedby')).toBe(
      alert?.id
    );
    expect(fixture.componentInstance.open()).toBe(true);

    fixture.componentInstance.handlePathInput('/work/new');
    fixture.detectChanges();
    expect(byTestId(fixture, 'new-workspace-path-error')).toBeNull();
  });

  it('keeps both footer actions enabled and ignores them while a creation is in flight', () => {
    const fixture = mount();
    const actions = byTestId(fixture, 'new-workspace-submit')?.parentElement;
    const order = Array.from(actions?.children ?? []).map((node) => node.getAttribute('data-testid'));
    expect(order).toEqual(['new-workspace-submit', 'new-workspace-cancel']);

    fixture.componentInstance.newPath.set('/work/new');
    fixture.componentInstance.creating.set(true);
    fixture.detectChanges();
    expect(byTestId(fixture, 'new-workspace-submit')?.querySelector('button')?.disabled).toBe(false);
    expect(byTestId(fixture, 'new-workspace-submit')?.getAttribute('aria-busy')).toBe('true');
    fixture.componentInstance.handleSubmit();
    expect(api.createWorkspace).not.toHaveBeenCalled();
  });

  it('assigns the selected project after creating', () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-9' }), created: true }));
    const fixture = mount();
    fixture.componentInstance.newPath.set('/work/new');
    fixture.componentInstance.newProjectId.set('p1');
    fixture.componentInstance.handleSubmit();
    expect(api.assignProjectWorkspace).toHaveBeenCalledWith('p1', 'ws-9');
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('keeps the dialog open with an alert when creation fails', () => {
    api.createWorkspace.mockReturnValue(throwError(() => new Error('bad path')));
    const fixture = mount();
    const emitted: WorkspaceView[] = [];
    fixture.componentInstance.createdEvent.subscribe((workspace) => emitted.push(workspace));
    fixture.componentInstance.newPath.set('/nope');
    fixture.componentInstance.handleSubmit();
    fixture.detectChanges();

    const error = byTestId(fixture, 'new-workspace-error');
    expect(error?.getAttribute('role')).toBe('alert');
    expect(error?.textContent).toContain('bad path');
    expect(fixture.componentInstance.open()).toBe(true);
    expect(fixture.componentInstance.creating()).toBe(false);
    expect(emitted).toEqual([]);
  });

  it('cancels with the Cancel button, emitting closeEvent', () => {
    const fixture = mount();
    let closed = 0;
    fixture.componentInstance.closeEvent.subscribe(() => closed++);
    clickTestId(fixture, 'new-workspace-cancel');
    expect(closed).toBe(1);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(api.createWorkspace).not.toHaveBeenCalled();
  });

  it('closes on Escape, closing the folder browser first when it is open', () => {
    api.workspacePickerList.mockReturnValue(
      of({ path: '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false, home: '/home' })
    );
    const fixture = mount();
    const dialog = byTestId(fixture, 'new-workspace-form')!;
    clickTestId(fixture, 'new-workspace-path-choose');
    expect(byTestId(fixture, 'folder-browser')).not.toBeNull();

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.browseOpen()).toBe(false);
    expect(fixture.componentInstance.open()).toBe(true);

    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('closes on a backdrop click but not on a click inside the dialog', () => {
    const fixture = mount();
    byTestId(fixture, 'new-workspace-form')!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(true);

    (harnessRoot(fixture).querySelector('[role="presentation"]') as HTMLElement).click();
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('does not cancel while a creation is in flight', () => {
    const fixture = mount();
    fixture.componentInstance.creating.set(true);
    fixture.componentInstance.handleCancel();
    expect(fixture.componentInstance.open()).toBe(true);
  });

  it('resets the form each time it reopens', () => {
    const fixture = mount();
    fixture.componentInstance.newPath.set('/old');
    fixture.componentInstance.newTitle.set('Old');
    fixture.componentInstance.createError.set('old error');
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(fixture.componentInstance.newPath()).toBe('');
    expect(fixture.componentInstance.newTitle()).toBe('');
    expect(fixture.componentInstance.createError()).toBeNull();
  });

  it('browses folders through the shared folder field: opens, goes in and up, creates one and uses one', () => {
    api.workspacePickerList.mockImplementation((path?: string) =>
      of({
        path: path ?? '/home',
        entries: [
          { name: 'docs', type: 'directory' },
          { name: 'notes.txt', type: 'file' },
        ],
        truncated: false,
        home: '/home',
      })
    );
    api.workspacePickerCreate.mockReturnValue(of('/home/fresh'));
    const fixture = mount();

    clickTestId(fixture, 'new-workspace-path-choose');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith(undefined);
    expect(byTestId(fixture, 'folder-browser-entry-docs')).not.toBeNull();
    expect(byTestId(fixture, 'folder-browser-entry-notes.txt')).toBeNull();
    const crumbs = Array.from(
      harnessRoot(fixture).querySelectorAll('[data-testid^="folder-browser-crumb-"] button')
    );
    expect(crumbs.map((crumb) => crumb.textContent?.trim())).toEqual(['~']);
    expect(byTestId(fixture, 'new-workspace-path-choose')?.querySelector('button')?.getAttribute('aria-expanded')).toBe(
      'true'
    );

    clickTestId(fixture, 'new-workspace-path-choose');
    expect(byTestId(fixture, 'folder-browser')).toBeNull();
    clickTestId(fixture, 'new-workspace-path-choose');

    clickTestId(fixture, 'folder-browser-entry-docs');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/docs');

    clickTestId(fixture, 'folder-browser-up');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home');

    clickTestId(fixture, 'folder-browser-new');
    const nameInput = byTestId(fixture, 'folder-browser-folder-name')?.querySelector('input');
    nameInput!.value = 'fresh';
    nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    clickTestId(fixture, 'folder-browser-create');
    expect(api.workspacePickerCreate).toHaveBeenCalledWith('/home', 'fresh');
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/fresh');

    clickTestId(fixture, 'folder-browser-use');
    expect(fixture.componentInstance.newPath()).toBe('/home/fresh');
    expect(byTestId(fixture, 'folder-browser')).toBeNull();
  });

  it('escape closes the folder picker and gives the focus back to Choose', () => {
    api.workspacePickerList.mockReturnValue(
      of({ path: '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false, home: '/home' })
    );
    const fixture = mount();
    clickTestId(fixture, 'new-workspace-path-choose');
    const dialog = byTestId(fixture, 'new-workspace-form')!;
    dialog.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(fixture.componentInstance.browseOpen()).toBe(false);
    expect(fixture.componentInstance.open()).toBe(true);
    expect(document.activeElement).toBe(byTestId(fixture, 'new-workspace-path-choose')?.querySelector('button'));
  });

  it('shows a browser alert when listing fails', () => {
    api.workspacePickerList.mockReturnValue(throwError(() => new Error('denied')));
    const fixture = mount();
    clickTestId(fixture, 'new-workspace-path-choose');
    const alert = byTestId(fixture, 'folder-browser')?.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('denied');
  });

  it('renders every theme slot through the DOM', () => {
    const theme = harnessNewWorkspaceDialogTheme;
    api.workspacePickerList.mockReturnValue(
      of({ path: '/work', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    const fixture = mount();
    fixture.componentInstance.createError.set('bad path');
    fixture.detectChanges();

    for (const slot of Object.values(theme)) {
      expectSlotRendered(fixture, slot);
    }
  });

  it('exposes the IDecafComponent surface', () => {
    const component = mount().componentInstance;
    for (const member of [component.className, component.uid, component.locale, component.refreshing, component.open]) {
      expect(isSignal(member)).toBe(true);
    }
    expect(component.uid()).toMatch(/^dcf-harness-new-workspace-dialog-/);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const fixture = mount();
    const host = harnessRoot(fixture);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });
});
