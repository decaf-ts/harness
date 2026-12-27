/**
 * @module harness-ui/projects/harness-workspace-picker/harness-workspace-picker.component.spec
 * @summary Unit and contract coverage for {@link HarnessWorkspacePickerComponent}: the library
 * select options, the form-value mirror, the search filter, the unknown-workspace warning, the
 * disabled state, every `theme.ts` slot through the rendered DOM, the `IDecafComponent` surface,
 * the dark palette reaction and WCAG A/AA.
 */
import { vi } from 'vitest';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';

import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { HarnessWorkspacePickerComponent } from './harness-workspace-picker.component';
import { createTranslateStub, expectNoAxeViolations, harnessRoot, normalizeText } from '@harness/testing/harness-ui-testing';
import { workspaceView } from '@harness/testing/harness-fixtures';
import { harnessWorkspacePickerTheme } from './theme';

const WORKSPACES = [
  workspaceView({
    workspaceId: 'ws-1',
    title: 'Main workspace',
    path: '/work/main',
  }),
  workspaceView({
    workspaceId: 'ws-2',
    title: 'Scratch workspace',
    path: '/work/scratch',
  }),
];

function expectSlotRendered(fixture: ComponentFixture<HarnessWorkspacePickerComponent>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(harnessRoot(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
}

let mediaDark: WritableSignal<boolean>;

function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement> | [ElementRef<HTMLElement>], name: string, enabled: boolean) =>
        [host].flat().forEach((ref) => ref.nativeElement.classList.toggle(name, enabled)),
    },
  };
}

describe('HarnessWorkspacePickerComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HarnessWorkspacePickerComponent],
      providers: [mediaProvider(), { provide: TranslateService, useValue: createTranslateStub() }],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(inputs: Record<string, unknown> = {}): ComponentFixture<HarnessWorkspacePickerComponent> {
    const fixture = TestBed.createComponent(HarnessWorkspacePickerComponent);
    for (const [key, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(key, value);
    }
    fixture.detectChanges();
    return fixture;
  }

  function byTestId<T extends HTMLElement = HTMLElement>(
    fixture: ComponentFixture<HarnessWorkspacePickerComponent>,
    testId: string
  ): T | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  function combobox(
    fixture: ComponentFixture<HarnessWorkspacePickerComponent>,
    testId = 'workspace-picker-select'
  ): HTMLElement {
    const host = byTestId(fixture, testId);
    const control = host?.querySelector<HTMLElement>('[role="combobox"]') ?? null;
    expect(control, `combobox inside ${testId}`).not.toBeNull();
    return control as HTMLElement;
  }

  function openOptions(
    fixture: ComponentFixture<HarnessWorkspacePickerComponent>,
    testId = 'workspace-picker-select'
  ): HTMLElement[] {
    combobox(fixture, testId).click();
    fixture.detectChanges();
    return Array.from(
      byTestId(fixture, testId)?.querySelectorAll<HTMLElement>('[role="option"]') ?? []
    );
  }

  function optionTexts(fixture: ComponentFixture<HarnessWorkspacePickerComponent>): string[] {
    return openOptions(fixture).map((option) => normalizeText(option.textContent));
  }

  function chooseOption(fixture: ComponentFixture<HarnessWorkspacePickerComponent>, text: string): void {
    const option = openOptions(fixture).find((candidate) => normalizeText(candidate.textContent) === text);
    expect(option, `option ${text}`).toBeTruthy();
    option!.click();
    fixture.detectChanges();
  }

  function searchInput(
    fixture: ComponentFixture<HarnessWorkspacePickerComponent>,
    testId = 'workspace-picker-search'
  ): HTMLInputElement {
    const host = byTestId(fixture, testId);
    const input = host?.querySelector<HTMLInputElement>('input') ?? null;
    expect(input, 'inner search input').not.toBeNull();
    return input as HTMLInputElement;
  }

  it('renders a "none" option plus one option per registered workspace', () => {
    const fixture = mount({ workspaces: WORKSPACES });

    expect(optionTexts(fixture)).toEqual([
      'harness.projects.workspace.none',
      'Main workspace — /work/main',
      'Scratch workspace — /work/scratch',
    ]);
    expect(normalizeText(combobox(fixture).textContent)).toBe('harness.projects.workspace.none');
  });

  it('reflects a form value through writeValue without emitting onChange', () => {
    const fixture = mount({ workspaces: WORKSPACES });
    const onChange = vi.fn();
    fixture.componentInstance.registerOnChange(onChange);

    fixture.componentInstance.writeValue('ws-2');
    fixture.detectChanges();

    expect(normalizeText(combobox(fixture).textContent)).toBe('Scratch workspace — /work/scratch');
    expect(fixture.componentInstance.value()).toBe('ws-2');
    expect(onChange).not.toHaveBeenCalled();
    expect(byTestId(fixture, 'workspace-picker-invalid')).toBeNull();
  });

  it('emits the selected workspace and marks the control touched', () => {
    const fixture = mount({ workspaces: WORKSPACES });
    const onChange = vi.fn();
    const onTouched = vi.fn();
    fixture.componentInstance.registerOnChange(onChange);
    fixture.componentInstance.registerOnTouched(onTouched);

    chooseOption(fixture, 'Main workspace — /work/main');

    expect(onChange).toHaveBeenCalledWith('ws-1');
    expect(onTouched).toHaveBeenCalled();
    expect(fixture.componentInstance.value()).toBe('ws-1');
  });

  it('emits an empty string when the blank option unassigns the workspace', () => {
    const fixture = mount({ workspaces: WORKSPACES });
    const onChange = vi.fn();
    fixture.componentInstance.registerOnChange(onChange);
    fixture.componentInstance.writeValue('ws-1');
    fixture.detectChanges();

    chooseOption(fixture, 'harness.projects.workspace.none');

    expect(onChange).toHaveBeenCalledWith('');
    expect(fixture.componentInstance.value()).toBeNull();
  });

  it('shows a stored id that is not registered as an explicit invalid option', () => {
    const fixture = mount({ workspaces: [WORKSPACES[0]] });
    fixture.componentInstance.writeValue('ws-missing');
    fixture.detectChanges();

    const control = combobox(fixture);
    expect(normalizeText(control.textContent)).toBe('ws-missing');
    expect(control.getAttribute('aria-invalid')).toBe('true');

    const invalid = byTestId(fixture, 'workspace-picker-invalid');
    expect(invalid).not.toBeNull();
    expect(invalid!.getAttribute('role')).toBe('status');
    expect(normalizeText(invalid!.textContent)).toContain('id=ws-missing');
    expect(control.getAttribute('aria-describedby')).toBe(invalid!.getAttribute('id'));
  });

  it('filters options by the search term while keeping the current selection', () => {
    const fixture = mount({ workspaces: WORKSPACES });
    fixture.componentInstance.writeValue('ws-2');
    fixture.detectChanges();

    const search = searchInput(fixture);
    search.value = 'scratch';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    expect(optionTexts(fixture)).toEqual([
      'harness.projects.workspace.none',
      'Scratch workspace — /work/scratch',
    ]);
    expect(fixture.componentInstance.search()).toBe('scratch');
  });

  it('explains when no workspaces are registered yet', () => {
    const fixture = mount({ workspaces: [] });

    expect(normalizeText(harnessRoot(fixture).textContent)).toContain('harness.projects.workspace.noneRegistered');
    expect(byTestId(fixture, 'workspace-picker-invalid')).toBeNull();
  });

  it('honours the id and testid prefix supplied by the parent', () => {
    const fixture = mount({
      workspaces: WORKSPACES,
      controlId: 'settings-workspace',
      testIdPrefix: 'settings-workspace-picker',
    });

    expect(combobox(fixture, 'settings-workspace-picker-select').id).toBe('settings-workspace');
    expect(searchInput(fixture, 'settings-workspace-picker-search').id).toBe('settings-workspace-search');
  });

  it('disables the search and select controls when the form control is disabled', () => {
    const fixture = mount({ workspaces: WORKSPACES });
    fixture.componentInstance.setDisabledState(true);
    fixture.detectChanges();

    expect(combobox(fixture).getAttribute('aria-disabled')).toBe('true');
    expect(combobox(fixture).getAttribute('tabindex')).toBe('-1');
    expect(searchInput(fixture).disabled).toBe(true);
  });

  it('declares exactly the seven theme slots', () => {
    expect(Object.keys(harnessWorkspacePickerTheme).sort()).toEqual(
      ['hint', 'hintWarn', 'input', 'root', 'search', 'searchLabel', 'select'].sort()
    );
  });

  it('renders every theme slot through the DOM', () => {
    const populated = mount({ workspaces: WORKSPACES });
    for (const classes of [
      harnessWorkspacePickerTheme.root,
      harnessWorkspacePickerTheme.search,
      harnessWorkspacePickerTheme.searchLabel,
      harnessWorkspacePickerTheme.input,
      harnessWorkspacePickerTheme.select,
    ]) {
      expectSlotRendered(populated, classes);
    }

    const empty = mount({ workspaces: [] });
    expectSlotRendered(empty, harnessWorkspacePickerTheme.hint);

    const unknown = mount({ workspaces: [WORKSPACES[0]] });
    unknown.componentInstance.writeValue('ws-missing');
    unknown.detectChanges();
    expectSlotRendered(unknown, harnessWorkspacePickerTheme.hintWarn);
  });

  it('exposes the IDecafComponent surface and joins caller classes on the root slot', () => {
    const mounted = mount({ workspaces: WORKSPACES, className: 'caller-class' });
    const component = mounted.componentInstance;
    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-workspace-picker-/);

    const element = byTestId(mounted, 'workspace-picker');
    expect(element?.classList.contains('caller-class')).toBe(true);
    expect(element?.classList.contains('dcf-harness-workspace-picker')).toBe(true);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const mounted = mount({ workspaces: WORKSPACES });
    const host = harnessRoot(mounted);
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    mounted.componentRef.setInput('enableDarkMode', false);
    mounted.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });

  it('has no WCAG A/AA axe violations', async () => {
    const fixture = mount({ workspaces: WORKSPACES });
    fixture.componentInstance.writeValue('ws-1');
    fixture.detectChanges();

    await expectNoAxeViolations(harnessRoot(fixture));
  });
});
