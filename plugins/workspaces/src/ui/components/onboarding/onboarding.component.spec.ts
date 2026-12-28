/**
 * @module harness-workspaces/ui/components/onboarding/onboarding.component.spec
 * @summary Contract coverage for {@link DcfHarnessWorkspacesOnboardingComponent}: the name follows
 * the folder, the empty field is marked and focused, the shared folder browser opens and fills the
 * folder, a refused folder shows its text under the field, the approval mode starts right with
 * the chat's names and texts, and every theme slot renders.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { provideTranslateParser, provideTranslateService, TranslateService } from '@ngx-translate/core';
import { provideRouter } from '@angular/router';

import { I18nParser, NgxMediaService } from '@decaf-ts/for-angular';
import {
  HARNESS_WORKSPACE_PAGE,
  HarnessPreferencesService,
  HarnessUiApi,
} from '@decaf-ts/harness-core/ui/common';
import type { HarnessGeneralValues } from '@decaf-ts/harness-core/ui/common';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { createHarnessApi, workspaceView } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import en from '../../i18n/en.json';
import { DcfHarnessWorkspacesOnboardingComponent } from './onboarding.component';
import { DcfHarnessOnboardingService, OnboardingStepScope } from '@decaf-ts/harness-core/ui/shell';
import { DcfHarnessWorkspacesOnboardingService } from '../../services/onboarding.service';
import type { OnboardingApprovalMode } from '../../services/onboarding.service';
import { onboardingTheme } from './theme';

const TRANSLATIONS = {
  onboarding: en.onboarding,
  harness: {
    workspace: {
      approval: {
        mode: {
          agent: 'Use agent permissions',
          edits: 'Accept edits',
          auto: 'Auto-approve',
          full: 'Bypass permissions',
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
      description: 'Commands, skills, plugins, downloads and the key of the secrets. Changing it takes effect when the app restarts.',
      change: 'Change',
      newFolder: 'New folder',
      pathPlaceholder: '/home/you/harness-home',
      hint: 'Takes effect when the app restarts. The current folder stays where it is.',
      save: 'Save',
      cancel: 'Cancel',
      readOnly: 'Set by the environment variable HARNESS__HOME; it cannot be changed here.',
      restart: 'Saved. It takes effect when the app restarts. The current folder stays in use until then.',
      inUse: 'In use',
      afterRestart: 'After restart',
      failed: 'It failed: {reason}',
      failedCopy: 'Could not switch to {path}: {reason}. The current folder stays in use.',
      errors: {
        empty: 'Type the folder path.',
        relative: 'Type the full path of the folder.',
        notEmpty: 'Choose a new or empty folder.',
        insideWorkspace: 'This folder is inside a workspace. Choose another folder.',
        protected: 'This folder is protected. Choose another folder.',
      },
    },
    workspaces: {
      field: {
        browse: 'Browse folders',
        useFolder: 'Use this folder',
        newFolder: 'New folder name',
        createFolder: 'Create folder',
      },
      loading: 'Loading…',
      filesEmpty: 'No subfolders.',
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

describe('DcfHarnessWorkspacesOnboardingComponent', () => {
  let api: Record<HarnessApiMethod, Mock>;
  let general: WritableSignal<HarnessGeneralValues>;
  let saveGeneral: Mock;
  let workspace: WritableSignal<{ workFolder: string }>;
  let saveWorkspace: Mock;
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
    TestBed.configureTestingModule({
      imports: [DcfHarnessWorkspacesOnboardingComponent],
      providers: [
        OnboardingStepScope,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideTranslateService({ parser: provideTranslateParser(I18nParser) }),
        provideRouter([]),
        mediaProvider(),
        { provide: HarnessUiApi, useValue: api },
        { provide: HarnessPreferencesService, useValue: { general, workspace, loaded: Promise.resolve(), saveGeneral, saveWorkspace } },
        {
          provide: HARNESS_WORKSPACE_PAGE,
          useValue: { activeWorkspaceId: signal<string | null>(null), refresh: vi.fn(async () => undefined) },
        },
      ],
    });
  }

  beforeEach(() => {
    configure();
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  function mount(): ReturnType<typeof TestBed.createComponent<DcfHarnessWorkspacesOnboardingComponent>> {
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', TRANSLATIONS);
    translate.use('en');
    http = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(DcfHarnessWorkspacesOnboardingComponent);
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
    fixture.detectChanges();
    return fixture;
  }

  const requested = (): string | undefined =>
    TestBed.inject(DcfHarnessOnboardingService).focusRequest()?.selector;

  function root(fixture: ReturnType<typeof mount>): HTMLElement {
    return fixture.nativeElement as HTMLElement;
  }

  function input(fixture: ReturnType<typeof mount>, testId: string): HTMLInputElement {
    const element = root(fixture).querySelector<HTMLInputElement>(`ngx-decaf-input[data-testid="${testId}"] input`);
    expect(element, `input ${testId}`).toBeTruthy();
    return element!;
  }

  function type(fixture: ReturnType<typeof mount>, testId: string, value: string): void {
    const element = input(fixture, testId);
    element.value = value;
    element.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  }

  function click(fixture: ReturnType<typeof mount>, testId: string): void {
    const button = root(fixture).querySelector(`[data-testid="${testId}"] button`);
    expect(button, `button ${testId}`).toBeTruthy();
    (button as HTMLElement).click();
    fixture.detectChanges();
  }

  it('the name follows the folder', () => {
    api.workspacePickerList.mockReturnValue(
      of({
        path: '/home/voce/projetos',
        entries: [{ name: 'loja', type: 'directory' }],
        truncated: false,
      })
    );
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

    type(fixture, 'onboarding-workspace-folder', '/home/voce/projetos/loja');
    expect(service.name()).toBe('loja');
    expect(input(fixture, 'onboarding-workspace-name').value).toBe('loja');

    type(fixture, 'onboarding-workspace-name', 'Minha loja');
    expect(service.name()).toBe('Minha loja');
    type(fixture, 'onboarding-workspace-folder', '/home/voce/projetos/api');
    expect(service.name()).toBe('Minha loja');
    expect(input(fixture, 'onboarding-workspace-name').value).toBe('Minha loja');
  });

  it('marks and focuses the folder field when it is empty', async () => {
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();

    expect(saveGeneral).not.toHaveBeenCalled();
    expect(api.createWorkspace).not.toHaveBeenCalled();
    const error = root(fixture).querySelector('[data-testid="onboarding-workspace-error"]');
    expect(error, 'folder error').toBeTruthy();
    expect(error?.textContent).toContain('Choose a folder.');
    expect(error?.querySelector('[role="alert"]')).toBeTruthy();
    const folder = input(fixture, 'onboarding-workspace-folder');
    expect(folder.getAttribute('aria-invalid')).toBe('true');
    expect(folder.getAttribute('aria-describedby')).toBe(fixture.componentInstance.folderErrorId);
    expect(root(fixture).querySelector(`[id="${fixture.componentInstance.folderErrorId}"]`)).toBeTruthy();
    expect(requested()).toBe('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input');
  });

  it('fills the folder with the chosen directory through the shared browser', async () => {
    api.workspacePickerList.mockReturnValue(
      of({
        path: '/home/voce/projetos',
        entries: [{ name: 'loja', type: 'directory' }],
        truncated: false,
      })
    );
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

    click(fixture, 'onboarding-workspace-choose');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).not.toBeNull();

    click(fixture, 'onboarding-workspace-choose');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).toBeNull();

    click(fixture, 'onboarding-workspace-choose');
    click(fixture, 'new-workspace-browser-use');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).toBeNull();
    expect(service.folder()).toBe('/home/voce/projetos');
    expect(service.name()).toBe('projetos');
    expect(input(fixture, 'onboarding-workspace-folder').value).toBe('/home/voce/projetos');

    click(fixture, 'onboarding-workspace-choose');
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).not.toBeNull();
    const escape = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(escape);
    fixture.detectChanges();
    expect(root(fixture).querySelector('ngx-decaf-harness-workspaces-folder-browser')).toBeNull();
    expect(requested()).toBe('[data-testid="onboarding-workspace-choose"] button');
  });

  it('moves the list when the folder field names an existing folder', () => {
    vi.useFakeTimers();
    api.workspacePickerList.mockImplementation((path?: string) =>
      of({
        path: path ?? '/home',
        entries: [{ name: path === '/home/outra' ? 'novo' : 'antigo', type: 'directory' }],
        truncated: false,
        home: '/home',
      })
    );
    const fixture = mount();
    click(fixture, 'onboarding-workspace-choose');
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser-entry-antigo"]')).not.toBeNull();
    type(fixture, 'onboarding-workspace-folder', '/home/outra');
    vi.advanceTimersByTime(250);
    fixture.detectChanges();
    expect(api.workspacePickerList).toHaveBeenLastCalledWith('/home/outra');
    expect(root(fixture).querySelector('[data-testid="new-workspace-browser-entry-novo"]')).not.toBeNull();
  });

  it('says why the folder was refused', async () => {
    const cases: { status: number; body?: unknown; text: string }[] = [
      { status: 403, text: 'This folder is protected. Choose the folder of a project.' },
      { status: 400, text: 'This folder does not exist, or it is a file.' },
      { status: 500, body: 'boom', text: 'It failed: boom' },
    ];
    for (const entry of cases) {
      TestBed.resetTestingModule();
      configure();
      api.createWorkspace.mockReturnValue(throwError(() => ({ status: entry.status, error: entry.body })));
      const fixture = mount();
      const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

      type(fixture, 'onboarding-workspace-folder', '/etc');
      await expect(service.complete()).resolves.toBe(false);
      fixture.detectChanges();

      const error = root(fixture).querySelector('[data-testid="onboarding-workspace-error"]');
      expect(error?.textContent, `status ${entry.status}`).toContain(entry.text);
      expect(input(fixture, 'onboarding-workspace-folder').value).toBe('/etc');
      expect(input(fixture, 'onboarding-workspace-name').value).toBe('etc');
    }
  });

  it('the approval mode starts right', () => {
    TestBed.resetTestingModule();
    configure({ sessionPermission: 'auto' });
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

    expect(service.mode()).toBe('auto');
    expect(root(fixture).textContent).toContain('Auto-approve');
    expect(root(fixture).textContent).toContain('Approves routine actions and asks about risky ones');
    expect(fixture.componentInstance.modeOptions).toEqual([
      { value: 'agent', text: 'harness.workspace.approval.mode.agent' },
      { value: 'edits', text: 'harness.workspace.approval.mode.edits' },
      { value: 'auto', text: 'harness.workspace.approval.mode.auto' },
      { value: 'full', text: 'harness.workspace.approval.mode.full' },
    ]);

    const description = root(fixture).querySelector('[data-testid="onboarding-workspace-mode-description"]');
    for (const [mode, text] of [
      ['agent', "Follows the agent's own permission settings"],
      ['edits', 'File edits apply without asking'],
      ['auto', 'Approves routine actions and asks about risky ones'],
      ['full', 'Never asks before acting'],
    ] as [OnboardingApprovalMode, string][]) {
      service.setMode(mode);
      fixture.detectChanges();
      expect(description?.textContent).toContain(text);
    }

    TestBed.resetTestingModule();
    configure({ sessionPermission: '' });
    const empty = mount();
    expect(TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService).mode()).toBe('edits');
    expect(root(empty).textContent).toContain('Accept edits');
    expect(root(empty).textContent).toContain('File edits apply without asking');
  });

  it('draws the work folder field and the global folder row', async () => {
    TestBed.resetTestingModule();
    configure({}, 'docs/ai');
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);
    await fixture.whenStable();
    fixture.detectChanges();

    expect(input(fixture, 'onboarding-workspace-workfolder').value).toBe('docs/ai');
    expect(root(fixture).querySelector('[data-testid="onboarding-workspace-workfolder-description"]')?.textContent).toContain(
      'Created when the AI first writes there.'
    );
    const row = root(fixture).querySelector('ngx-decaf-harness-home-row');
    expect(row, 'global folder row').toBeTruthy();
    expect(row?.querySelector('[data-testid="home-path"]')?.textContent?.trim()).toBe('/home/voce/.decaf-harness');

    type(fixture, 'onboarding-workspace-workfolder', '/etc/absolute');
    expect(service.workFolder()).toBe('/etc/absolute');
    saveWorkspace.mockRejectedValueOnce({ status: 400, error: 'Work folder must be a relative path' });
    type(fixture, 'onboarding-workspace-folder', '/tmp/proj');
    await expect(service.complete()).resolves.toBe(false);
    fixture.detectChanges();
    const error = root(fixture).querySelector('[data-testid="onboarding-workspace-workfolder-error"]');
    expect(error?.textContent).toContain('Use a relative path inside the workspace.');
    const field = input(fixture, 'onboarding-workspace-workfolder');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-describedby')).toBe(fixture.componentInstance.workFolderErrorId);
    expect(requested()).toBe('ngx-decaf-input[data-testid="onboarding-workspace-workfolder"] input');
    expect(field).toBeTruthy();
    expect(api.createWorkspace).not.toHaveBeenCalled();
  });

  it('creates the workspace and leaves for its chat', async () => {
    api.createWorkspace.mockReturnValue(
      of({ workspace: workspaceView({ workspaceId: 'ws-first', title: 'loja' }), created: true })
    );
    const fixture = mount();
    const service = TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);

    type(fixture, 'onboarding-workspace-folder', '/tmp/loja');
    await expect(service.complete()).resolves.toBe(true);
    expect(saveGeneral).toHaveBeenCalledWith({ sessionPermission: 'edits' });
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/tmp/loja', title: 'loja' });
    await expect(service.leave()).resolves.toBe('/workspace/ws-first');
  });

  it('renders every theme slot through the DOM', () => {
    const fixture = mount();
    for (const slot of Object.values(onboardingTheme)) {
      const tokens = slot.split(/\s+/).filter(Boolean);
      const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
        tokens.every((token) => candidate.classList.contains(token))
      );
      expect(rendered, `theme slot classes: ${slot}`).toBeTruthy();
    }
  });
});
