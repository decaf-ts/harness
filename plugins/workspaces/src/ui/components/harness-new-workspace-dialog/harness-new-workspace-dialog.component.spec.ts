/**
 * @module harness-workspaces/ui/components/harness-new-workspace-dialog/harness-new-workspace-dialog.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessNewWorkspaceDialogComponent}: open/close
 * through the `open` model and the shared modal (close button, Escape, backdrop), form reset,
 * project catalog, create (with and without a project), create failure, Cancel/Escape, the folder
 * field tree over the host directory routes, every `theme.ts` slot through the DOM, focus, the
 * `IDecafComponent` surface, and the dark palette reaction.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { TranslateService, provideTranslateParser, provideTranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { AngularEngineKeys, I18nParser, NgxMediaService } from '@decaf-ts/for-angular';
import { DcfHarnessNewWorkspaceDialogComponent } from './harness-new-workspace-dialog.component';
import type { WorkspaceView } from '@decaf-ts/harness-core/ui/common';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { createHarnessApi, projectView, workspaceView } from '@harness/testing/harness-fixtures';
import { en as appEn } from '@harness/testing/catalogs';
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
    api.hostDirectoryList.mockReturnValue(
      of({ path: '/home', entries: [{ name: 'docs', type: 'directory' }], truncated: false })
    );
    api.hostDirectoryCreate.mockReturnValue(of('/home/fresh'));
    api.hostDirectoryPickAvailable.mockReturnValue(of({ available: false }));
    api.hostDirectoryPick.mockReturnValue(of({ path: null }));
    TestBed.configureTestingModule({
      imports: [DcfHarnessNewWorkspaceDialogComponent],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        provideRouter([]),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        mediaProvider(),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', appEn);
    translate.use('en');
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

  async function settle(fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>): Promise<void> {
    for (let turn = 0; turn < 6; turn += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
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

  it('renders nothing while closed and the shared modal with title and description when opened', () => {
    const fixture = mount({ open: false });
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
    expect(api.projects).not.toHaveBeenCalled();

    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    fixture.detectChanges();
    const dialog = byTestId(fixture, 'dialog-dialog');
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBeTruthy();
    expect(byTestId(fixture, 'dialog-description')?.textContent?.trim()).toBeTruthy();
    expect(byTestId(fixture, 'dialog-close')).not.toBeNull();
    expect(byTestId(fixture, 'new-workspace-form')).not.toBeNull();
    expect(api.projects).toHaveBeenCalledTimes(1);
  });

  it('moves focus into the dialog when it opens', async () => {
    const fixture = mount();
    await fixture.whenStable();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(document.activeElement).toBe(byTestId(fixture, 'dialog-dialog'));
    });
  });

  it('offers the "no project" entry plus the loaded project catalog', () => {
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Alpha', key: 'ALP' })]));
    const fixture = mount();
    expect(fixture.componentInstance.projectOptions().map((option) => option.value)).toEqual(['', 'p1']);
    expect(fixture.componentInstance.projectOptions()[1].text).toBe('Alpha (ALP)');
  });

  it('creates a workspace, emits createdEvent and closes', async () => {
    const created = workspaceView({ workspaceId: 'ws-9', title: 'New one' });
    api.createWorkspace.mockReturnValue(of({ workspace: created, created: true }));
    const fixture = mount();
    const emitted: WorkspaceView[] = [];
    fixture.componentInstance.createdEvent.subscribe((workspace) => emitted.push(workspace));

    fixture.componentInstance.newPath.set(' /work/new ');
    fixture.componentInstance.newTitle.set('New one');
    fixture.detectChanges();
    clickTestId(fixture, 'new-workspace-submit');
    await settle(fixture);

    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/work/new', title: 'New one' });
    expect(api.assignProjectWorkspace).not.toHaveBeenCalled();
    expect(emitted).toEqual([created]);
    expect(fixture.componentInstance.open()).toBe(false);
    expect(byTestId(fixture, 'new-workspace-form')).toBeNull();
  });

  it('shows an inline error tied to the path input when submitted without a path', async () => {
    const fixture = mount();
    clickTestId(fixture, 'new-workspace-submit');
    await settle(fixture);
    expect(api.createWorkspace).not.toHaveBeenCalled();
    const field = byTestId(fixture, 'new-workspace-path');
    const alert = field?.querySelector('[role="alert"]');
    expect(alert).toBeTruthy();
    expect(field?.querySelector('input')?.getAttribute('aria-invalid')).toBe('true');
    expect(field?.querySelector('input')?.getAttribute('aria-describedby')).toBe(alert?.id);
    expect(fixture.componentInstance.open()).toBe(true);

    fixture.componentInstance.handlePathInput('/work/new');
    fixture.detectChanges();
    await settle(fixture);
    expect(byTestId(fixture, 'new-workspace-path')?.querySelector('[role="alert"]')).toBeNull();
  });

  it('aligns the footer actions to the end with Cancel first and Create Workspace second', () => {
    const fixture = mount();
    const footer = byTestId(fixture, 'dialog-footer')!;
    expect(footer.className).toContain('justify-end');
    // The shared dialog makes a class-less footer div transparent (`contents`), so its buttons are the row's items.
    const projected = footer.firstElementChild as HTMLElement | null;
    expect(projected?.hasAttribute('dcfdialogfooter')).toBe(true);
    expect(projected?.getAttribute('class')).toBeNull();
    const order = Array.from(footer.querySelectorAll<HTMLElement>('[data-testid^="new-workspace-"]')).map((node) =>
      node.getAttribute('data-testid')
    );
    expect(order).toEqual(['new-workspace-cancel', 'new-workspace-submit']);
    expect(byTestId(fixture, 'new-workspace-submit')?.querySelector('button')?.textContent?.trim().length).toBeGreaterThan(0);
  });

  it('keeps both footer actions enabled and ignores them while a creation is in flight', () => {
    const fixture = mount();
    fixture.componentInstance.newPath.set('/work/new');
    fixture.componentInstance.creating.set(true);
    fixture.detectChanges();
    expect(byTestId(fixture, 'new-workspace-submit')?.querySelector('button')?.disabled).toBe(false);
    expect(byTestId(fixture, 'new-workspace-submit')?.getAttribute('aria-busy')).toBe('true');
    expect(byTestId(fixture, 'dialog-close')?.querySelector('button')?.disabled).toBe(true);
    fixture.componentInstance.handleSubmit();
    fixture.componentInstance.handleCancel();
    expect(api.createWorkspace).not.toHaveBeenCalled();
    expect(fixture.componentInstance.open()).toBe(true);
  });

  it('[C11] names a project chosen by hand in the create request', () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-9' }), created: true }));
    const fixture = mount();
    fixture.componentInstance.newPath.set('/work/new');
    fixture.componentInstance.handleProjectChange('p1');
    fixture.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/work/new', projectId: 'p1' });
    expect(api.assignProjectWorkspace).not.toHaveBeenCalled();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('fills the project select with the suggestion and says why under it', async () => {
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Decaf', key: 'DEC' })]));
    api.projectSuggestion.mockReturnValue(of({ projectId: 'p1', reason: 'folder' }));
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(fixture);

    expect(api.projectSuggestion).toHaveBeenLastCalledWith('/work/decaf/lib');
    expect(fixture.componentInstance.newProjectId()).toBe('p1');
    const note = byTestId(fixture, 'new-workspace-project-note');
    expect(note?.getAttribute('role')).toBe('status');
    expect(note?.textContent?.trim()).toBe('Its folder is inside Decaf');

    api.projectSuggestion.mockReturnValue(of({ projectId: 'p1', reason: 'repository' }));
    fixture.componentInstance.handlePathCommit('/work/other');
    await settle(fixture);
    expect(byTestId(fixture, 'new-workspace-project-note')?.textContent?.trim()).toBe('Same repository owner as Decaf');

    fixture.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/work/other', projectId: 'p1' });
  });

  it('never changes a project chosen by hand', async () => {
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Decaf', key: 'DEC' })]));
    api.projectSuggestion.mockReturnValue(of({ projectId: 'p1', reason: 'folder' }));
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handleProjectChange('');
    fixture.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(fixture);

    expect(api.projectSuggestion).not.toHaveBeenCalled();
    expect(fixture.componentInstance.newProjectId()).toBe('');
    expect(byTestId(fixture, 'new-workspace-project-note')).toBeNull();
  });

  it('drops a late suggestion answer for an older path', async () => {
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Old', key: 'OLD' }), projectView({ id: 'p2', name: 'New', key: 'NEW' })]));
    const old = new Subject<{ projectId: string; reason: 'folder' } | null>();
    const fresh = new Subject<{ projectId: string; reason: 'folder' } | null>();
    api.projectSuggestion.mockReturnValueOnce(old.asObservable()).mockReturnValueOnce(fresh.asObservable());
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handlePathCommit('/work/old');
    fixture.componentInstance.handlePathCommit('/work/new');
    fresh.next({ projectId: 'p2', reason: 'folder' });
    fresh.complete();
    await settle(fixture);
    old.next({ projectId: 'p1', reason: 'folder' });
    old.complete();
    await settle(fixture);

    expect(fixture.componentInstance.newProjectId()).toBe('p2');
    expect(byTestId(fixture, 'new-workspace-project-note')?.textContent?.trim()).toBe('Its folder is inside New');
  });

  it('keeps the dialog open with an alert when creation fails', async () => {
    api.createWorkspace.mockReturnValue(throwError(() => new Error('bad path')));
    const fixture = mount();
    const emitted: WorkspaceView[] = [];
    fixture.componentInstance.createdEvent.subscribe((workspace) => emitted.push(workspace));
    fixture.componentInstance.newPath.set('/nope');
    fixture.componentInstance.handleSubmit();
    await settle(fixture);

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

  it('closes with the modal close button, emitting closeEvent', () => {
    const fixture = mount();
    let closed = 0;
    fixture.componentInstance.closeEvent.subscribe(() => closed++);
    clickTestId(fixture, 'dialog-close');
    expect(closed).toBe(1);
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('closes on Escape, closing the folder tree first when it is open', async () => {
    const fixture = mount();
    const toggle = buttonOf(fixture, '[data-folder-toggle] button');
    toggle.click();
    await settle(fixture);
    expect(byTestId(fixture, 'dialog-dialog')?.querySelector('[data-folder-panel]')).not.toBeNull();

    toggle.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle(fixture);
    expect(byTestId(fixture, 'dialog-dialog')?.querySelector('[data-folder-panel]')).toBeNull();
    expect(fixture.componentInstance.open()).toBe(true);

    byTestId(fixture, 'dialog-dialog')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    );
    fixture.detectChanges();
    expect(fixture.componentInstance.open()).toBe(false);
  });

  it('closes the open project list alone on Escape', async () => {
    const fixture = mount();
    const combobox = byTestId(fixture, 'new-workspace-project')!.querySelector<HTMLElement>('[role="combobox"]')!;
    combobox.click();
    fixture.detectChanges();
    expect(harnessRoot(fixture).querySelector('[role="listbox"]')).not.toBeNull();

    combobox.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(harnessRoot(fixture).querySelector('[role="listbox"]')).toBeNull();
    expect(fixture.componentInstance.open()).toBe(true);
  });

  it('closes on a backdrop click but not on a click inside the dialog', () => {
    const fixture = mount();
    byTestId(fixture, 'dialog-dialog')!.click();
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

  it('uses the shared folder field: browses the host directory tree, goes in and up, creates one and uses one', async () => {
    api.hostDirectoryList.mockImplementation((path?: string) =>
      of({
        path: path ?? '/home',
        entries: [
          { name: 'docs', type: 'directory' },
          { name: 'notes.txt', type: 'file' },
        ],
        truncated: false,
      })
    );
    const fixture = mount();
    const field = () => byTestId(fixture, 'new-workspace-path')!;
    const panel = () => field().querySelector('[data-folder-panel]');

    buttonOf(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith(undefined);
    expect(panel()?.querySelector('[data-folder-row="/home/docs"]')).not.toBeNull();
    expect(panel()?.textContent).not.toContain('notes.txt');

    buttonOf(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(panel()).toBeNull();
    buttonOf(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);

    buttonOf(fixture, '[data-folder-row="/home/docs"] [data-folder-enter] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/docs');

    buttonOf(fixture, '[data-folder-up] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home');

    buttonOf(fixture, '[data-folder-new] button').click();
    await settle(fixture);
    const nameInput = field().querySelector<HTMLInputElement>('[data-folder-new-name] input')!;
    nameInput.value = 'fresh';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    buttonOf(fixture, '[data-folder-create] button').click();
    await settle(fixture);
    expect(api.hostDirectoryCreate).toHaveBeenCalledWith('/home', 'fresh');
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home');

    buttonOf(fixture, '[data-folder-use] button').click();
    await settle(fixture);
    expect(fixture.componentInstance.newPath()).toBe('/home');
    expect(panel()).toBeNull();
  });

  it('shows the host failure as an alert under the folder field', async () => {
    api.hostDirectoryList.mockReturnValue(throwError(() => new Error('denied')));
    const fixture = mount();
    buttonOf(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    const alerts = Array.from(
      byTestId(fixture, 'new-workspace-path')?.querySelectorAll('[role="alert"]') ?? []
    );
    expect(alerts.some((alert) => alert.textContent?.includes('denied'))).toBe(true);
  });

  it('renders every theme slot through the DOM', async () => {
    const theme = harnessNewWorkspaceDialogTheme;
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Decaf', key: 'DEC' })]));
    api.projectSuggestion.mockReturnValue(of({ projectId: 'p1', reason: 'folder' }));
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(fixture);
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

  it('[C8] preselects Default under its present name when the catalog has it not archived', async () => {
    api.projects.mockReturnValue(
      of([
        projectView({ id: 'default', name: 'House', key: 'HOME' }),
        projectView({ id: 'p1', name: 'Alpha', key: 'ALP' }),
      ])
    );
    const fixture = mount();
    await settle(fixture);
    expect(fixture.componentInstance.projectOptions()).toContainEqual({ value: 'default', text: 'House (HOME)' });
    expect(fixture.componentInstance.newProjectId()).toBe('default');
    expect(byTestId(fixture, 'new-workspace-project')?.textContent).toContain('House (HOME)');
  });

  it('[C9] shows a default suggestion as Default with no reason line', async () => {
    api.projects.mockReturnValue(of([projectView({ id: 'default', name: 'Default', key: 'DEFAULT' })]));
    api.projectSuggestion.mockReturnValue(of({ projectId: 'default', reason: 'default' }));
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handlePathCommit('/work/free');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('default');
    expect(byTestId(fixture, 'new-workspace-project-note')).toBeNull();
  });

  it('[C10] returns to Default on a later folder with no match or a failed request, unless chosen by hand', async () => {
    api.projects.mockReturnValue(
      of([
        projectView({ id: 'default', name: 'Default', key: 'DEFAULT' }),
        projectView({ id: 'p1', name: 'Decaf', key: 'DEC' }),
      ])
    );
    const answers = [
      of({ projectId: 'p1' as const, reason: 'folder' as const }),
      of(null),
      of({ projectId: 'p1' as const, reason: 'folder' as const }),
      throwError(() => new Error('offline')),
    ];
    api.projectSuggestion.mockImplementation(() => answers.shift()!);
    const fixture = mount();
    await settle(fixture);
    fixture.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('p1');
    expect(byTestId(fixture, 'new-workspace-project-note')).not.toBeNull();

    fixture.componentInstance.handlePathCommit('/work/free');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('default');
    expect(byTestId(fixture, 'new-workspace-project-note')).toBeNull();

    fixture.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('p1');
    fixture.componentInstance.handlePathCommit('/work/failed');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('default');

    fixture.componentInstance.handleProjectChange('p1');
    fixture.componentInstance.handlePathCommit('/work/after-hand');
    await settle(fixture);
    expect(fixture.componentInstance.newProjectId()).toBe('p1');
  });

  it('[C11] sends projectId only for a hand choice or a folder/repository suggestion and omits it before the suggestion arrives', async () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-9' }), created: true }));
    api.projects.mockReturnValue(
      of([
        projectView({ id: 'default', name: 'Default', key: 'DEFAULT' }),
        projectView({ id: 'p1', name: 'Decaf', key: 'DEC' }),
      ])
    );
    const pending = new Subject<{ projectId: string; reason: 'folder' } | null>();
    api.projectSuggestion.mockReturnValue(pending.asObservable());

    const early = mount();
    await settle(early);
    expect(early.componentInstance.newProjectId()).toBe('default');
    early.componentInstance.newPath.set('/work/early');
    early.componentInstance.handlePathCommit('/work/early');
    early.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenLastCalledWith({ path: '/work/early' });

    api.projectSuggestion.mockReturnValue(of({ projectId: 'p1', reason: 'folder' }));
    const suggested = mount();
    await settle(suggested);
    suggested.componentInstance.newPath.set('/work/decaf/lib');
    suggested.componentInstance.handlePathCommit('/work/decaf/lib');
    await settle(suggested);
    suggested.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenLastCalledWith({ path: '/work/decaf/lib', projectId: 'p1' });

    const manual = mount();
    await settle(manual);
    manual.componentInstance.handleProjectChange('');
    manual.componentInstance.newPath.set('/work/none');
    manual.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenLastCalledWith({ path: '/work/none', projectId: null });
  });

  it('[C12] shows No project when Default is archived or the catalog fails, and Create still registers', () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-9' }), created: true }));
    api.projects.mockReturnValue(
      of([projectView({ id: 'default', name: 'Default', key: 'DEFAULT', archivedAt: 1000 })])
    );
    const archived = mount();
    expect(archived.componentInstance.newProjectId()).toBe('');
    expect(byTestId(archived, 'new-workspace-project')?.textContent).toContain('No project');
    archived.componentInstance.newPath.set('/work/new');
    archived.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenLastCalledWith({ path: '/work/new' });

    api.projects.mockReturnValue(throwError(() => new Error('offline')));
    const failed = mount();
    expect(failed.componentInstance.newProjectId()).toBe('');
    expect(byTestId(failed, 'new-workspace-project')?.textContent).toContain('No project');
    failed.componentInstance.newPath.set('/work/again');
    failed.componentInstance.handleSubmit();
    expect(api.createWorkspace).toHaveBeenLastCalledWith({ path: '/work/again' });
  });

  function buttonOf(fixture: ComponentFixture<DcfHarnessNewWorkspaceDialogComponent>, selector: string): HTMLButtonElement {
    const found = harnessRoot(fixture).querySelector<HTMLButtonElement>(selector);
    expect(found, selector).toBeTruthy();
    return found!;
  }
});
