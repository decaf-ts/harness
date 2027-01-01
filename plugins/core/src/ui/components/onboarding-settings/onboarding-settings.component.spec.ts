/**
 * @module harness-core/ui/components/onboarding-settings/onboarding-settings.component.spec
 * @summary Contract coverage for {@link DcfHarnessOnboardingSettingsComponent}: the typed work
 * folder field and the shared global folder row, the approval mode starting right with the chat's
 * names and texts, the error under each field focused on failure, the panel contribution of the
 * core plugin, and every theme slot rendered.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { EnvironmentInjector, runInInjectionContext, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';

import { I18nParser } from '@decaf-ts/for-angular';
import { HarnessPreferencesService, HarnessUiApi } from '@decaf-ts/harness-core/ui/common';
import type { HarnessGeneralValues } from '@decaf-ts/harness-core/ui/common';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { createHarnessApi } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import { DcfHarnessOnboardingService, OnboardingStepScope } from '@decaf-ts/harness-core/ui/shell';
import en from '../../i18n/en.json';
import { DcfHarnessOnboardingSettingsComponent } from './onboarding-settings.component';
import { DcfHarnessOnboardingSettingsService } from '../../onboarding/onboarding-settings.service';
import { OnboardingSettingsPanel } from '../../panels';
import { onboardingSettingsTheme } from './theme';

const TRANSLATIONS = {
  onboarding: en.onboarding,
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
  harness: {
    workspace: {
      approval: {
        mode: {
          agent: 'Use agent permissions',
          edits: 'Accept edits',
          auto: 'Auto-approve',
          full: 'Bypass permissions (YOLO mode)',
        },
        description: {
          agent: "Follows the agent's own permission settings",
          edits: 'File edits apply without asking',
          auto: 'Approves routine actions and asks about risky ones',
          full: 'Never asks before acting',
        },
      },
    },
    home: {
      label: 'Global folder',
      description: 'Commands, skills, plugins, downloads and the key of the secrets.',
      change: 'Change',
      newFolder: 'New folder',
      pathPlaceholder: '/home/you/harness-home',
      hint: 'Takes effect when the app restarts.',
      save: 'Save',
      cancel: 'Cancel',
      readOnly: 'Set by the environment variable HARNESS__HOME; it cannot be changed here.',
      restart: 'Saved. It takes effect when the app restarts.',
      inUse: 'In use',
      afterRestart: 'After restart',
      failed: 'It failed: {reason}',
      failedCopy: 'Could not switch to {path}: {reason}.',
      errors: {
        empty: 'Type the folder path.',
        relative: 'Type the full path of the folder.',
        notEmpty: 'Choose a new or empty folder.',
        insideWorkspace: 'This folder is inside a workspace. Choose another folder.',
        protected: 'This folder is protected. Choose another folder.',
      },
    },
  },
};

describe('DcfHarnessOnboardingSettingsComponent', () => {
  let api: Record<HarnessApiMethod, Mock>;
  let general: WritableSignal<HarnessGeneralValues>;
  let saveGeneral: Mock;
  let workspace: WritableSignal<{ workFolder: string }>;
  let saveWorkspace: Mock;
  let core: { opening: WritableSignal<number>; requestFocus: Mock };
  let http: HttpTestingController;

  function configure(values: Partial<HarnessGeneralValues> = {}, workFolder = 'workdocs/ai'): void {
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    general = signal<HarnessGeneralValues>({ ...GENERAL_VALUES, ...values });
    saveGeneral = vi.fn(async (patch: Partial<HarnessGeneralValues>) => {
      general.set({ ...general(), ...patch });
      return general();
    });
    workspace = signal({ workFolder });
    saveWorkspace = vi.fn(async (patch: { workFolder: string }) => {
      workspace.set({ ...workspace(), ...patch });
      return workspace();
    });
    core = { opening: signal(1), requestFocus: vi.fn() };
    TestBed.configureTestingModule({
      imports: [DcfHarnessOnboardingSettingsComponent],
      providers: [
        OnboardingStepScope,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([]),
        { provide: HarnessUiApi, useValue: api },
        {
          provide: HarnessPreferencesService,
          useValue: {
            general,
            workspace,
            workspaceDefaults: { workFolder: 'workdocs/ai' },
            loaded: Promise.resolve(),
            saveGeneral,
            saveWorkspace,
          },
        },
        { provide: DcfHarnessOnboardingService, useValue: core },
      ],
    });
  }

  beforeEach(() => {
    configure();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(): ReturnType<typeof TestBed.createComponent<DcfHarnessOnboardingSettingsComponent>> {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', TRANSLATIONS);
    translate.use('en');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DcfHarnessOnboardingSettingsComponent);
    fixture.detectChanges();
    for (const request of http.match('/harness-home')) {
      request.flush({
        home: '/home/voce/.decaf-harness',
        source: 'default',
        readOnly: false,
        pending: null,
        restartRequired: false,
        error: null,
        defaultHome: '/home/voce/.decaf-harness',
      });
    }
    fixture.detectChanges();
    return fixture;
  }

  const root = (fixture: ReturnType<typeof mount>): HTMLElement => fixture.nativeElement as HTMLElement;

  function input(fixture: ReturnType<typeof mount>, testId: string): HTMLInputElement {
    const element = root(fixture).querySelector<HTMLInputElement>(`[data-testid="${testId}"] input`);
    expect(element, `input ${testId}`).toBeTruthy();
    return element!;
  }

  it('draws the typed work folder field and the global folder row', async () => {
    TestBed.resetTestingModule();
    configure({}, 'docs/ai');
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingSettingsService);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(input(fixture, 'onboarding-settings-workfolder').value).toBe('docs/ai');
    expect(
      root(fixture).querySelector('[data-testid="onboarding-settings-workfolder"]')?.textContent
    ).toContain('Created when the AI first writes there.');
    expect(root(fixture).querySelector('[data-folder-toggle]')).toBeNull();
    expect(root(fixture).querySelector('[data-folder-pick]')).toBeNull();
    const row = root(fixture).querySelector('ngx-decaf-harness-home-row');
    expect(row, 'global folder row').toBeTruthy();
    expect(row?.querySelector('[data-testid="home-path"]')?.textContent?.trim()).toBe('/home/voce/.decaf-harness');

    const field = input(fixture, 'onboarding-settings-workfolder');
    field.value = '/etc/absolute';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(service.workFolder()).toBe('/etc/absolute');
  });

  it('marks the work folder field when its save is refused', async () => {
    saveWorkspace.mockRejectedValueOnce({ status: 400, error: 'Work folder must be a relative path' });
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingSettingsService);
    service.setWorkFolder('/etc/absolute');

    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();
    fixture.detectChanges();

    const folderField = root(fixture).querySelector('[data-testid="onboarding-settings-workfolder"]')!;
    const error = folderField.querySelector('[role="alert"]');
    expect(error?.textContent).toContain('Use a relative path inside the workspace.');
    const field = input(fixture, 'onboarding-settings-workfolder');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    const describedBy = (field.getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
    expect(describedBy).toHaveLength(2);
    expect(describedBy[0]).toBe(error?.id);
    for (const id of describedBy) expect(root(fixture).querySelector(`[id="${id}"]`), String(id)).toBeTruthy();
    expect(core.requestFocus).toHaveBeenLastCalledWith(
      'ngx-decaf-folder-input[data-testid="onboarding-settings-workfolder"] input'
    );
    expect(saveGeneral).not.toHaveBeenCalled();
  });

  it('the approval mode starts right and shows its description', async () => {
    TestBed.resetTestingModule();
    configure({ sessionPermission: 'auto' });
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingSettingsService);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(service.mode()).toBe('auto');
    expect(root(fixture).textContent).toContain('Auto-approve');
    expect(root(fixture).textContent).toContain('Approves routine actions and asks about risky ones');
    expect(fixture.componentInstance.modeOptions).toEqual([
      { value: 'agent', text: 'harness.workspace.approval.mode.agent' },
      { value: 'edits', text: 'harness.workspace.approval.mode.edits' },
      { value: 'auto', text: 'harness.workspace.approval.mode.auto' },
      { value: 'full', text: 'harness.workspace.approval.mode.full' },
    ]);
  });

  it('marks the mode field when its save is refused', async () => {
    saveGeneral.mockRejectedValueOnce({ status: 500, error: 'bad save' });
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessOnboardingSettingsService);

    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();

    const error = root(fixture).querySelector('[data-testid="onboarding-settings-mode-error"]');
    expect(error?.textContent).toContain('It failed: bad save');
    expect(service.modeError()?.key).toBe('onboarding.error.failed');
  });

  it('the core plugin offers the settings step at order 25 with its hooks', async () => {
    const contributions = getPluginContributions(OnboardingSettingsPanel, 'panel') as {
      id: string;
      pluginId: string;
      slot: string;
      order: number;
      title: string;
      description: string;
      component: string;
    }[];
    expect(contributions).toHaveLength(1);
    expect(contributions[0]).toMatchObject({
      id: 'core.onboarding-settings',
      pluginId: 'core',
      slot: 'onboarding.step',
      order: 25,
      title: 'onboarding.general.title',
      description: 'onboarding.general.description',
      component: 'OnboardingSettingsComponent',
    });
    expect(typeof OnboardingSettingsPanel.components.OnboardingSettingsComponent).toBe('function');

    const injector = TestBed.inject(EnvironmentInjector);
    await expect(runInInjectionContext(injector, () => OnboardingSettingsPanel.hooks!.complete())).resolves.toBe(true);
    expect(saveWorkspace).toHaveBeenCalledWith({ workFolder: 'workdocs/ai' });
    expect(saveGeneral).toHaveBeenCalledWith({ sessionPermission: 'edits' });
    expect(() => runInInjectionContext(injector, () => OnboardingSettingsPanel.hooks!.closed?.())).not.toThrow();
  });

  it('renders every theme slot through the DOM', () => {
    const fixture = mount();
    for (const slot of Object.values(onboardingSettingsTheme)) {
      const tokens = slot.split(/\s+/).filter(Boolean);
      const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
        tokens.every((token) => candidate.classList.contains(token))
      );
      expect(rendered, `theme slot classes: ${slot}`).toBeTruthy();
    }
  });
});
