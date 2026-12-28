/**
 * @module harness-workspaces/ui/services/onboarding.service.spec
 * @summary Unit coverage for {@link DcfHarnessWorkspacesOnboardingService} and the panel hooks of
 * `workspaces.onboarding`: the name following the folder, the mode starting at the stored value
 * or `edits`, creating or skipping, and the reason a refused folder gives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';
import { EnvironmentInjector, createEnvironmentInjector, isSignal, runInInjectionContext, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { provideTranslateService } from '@ngx-translate/core';
import { getPluginContributions } from '@decaf-ts/ui-decorators/plugin';
import {
  HARNESS_WORKSPACE_PAGE,
  HarnessPreferencesService,
  HarnessUiApi,
} from '@decaf-ts/harness-core/ui/common';
import type { HarnessGeneralValues } from '@decaf-ts/harness-core/ui/common';
import { GENERAL_VALUES } from '@harness/testing/general-values';
import { DcfHarnessOnboardingService, OnboardingStepScope } from '@decaf-ts/harness-core/ui/shell';
import { createHarnessApi, workspaceView } from '@harness/testing/harness-fixtures';
import type { HarnessApiMethod } from '@harness/testing/harness-fixtures';
import {
  DcfHarnessWorkspacesOnboardingService,
  ONBOARDING_APPROVAL_MODES,
  ONBOARDING_WORKSPACE_CREATING_KEY,
  onboardingFolderName,
} from './onboarding.service';
import { WorkspacesOnboardingPanel } from '../panels';

interface PageStub {
  activeWorkspaceId: WritableSignal<string | null>;
  refresh: Mock;
}

describe('DcfHarnessWorkspacesOnboardingService', () => {
  let api: Record<HarnessApiMethod, Mock>;
  let general: WritableSignal<HarnessGeneralValues>;
  let saveGeneral: Mock;
  let workspace: WritableSignal<{ workFolder: string }>;
  let saveWorkspace: Mock;
  let loaded: Promise<void>;
  let page: PageStub;
  let core: { opening: WritableSignal<number>; requestFocus: Mock };

  function configure(values: Partial<HarnessGeneralValues> = {}, workFolder = 'workdocs/ai'): void {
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
    loaded = Promise.resolve();
    page = { activeWorkspaceId: signal<string | null>(null), refresh: vi.fn(async () => undefined) };
    core = { opening: signal(1), requestFocus: vi.fn() };
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    TestBed.configureTestingModule({
      providers: [
        { provide: DcfHarnessOnboardingService, useValue: core },
        OnboardingStepScope,
        provideTranslateService(),
        { provide: HarnessUiApi, useValue: api },
        {
          provide: HarnessPreferencesService,
          useValue: { general, workspace, loaded, saveGeneral, saveWorkspace },
        },
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
      ],
    });
  }

  function service(): DcfHarnessWorkspacesOnboardingService {
    return TestBed.inject(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);
  }

  beforeEach(() => {
    configure();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('the name follows the folder until the person types another', () => {
    const subject = service();
    subject.setFolder('/home/voce/projetos/loja');
    expect(subject.name()).toBe('loja');
    subject.setFolder('/home/voce/projetos/site/');
    expect(subject.name()).toBe('site');

    subject.setName('Meu projeto');
    subject.setFolder('/home/voce/projetos/api');
    expect(subject.name()).toBe('Meu projeto');
  });

  it('takes the last part of the path as the folder name', () => {
    expect(onboardingFolderName('/home/voce/projetos/loja')).toBe('loja');
    expect(onboardingFolderName('/etc/')).toBe('etc');
    expect(onboardingFolderName('/')).toBe('');
    expect(onboardingFolderName('')).toBe('');
    expect(onboardingFolderName('   ')).toBe('');
    expect(onboardingFolderName('C:\\Users\\ana\\projetos\\loja')).toBe('loja');
    expect(onboardingFolderName('C:\\Users\\ana\\loja\\')).toBe('loja');
    expect(onboardingFolderName('C:\\')).toBe('');
    expect(onboardingFolderName('D:/work/site/')).toBe('site');
    expect(onboardingFolderName('\\\\server\\share\\docs')).toBe('docs');
  });

  it('creates or skips', async () => {
    const workspace = workspaceView({ workspaceId: 'ws-new', title: 'proj' });
    api.createWorkspace.mockReturnValue(of({ workspace, created: true }));
    const subject = service();
    subject.setFolder('/tmp/proj');

    const created = await subject.complete();

    expect(created).toBe(true);
    expect(saveWorkspace).toHaveBeenCalledWith({ workFolder: 'workdocs/ai' });
    expect(saveGeneral).toHaveBeenCalledWith({ sessionPermission: 'edits' });
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/tmp/proj', title: 'proj' });
    expect(saveGeneral.mock.invocationCallOrder[0]).toBeLessThan(api.createWorkspace.mock.invocationCallOrder[0]);
    expect(page.refresh).toHaveBeenCalledTimes(1);
    expect(subject.created()).toEqual(workspace);
    await expect(subject.leave()).resolves.toBe('/workspace/ws-new');

    TestBed.resetTestingModule();
    configure();
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-existing' }), created: false }));
    const existing = service();
    existing.setFolder('/tmp/proj');
    await expect(existing.complete()).resolves.toBe(true);
    await expect(existing.leave()).resolves.toBe('/workspace/ws-existing');

    TestBed.resetTestingModule();
    configure();
    const skip = service();
    page.activeWorkspaceId.set('ws-active');
    await expect(skip.leave()).resolves.toBe('/workspace/ws-active');
    expect(saveGeneral).not.toHaveBeenCalled();
    expect(saveWorkspace).not.toHaveBeenCalled();
    expect(api.createWorkspace).not.toHaveBeenCalled();
    page.activeWorkspaceId.set(null);
    await expect(skip.leave()).resolves.toBe('/home');
  });

  it('asks the server once for two presses while creating', async () => {
    let release: (() => void) | undefined;
    api.createWorkspace.mockReturnValue(
      new Observable((observer) => {
        release = () => {
          observer.next({ workspace: workspaceView({ workspaceId: 'ws-1' }), created: true });
          observer.complete();
        };
      })
    );
    const subject = service();
    subject.setFolder('/tmp/proj');
    const first = subject.complete();
    await vi.waitFor(() => expect(api.createWorkspace).toHaveBeenCalledTimes(1));
    await expect(subject.complete()).resolves.toBe(false);
    expect(api.createWorkspace).toHaveBeenCalledTimes(1);
    expect(subject.busy()).toBe(true);
    release?.();
    await expect(first).resolves.toBe(true);
    expect(subject.busy()).toBe(false);
  });

  it('says why the folder was refused', async () => {
    const cases: { status: number; body?: unknown; key: string; reason?: string }[] = [
      { status: 403, key: 'onboarding.workspace.folder.protected' },
      { status: 400, key: 'onboarding.workspace.folder.notFound' },
      { status: 500, body: 'boom', key: 'onboarding.workspace.error.failed', reason: 'boom' },
    ];
    for (const entry of cases) {
      TestBed.resetTestingModule();
      configure();
      api.createWorkspace.mockReturnValue(
        throwError(() => ({ status: entry.status, error: entry.body }))
      );
      const subject = service();
      subject.setFolder('/etc');
      subject.setName('etc');

      await expect(subject.complete()).resolves.toBe(false);

      expect(subject.error()?.key, `status ${entry.status}`).toBe(entry.key);
      if (entry.reason) expect(subject.error()?.params?.['reason']).toBe(entry.reason);
      expect(subject.folder()).toBe('/etc');
      expect(subject.name()).toBe('etc');
      expect(subject.created()).toBeNull();
      expect(subject.busy()).toBe(false);
    }

    TestBed.resetTestingModule();
    configure();
    const empty = service();
    await expect(empty.complete()).resolves.toBe(false);
    expect(empty.error()?.key).toBe('onboarding.workspace.folder.empty');
    expect(saveGeneral).not.toHaveBeenCalled();
    expect(api.createWorkspace).not.toHaveBeenCalled();

    TestBed.resetTestingModule();
    configure();
    saveGeneral.mockRejectedValueOnce({ status: 500, error: 'bad save' });
    const unsaved = service();
    unsaved.setFolder('/tmp/proj');
    await expect(unsaved.complete()).resolves.toBe(false);
    expect(unsaved.error()?.key).toBe('onboarding.workspace.error.failed');
    expect(unsaved.error()?.params?.['reason']).toBe('bad save');
    expect(api.createWorkspace).not.toHaveBeenCalled();
  });

  it('the approval mode starts right', async () => {
    const cases: [HarnessGeneralValues['sessionPermission'], string][] = [
      ['', 'edits'],
      ['agent', 'agent'],
      ['edits', 'edits'],
      ['auto', 'auto'],
      ['full', 'full'],
    ];
    for (const [stored, expected] of cases) {
      TestBed.resetTestingModule();
      configure({ sessionPermission: stored });
      const subject = service();
      await loaded;
      expect(subject.mode(), `stored "${stored}"`).toBe(expected);
      expect(subject.modes).toEqual(['agent', 'edits', 'auto', 'full']);
      expect(ONBOARDING_APPROVAL_MODES).toEqual(['agent', 'edits', 'auto', 'full']);
    }

    TestBed.resetTestingModule();
    general = signal<HarnessGeneralValues>({ ...GENERAL_VALUES, sessionPermission: '' });
    let resolveLoaded: (() => void) | undefined;
    loaded = new Promise<void>((resolve) => (resolveLoaded = resolve));
    saveGeneral = vi.fn(async (patch: Partial<HarnessGeneralValues>) => {
      general.set({ ...general(), ...patch });
      return general();
    });
    workspace = signal({ workFolder: 'docs/ai' });
    saveWorkspace = vi.fn(async (patch: { workFolder: string }) => {
      workspace.set({ ...workspace(), ...patch });
      return workspace();
    });
    page = { activeWorkspaceId: signal<string | null>(null), refresh: vi.fn(async () => undefined) };
    core = { opening: signal(1), requestFocus: vi.fn() };
    api = createHarnessApi<Mock>((implementation) => vi.fn(implementation));
    TestBed.configureTestingModule({
      providers: [
        { provide: DcfHarnessOnboardingService, useValue: core },
        OnboardingStepScope,
        provideTranslateService(),
        { provide: HarnessUiApi, useValue: api },
        { provide: HarnessPreferencesService, useValue: { general, workspace, loaded, saveGeneral, saveWorkspace } },
        { provide: HARNESS_WORKSPACE_PAGE, useValue: page },
      ],
    });
    const late = service();
    expect(late.mode()).toBe('edits');
    general.set({ ...general(), sessionPermission: 'auto' });
    resolveLoaded?.();
    await vi.waitFor(() => expect(late.mode()).toBe('auto'));

    late.setMode('full');
    expect(late.mode()).toBe('full');
    late.setMode('nope' as never);
    expect(late.mode()).toBe('full');
  });

  it('the work folder starts at the stored value', async () => {
    TestBed.resetTestingModule();
    configure({}, 'docs/ai');
    const subject = service();
    await loaded;
    expect(subject.workFolder()).toBe('docs/ai');

    TestBed.resetTestingModule();
    configure({}, '');
    const fallback = service();
    await loaded;
    expect(fallback.workFolder()).toBe('workdocs/ai');

    fallback.setWorkFolder('plans/ai');
    expect(fallback.workFolder()).toBe('plans/ai');
  });

  it('stores the work folder before creating the workspace', async () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-new' }), created: true }));
    const subject = service();
    subject.setFolder('/tmp/proj');
    subject.setName('proj');
    subject.setWorkFolder('docs/ai');
    subject.setMode('auto');

    await expect(subject.complete()).resolves.toBe(true);

    expect(saveWorkspace).toHaveBeenCalledWith({ workFolder: 'docs/ai' });
    expect(saveGeneral).toHaveBeenCalledWith({ sessionPermission: 'auto' });
    expect(api.createWorkspace).toHaveBeenCalledWith({ path: '/tmp/proj', title: 'proj' });
    expect(saveWorkspace.mock.invocationCallOrder[0]).toBeLessThan(saveGeneral.mock.invocationCallOrder[0]);
    expect(saveGeneral.mock.invocationCallOrder[0]).toBeLessThan(api.createWorkspace.mock.invocationCallOrder[0]);

    TestBed.resetTestingModule();
    configure();
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-empty' }), created: true }));
    const empty = service();
    empty.setFolder('/tmp/proj');
    empty.setWorkFolder('   ');
    await expect(empty.complete()).resolves.toBe(true);
    expect(saveWorkspace).toHaveBeenCalledWith({ workFolder: 'workdocs/ai' });
  });

  it('says why the work folder was refused', async () => {
    saveWorkspace.mockRejectedValueOnce({ status: 400, error: 'Work folder must be a relative path' });
    const subject = service();
    subject.setFolder('/tmp/proj');
    subject.setWorkFolder('/absolute');

    await expect(subject.complete()).resolves.toBe(false);

    expect(subject.workFolderError()?.key).toBe('onboarding.workspace.workFolder.invalid');
    expect(subject.error()).toBeNull();
    expect(saveGeneral).not.toHaveBeenCalled();
    expect(api.createWorkspace).not.toHaveBeenCalled();
    expect(subject.workFolder()).toBe('/absolute');
    expect(subject.folder()).toBe('/tmp/proj');
    subject.setWorkFolder('docs/ai');
    expect(subject.workFolderError()).toBeNull();

    TestBed.resetTestingModule();
    configure();
    saveWorkspace.mockRejectedValueOnce({ status: 500, error: 'disk full' });
    const failed = service();
    failed.setFolder('/tmp/proj');
    await expect(failed.complete()).resolves.toBe(false);
    expect(failed.workFolderError()?.key).toBe('onboarding.workspace.error.failed');
    expect(failed.workFolderError()?.params?.['reason']).toBe('disk full');
  });

  it('a new opening drops what was typed and reads the stored values again', async () => {
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-old' }), created: true }));
    const subject = service();
    subject.setName('Antigo');
    subject.setFolder('/tmp/antigo');
    subject.setWorkFolder('old/ai');
    subject.setMode('full');
    await expect(subject.complete()).resolves.toBe(true);
    expect(subject.created()).not.toBeNull();

    general.set({ ...general(), sessionPermission: 'agent' });
    workspace.set({ workFolder: 'docs/ai' });
    core.opening.set(2);
    TestBed.tick();
    await loaded;
    expect(subject.folder()).toBe('');
    expect(subject.name()).toBe('');
    expect(subject.mode()).toBe('agent');
    expect(subject.workFolder()).toBe('docs/ai');
    expect(subject.created()).toBeNull();
    await expect(subject.leave()).resolves.toBe('/home');

    subject.setFolder('/tmp/novo');
    subject.closed();
    expect(subject.folder()).toBe('');
    expect(subject.created()).toBeNull();
  });

  it('N1 the workspace step service is disposed with the plugin injector', async () => {
    const child = createEnvironmentInjector(
      [OnboardingStepScope],
      TestBed.inject(EnvironmentInjector)
    );
    const scoped = child.get(OnboardingStepScope).get(DcfHarnessWorkspacesOnboardingService);
    scoped.setFolder('/tmp/old');
    scoped.setName('Antigo');
    expect(scoped.folder()).toBe('/tmp/old');
    child.destroy();
    expect(scoped.folder()).toBe('');
    expect(scoped.name()).toBe('');
    expect(scoped.created()).toBeNull();
    core.opening.set(2);
    TestBed.tick();
    await loaded;
    expect(scoped.folder()).toBe('');
    expect(api.createWorkspace).not.toHaveBeenCalled();
  });

  it('asks the window to focus the field with the error', async () => {
    const subject = service();
    await expect(subject.complete()).resolves.toBe(false);
    expect(core.requestFocus).toHaveBeenLastCalledWith('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input');
    subject.setFolder('/tmp/proj');
    saveWorkspace.mockRejectedValueOnce({ status: 400, error: 'bad' });
    await expect(subject.complete()).resolves.toBe(false);
    expect(core.requestFocus).toHaveBeenLastCalledWith('ngx-decaf-input[data-testid="onboarding-workspace-workfolder"] input');
    subject.setWorkFolder('docs/ai');
    api.createWorkspace.mockReturnValueOnce(throwError(() => ({ status: 403 })));
    await expect(subject.complete()).resolves.toBe(false);
    expect(core.requestFocus).toHaveBeenLastCalledWith('ngx-decaf-input[data-testid="onboarding-workspace-folder"] input');
  });

  it('the panel offers the step with its hooks in the plugin injector', async () => {
    const contributions = getPluginContributions(WorkspacesOnboardingPanel, 'panel') as {
      id: string;
      slot: string;
      order: number;
      title: string;
      description: string;
      component: string;
      props: Record<string, unknown>;
    }[];
    expect(contributions).toHaveLength(1);
    expect(contributions[0]).toMatchObject({
      id: 'workspaces.onboarding',
      slot: 'onboarding.step',
      order: 30,
      title: 'onboarding.workspace.title',
      description: 'onboarding.workspace.description',
      props: { skippable: true },
    });
    expect(typeof WorkspacesOnboardingPanel.components.OnboardingComponent).toBe('function');

    const injector = TestBed.inject(EnvironmentInjector);
    api.createWorkspace.mockReturnValue(of({ workspace: workspaceView({ workspaceId: 'ws-hook' }), created: true }));
    const status = runInInjectionContext(injector, () => WorkspacesOnboardingPanel.hooks!.status?.());
    expect(isSignal(status)).toBe(true);
    expect(status?.()).toBeNull();
    const complete = runInInjectionContext(injector, () => WorkspacesOnboardingPanel.hooks!.complete());
    await expect(complete).resolves.toBe(false);
    const subject = service();
    subject.setFolder('/tmp/hook');
    const gate = runInInjectionContext(injector, () => WorkspacesOnboardingPanel.hooks!.complete());
    await expect(gate).resolves.toBe(true);
    expect(subject.busy()).toBe(false);
    const leave = await runInInjectionContext(injector, () => WorkspacesOnboardingPanel.hooks!.leave?.());
    expect(leave).toBe('/workspace/ws-hook');
  });

  it('shows the creating status while complete runs', async () => {
    const subject = service();
    subject.busy.set(true);
    expect(subject.status()).toEqual({ kind: 'busy', text: ONBOARDING_WORKSPACE_CREATING_KEY });
    subject.busy.set(false);
    expect(subject.status()).toBeNull();
  });
});
