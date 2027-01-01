/**
 * @module harness-core/ui/components/folder-field/folder-field.component.spec
 * @summary Contract coverage for {@link DcfHarnessFolderFieldComponent}: the value flow in and
 * out, typed-only mode, the folder tree of the library `ngx-decaf-folder-input` over the host
 * directory routes, the computer chooser button shown only when available, the error and helper
 * wiring, `formControl`, every theme slot and axe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { I18nParser, NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import { expectNoAxeViolations } from '@harness/testing/harness-ui-testing';
import { createHarnessApi } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { DcfHarnessFolderFieldComponent } from './folder-field.component';
import { folderFieldTheme } from './theme';

const TRANSLATIONS = {
  component: {
    folder_input: {
      field: 'Folder',
      pick: 'Choose on this computer',
      browse: 'Browse folders',
      path: 'Folder path',
      panel: 'Folders',
      up: 'Up one folder',
      loading: 'Loading folders…',
      failed: 'Could not list folders.',
      retry: 'Retry',
      empty: 'No folders here.',
      truncated: 'Only the first {count} folders are shown.',
      use: 'Use this folder',
      new_folder: 'New folder',
      new_folder_name: 'New folder name',
      create: 'Create folder',
      cancel: 'Cancel',
      enter: 'Open {name}',
      chosen: 'Folder chosen: {name}',
      created: 'Folder created: {name}',
      git: 'Git',
    },
  },
  test: { label: 'Folder', placeholder: '/path/to/folder', helper: 'Pick a folder.' },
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

describe('DcfHarnessFolderFieldComponent', () => {
  let api: Record<HarnessApiMethod, Mock>;

  function configure(): void {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    api.hostDirectoryList.mockReturnValue(
      of({
        path: '/home/voce/projetos',
        entries: [
          { name: 'loja', type: 'directory' },
          { name: 'notas.txt', type: 'file' },
          { name: '.git', type: 'directory' },
        ],
        truncated: false,
      })
    );
    api.hostDirectoryCreate.mockResolvedValue('/home/voce/projetos/fresh');
    api.hostDirectoryPickAvailable.mockReturnValue(of({ available: false }));
    api.hostDirectoryPick.mockReturnValue(of({ path: null }));
    TestBed.configureTestingModule({
      imports: [DcfHarnessFolderFieldComponent],
      providers: [
        { provide: HarnessUiApi, useValue: api },
        provideRouter([]),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        mediaProvider(),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', TRANSLATIONS);
    translate.use('en');
  }

  beforeEach(() => {
    configure();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  async function mount(inputs: Record<string, unknown> = {}): Promise<ComponentFixture<DcfHarnessFolderFieldComponent>> {
    const fixture = TestBed.createComponent(DcfHarnessFolderFieldComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const root = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;
  const folderInput = (fixture: ComponentFixture<unknown>, testId = 'folder-field'): HTMLElement =>
    root(fixture).querySelector<HTMLElement>(`ngx-decaf-folder-input[data-testid="${testId}"]`)!;
  const inputOf = (fixture: ComponentFixture<unknown>, testId = 'folder-field'): HTMLInputElement =>
    root(fixture).querySelector<HTMLInputElement>(`ngx-decaf-folder-input[data-testid="${testId}"] [data-folder-text] input`)!;
  const button = (fixture: ComponentFixture<unknown>, selector: string): HTMLButtonElement => {
    const found = root(fixture).querySelector<HTMLButtonElement>(selector);
    expect(found, selector).toBeTruthy();
    return found!;
  };
  const type = (fixture: ComponentFixture<unknown>, value: string): void => {
    const input = inputOf(fixture);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };
  async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows the label, input and helper, sends the typed value and hides the chooser when unavailable', async () => {
    const fixture = await mount({ label: 'test.label', placeholder: 'test.placeholder', helperText: 'test.helper', value: '/old' });
    expect(inputOf(fixture).value).toBe('/old');
    expect(inputOf(fixture).getAttribute('placeholder')).toBe('/path/to/folder');
    expect(folderInput(fixture).textContent).toContain('Pick a folder.');
    expect(root(fixture).querySelector('[data-folder-pick]')).toBeNull();
    expect(api.hostDirectoryPickAvailable).toHaveBeenCalledTimes(1);
    expect(api.hostDirectoryPickAvailable).toHaveBeenCalledWith('folder');
    const values: unknown[] = [];
    fixture.componentInstance.inputEvent.subscribe((event) => values.push(event.value));
    type(fixture, '/home/voce/projetos');
    expect(values).toEqual(['/home/voce/projetos']);
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
  });

  it('hides the library pick button when the browser chooser would appear but the server says unavailable', async () => {
    const original = (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
    Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: vi.fn() });
    try {
      const fixture = await mount({ value: '/home/voce/projetos' });
      const pick = root(fixture).querySelector<HTMLElement>('[data-folder-pick]');
      if (pick) {
        const inner = pick.querySelector('button');
        expect(pick.classList.contains('hidden') || inner?.classList.contains('hidden')).toBe(true);
      }
      expect(api.hostDirectoryPick).not.toHaveBeenCalled();
    } finally {
      if (original === undefined) delete (window as unknown as { showDirectoryPicker?: unknown }).showDirectoryPicker;
      else Object.defineProperty(window, 'showDirectoryPicker', { configurable: true, value: original });
    }
  });

  it('leaves a typed path only when browse is off and asks no chooser availability', async () => {
    const fixture = await mount({ browse: false, value: 'docs/ai' });
    expect(root(fixture).querySelector('[data-folder-toggle]')).toBeNull();
    expect(root(fixture).querySelector('[data-folder-pick]')).toBeNull();
    expect(api.hostDirectoryPickAvailable).not.toHaveBeenCalled();
    type(fixture, 'plans/ai');
    expect(fixture.componentInstance.value()).toBe('plans/ai');
  });

  it('shows the computer chooser when available and fills the field with the chosen path', async () => {
    api.hostDirectoryPickAvailable.mockReturnValue(of({ available: true }));
    api.hostDirectoryPick.mockReturnValue(of({ path: '/home/voce/novo' }));
    const fixture = await mount({ value: '/home/voce/projetos' });
    const values: unknown[] = [];
    fixture.componentInstance.inputEvent.subscribe((event) => values.push(event.value));
    const pick = button(fixture, '[data-folder-pick] button');
    pick.click();
    await settle(fixture);
    expect(api.hostDirectoryPick).toHaveBeenCalledWith('/home/voce/projetos', 'folder');
    expect(fixture.componentInstance.value()).toBe('/home/voce/novo');
    expect(inputOf(fixture).value).toBe('/home/voce/novo');
    expect(values).toEqual(['/home/voce/novo']);
  });

  it('opens the chooser without a start path when the typed value is not absolute and retries a 400 without it', async () => {
    api.hostDirectoryPickAvailable.mockReturnValue(of({ available: true }));
    api.hostDirectoryPick.mockReturnValueOnce(throwError(() => ({ status: 400, message: 'bad path' })));
    api.hostDirectoryPick.mockReturnValueOnce(of({ path: null }));
    const fixture = await mount({ value: 'relative/path' });
    button(fixture, '[data-folder-pick] button').click();
    await settle(fixture);
    expect(api.hostDirectoryPick).toHaveBeenLastCalledWith(undefined, 'folder');
    expect(fixture.componentInstance.value()).toBe('relative/path');

    fixture.componentRef.setInput('value', '/does/not/exist');
    fixture.detectChanges();
    await fixture.whenStable();
    (api.hostDirectoryPick as Mock).mockClear();
    api.hostDirectoryPick.mockReturnValueOnce(throwError(() => ({ status: 400, message: 'bad path' })));
    api.hostDirectoryPick.mockReturnValueOnce(of({ path: '/home/voce/escolhido' }));
    button(fixture, '[data-folder-pick] button').click();
    await settle(fixture);
    expect(api.hostDirectoryPick).toHaveBeenNthCalledWith(1, '/does/not/exist', 'folder');
    expect(api.hostDirectoryPick).toHaveBeenNthCalledWith(2, undefined, 'folder');
    expect(fixture.componentInstance.value()).toBe('/home/voce/escolhido');
  });

  it('opens the folder tree over the host directory route, lists only real folders and closes on Escape', async () => {
    const fixture = await mount({ value: '/home/voce/projetos' });
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce/projetos');
    const panel = root(fixture).querySelector('[data-folder-panel]');
    expect(panel).not.toBeNull();
    expect(panel?.querySelector('[data-folder-row="/home/voce/projetos/loja"]')).not.toBeNull();
    expect(panel?.textContent).not.toContain('notas.txt');
    expect(panel?.textContent).not.toContain('.git');

    folderInput(fixture).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    await settle(fixture);
    expect(root(fixture).querySelector('[data-folder-panel]')).toBeNull();
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
  });

  it('fills the field with Use this folder, emits input and change events and closes the tree', async () => {
    const fixture = await mount({ value: '' });
    const events: string[] = [];
    const changes: string[] = [];
    fixture.componentInstance.inputEvent.subscribe((event) => events.push(String(event.value)));
    fixture.componentInstance.changeEvent.subscribe((event) => changes.push(String(event.value)));
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith(undefined);
    expect(root(fixture).querySelector('[data-folder-panel]')).not.toBeNull();

    button(fixture, '[data-folder-use] button').click();
    await settle(fixture);
    expect(root(fixture).querySelector('[data-folder-panel]')).toBeNull();
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
    expect(inputOf(fixture).value).toBe('/home/voce/projetos');
    expect(events).toEqual(['/home/voce/projetos']);
    expect(changes).toEqual(['/home/voce/projetos']);
    expect(document.activeElement).toBe(inputOf(fixture));

    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(root(fixture).querySelector('[data-folder-panel]')).toBeNull();
  });

  it('navigates into a folder, creates a folder through the host route and goes up', async () => {
    api.hostDirectoryList.mockImplementation((path?: string) =>
      of({
        path: path ?? '/home/voce',
        entries:
          path === '/home/voce'
            ? [{ name: 'docs', type: 'directory' }]
            : [{ name: 'fresh', type: 'directory' }],
        truncated: false,
      })
    );
    const fixture = await mount({ value: '/home/voce' });
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    button(fixture, '[data-folder-row="/home/voce/docs"] [data-folder-enter] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce/docs');

    button(fixture, '[data-folder-new] button').click();
    await settle(fixture);
    const nameInput = root(fixture).querySelector<HTMLInputElement>('[data-folder-new-name] input')!;
    nameInput.value = 'fresh';
    nameInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    button(fixture, '[data-folder-create] button').click();
    await settle(fixture);
    expect(api.hostDirectoryCreate).toHaveBeenCalledWith('/home/voce/docs', 'fresh');
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce/docs');

    button(fixture, '[data-folder-up] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce');
  });

  it('lists the nearest existing ancestor when the typed folder does not exist yet', async () => {
    api.hostDirectoryList.mockImplementation((path?: string) =>
      path === '/home/voce'
        ? of({ path: '/home/voce', entries: [{ name: 'projetos', type: 'directory' }], truncated: false })
        : throwError(() => ({ status: 404, message: 'missing' }))
    );
    const fixture = await mount({ value: '/home/voce/nao/existe' });
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenNthCalledWith(1, '/home/voce/nao/existe');
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce');
    expect(root(fixture).querySelector('[data-folder-row="/home/voce/projetos"]')).not.toBeNull();
  });

  it('marks the input and wires error then helper ids without dangling references', async () => {
    const fixture = await mount({
      label: 'test.label',
      helperText: 'test.helper',
      errorText: 'Choose a folder.',
      testId: 'custom',
    });
    const input = inputOf(fixture, 'custom');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const described = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(described).toHaveLength(2);
    const host = folderInput(fixture, 'custom');
    const error = host.querySelector('[role="alert"]');
    expect(error?.textContent).toContain('Choose a folder.');
    expect(described[0]).toBe(error?.id);
    for (const id of described) expect(root(fixture).querySelector(`[id="${id}"]`), id).toBeTruthy();
    expect(root(fixture).querySelector(`[id="${described[1]}"]`)?.textContent).toContain('Pick a folder.');

    fixture.componentRef.setInput('errorText', '');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    fixture.detectChanges();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBe(described[1]);
    expect(host.querySelector('[role="alert"]')).toBeNull();
  });

  it('writes the value to a formControl and follows its changes', async () => {
    const control = new FormControl('/start');
    const fixture = await mount({ formControl: control });
    expect(inputOf(fixture).value).toBe('/start');
    type(fixture, '/typed');
    expect(control.value).toBe('/typed');
    expect(control.dirty).toBe(true);
    control.setValue('/outside');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(inputOf(fixture).value).toBe('/outside');
  });

  it('renders every theme slot through the DOM', async () => {
    const fixture = await mount({ label: 'test.label', helperText: 'test.helper', value: '/home/voce/projetos' });
    const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*'));
    for (const [name, slot] of Object.entries(folderFieldTheme)) {
      const tokens = slot.split(/\s+/).filter(Boolean);
      expect(
        rendered.some((candidate) => tokens.every((token) => candidate.classList.contains(token))),
        `theme slot ${name}: ${slot}`
      ).toBeTruthy();
    }
    fixture.componentRef.setInput('theme', { root: 'custom-root-class' });
    fixture.detectChanges();
    expect(root(fixture).querySelector('.custom-root-class')).toBeTruthy();
  });

  it('keeps only the chooser button for a file field and asks the server for a file', async () => {
    api.hostDirectoryPickAvailable.mockReturnValue(of({ available: true }));
    api.hostDirectoryPick.mockReturnValue(of({ path: '/home/voce/tools/chrome' }));
    const fixture = await mount({ kind: 'file', value: '/home/voce/tools/chrome' });
    expect(api.hostDirectoryPickAvailable).toHaveBeenCalledWith('file');
    expect(root(fixture).querySelector('[data-folder-toggle]')).toBeNull();
    expect(root(fixture).querySelector('[data-folder-pick]')).not.toBeNull();
    button(fixture, '[data-folder-pick] button').click();
    await settle(fixture);
    expect(api.hostDirectoryPick).toHaveBeenCalledWith('/home/voce/tools/chrome', 'file');
    expect(api.hostDirectoryList).not.toHaveBeenCalled();
    expect(fixture.componentInstance.value()).toBe('/home/voce/tools/chrome');
  });

  it('opens the tree at rootPath and never above it when the value is not an absolute folder inside it', async () => {
    api.hostDirectoryList.mockReturnValue(
      of({ path: '/home/voce/root', entries: [{ name: 'out', type: 'directory' }], truncated: false })
    );
    const fixture = await mount({ value: '.worktrees', rootPath: '/home/voce/root' });
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce/root');
    expect(root(fixture).querySelector('[data-folder-row="/home/voce/root/out"]')).not.toBeNull();
    expect(root(fixture).querySelector<HTMLButtonElement>('[data-folder-up] button')?.disabled).toBe(true);
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);

    api.hostDirectoryList.mockClear();
    fixture.componentRef.setInput('value', '/elsewhere/folder');
    fixture.detectChanges();
    await fixture.whenStable();
    button(fixture, '[data-folder-toggle] button').click();
    await settle(fixture);
    expect(api.hostDirectoryList).toHaveBeenLastCalledWith('/home/voce/root');
  });

  it('has no WCAG A/AA axe violations', async () => {
    const fixture = await mount({ label: 'test.label', helperText: 'test.helper', value: '/home/voce/projetos' });
    await expectNoAxeViolations(root(fixture));
  });
});
