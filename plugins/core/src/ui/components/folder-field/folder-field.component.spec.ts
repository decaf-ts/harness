/**
 * @module harness-core/ui/components/folder-field/folder-field.component.spec
 * @summary Contract coverage for {@link DcfHarnessFolderFieldComponent}: the value flow in and
 * out, typed-only mode, the shared folder browser with "Use this folder" and Escape, the error
 * and helper wiring, `formControl`, every theme slot and axe.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { FormControl } from '@angular/forms';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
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
  folder: {
    title: 'Choose a folder',
    up: 'Up one folder',
    path: 'Folder path',
    list: 'Folders',
    git: 'Git',
    empty: 'No folders here.',
    loading: 'Loading folders…',
    truncated: 'Only the first {count} folders are shown.',
    newFolder: 'New folder',
    newName: 'New folder name',
    create: 'Create folder',
    cancel: 'Cancel',
    use: 'Use this folder',
    choose: 'Choose',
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
    api.workspacePickerList.mockReturnValue(
      of({ path: '/home/voce/projetos', entries: [{ name: 'loja', type: 'directory' }], truncated: false, home: '/home/voce' })
    );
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

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfHarnessFolderFieldComponent> {
    const fixture = TestBed.createComponent(DcfHarnessFolderFieldComponent);
    for (const [key, value] of Object.entries(inputs)) fixture.componentRef.setInput(key, value);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture;
  }

  const root = (fixture: ComponentFixture<unknown>): HTMLElement => fixture.nativeElement as HTMLElement;
  const byTestId = <T extends HTMLElement = HTMLElement>(fixture: ComponentFixture<unknown>, testId: string): T | null =>
    root(fixture).querySelector<T>(`[data-testid="${testId}"]`);
  const inputOf = (fixture: ComponentFixture<unknown>, testId = 'folder-field'): HTMLInputElement =>
    root(fixture).querySelector<HTMLInputElement>(`ngx-decaf-input[data-testid="${testId}"] input`)!;
  const clickTestId = (fixture: ComponentFixture<unknown>, testId: string): void => {
    const button = byTestId(fixture, testId)?.querySelector('button');
    expect(button, `inner button of ${testId}`).toBeTruthy();
    button!.click();
    fixture.detectChanges();
  };
  const type = (fixture: ComponentFixture<unknown>, value: string): void => {
    const input = inputOf(fixture);
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };

  it('shows the label, input, helper and Choose, and sends the typed value', () => {
    const fixture = mount({ label: 'test.label', placeholder: 'test.placeholder', helperText: 'test.helper', value: '/old' });
    expect(inputOf(fixture).value).toBe('/old');
    expect(inputOf(fixture).getAttribute('placeholder')).toBe('/path/to/folder');
    expect(byTestId(fixture, 'folder-field-helper')?.textContent).toContain('Pick a folder.');
    expect(byTestId(fixture, 'folder-field-choose')?.querySelector('button')?.textContent).toContain('Choose');
    const values: unknown[] = [];
    fixture.componentInstance.inputEvent.subscribe((event) => values.push(event.value));
    type(fixture, '/home/voce/projetos');
    expect(values).toEqual(['/home/voce/projetos']);
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
  });

  it('leaves a typed path only when browse is off', () => {
    const fixture = mount({ browse: false, value: 'docs/ai' });
    expect(byTestId(fixture, 'folder-field-choose')).toBeNull();
    expect(root(fixture).querySelector('ngx-decaf-harness-folder-browser')).toBeNull();
    type(fixture, 'plans/ai');
    expect(fixture.componentInstance.value()).toBe('plans/ai');
  });

  it('opens the shared browser, fills the field with Use this folder and focuses the input', () => {
    const fixture = mount({ value: '/home/voce/projetos' });
    const events: string[] = [];
    const changes: string[] = [];
    fixture.componentInstance.inputEvent.subscribe((event) => events.push(String(event.value)));
    fixture.componentInstance.changeEvent.subscribe((event) => changes.push(String(event.value)));
    clickTestId(fixture, 'folder-field-choose');
    expect(root(fixture).querySelector('ngx-decaf-harness-folder-browser')).not.toBeNull();
    expect(byTestId(fixture, 'folder-field-choose')?.querySelector('button')?.getAttribute('aria-expanded')).toBe('true');
    expect(byTestId(fixture, 'folder-browser-entry-loja')).not.toBeNull();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/voce/projetos');

    clickTestId(fixture, 'folder-browser-use');
    expect(root(fixture).querySelector('ngx-decaf-harness-folder-browser')).toBeNull();
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
    expect(events).toEqual(['/home/voce/projetos']);
    expect(changes).toEqual(['/home/voce/projetos']);
    expect(document.activeElement).toBe(inputOf(fixture));

    clickTestId(fixture, 'folder-field-choose');
    clickTestId(fixture, 'folder-field-choose');
    expect(root(fixture).querySelector('ngx-decaf-harness-folder-browser')).toBeNull();
  });

  it('closes the browser alone on Escape and returns focus to Choose', () => {
    const fixture = mount({ value: '/home/voce/projetos' });
    clickTestId(fixture, 'folder-field-choose');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(root(fixture).querySelector('ngx-decaf-harness-folder-browser')).toBeNull();
    expect(document.activeElement).toBe(byTestId(fixture, 'folder-field-choose')?.querySelector('button'));
    expect(fixture.componentInstance.value()).toBe('/home/voce/projetos');
  });

  it('marks the input and wires error then helper ids without dangling references', () => {
    const fixture = mount({
      label: 'test.label',
      helperText: 'test.helper',
      errorText: 'Choose a folder.',
      testId: 'custom',
    });
    const input = inputOf(fixture, 'custom');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const described = (input.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(described).toHaveLength(2);
    const error = byTestId(fixture, 'custom-error');
    const helper = byTestId(fixture, 'custom-helper');
    expect(described).toEqual([error?.querySelector('[role="alert"]')?.id, helper?.id]);
    for (const id of described) expect(root(fixture).querySelector(`[id="${id}"]`), id).toBeTruthy();
    expect(error?.textContent).toContain('Choose a folder.');
    expect(error?.querySelector('[role="alert"]')).toBeTruthy();
    expect(helper?.textContent).toContain('Pick a folder.');

    fixture.componentRef.setInput('errorText', '');
    fixture.detectChanges();
    expect(input.getAttribute('aria-invalid')).toBeNull();
    expect(input.getAttribute('aria-describedby')).toBe(helper?.id);
    expect(byTestId(fixture, 'custom-error')).toBeNull();
  });

  it('writes the value to a formControl and follows its changes', () => {
    const control = new FormControl('/start');
    const fixture = mount({ formControl: control });
    expect(inputOf(fixture).value).toBe('/start');
    type(fixture, '/typed');
    expect(control.value).toBe('/typed');
    expect(control.dirty).toBe(true);
    control.setValue('/outside');
    fixture.detectChanges();
    expect(inputOf(fixture).value).toBe('/outside');
  });

  it('renders every theme slot through the DOM', () => {
    const fixture = mount({ label: 'test.label', helperText: 'test.helper', value: '/home/voce/projetos' });
    clickTestId(fixture, 'folder-field-choose');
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

  it('has no WCAG A/AA axe violations', async () => {
    const fixture = mount({ label: 'test.label', helperText: 'test.helper', value: '/home/voce/projetos' });
    await expectNoAxeViolations(root(fixture));
  });
});
