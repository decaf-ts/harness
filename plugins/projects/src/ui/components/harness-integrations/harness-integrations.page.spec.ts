import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TranslateService } from '@ngx-translate/core';
import { of } from 'rxjs';

import { HarnessIntegrationsPage } from './harness-integrations.page';
import {
  createFakeHarnessApi,
  createTranslateStub,
  expectNoAxeViolations,
  harnessRoot,
  harnessTestProviders,
  normalizeText,
} from '@harness/testing/harness-ui-testing';
import { projectView, workspaceView } from '@harness/testing/harness-fixtures';

function mount(): ComponentFixture<HarnessIntegrationsPage> {
  const fixture = TestBed.createComponent(HarnessIntegrationsPage);
  fixture.detectChanges();
  return fixture;
}

function byTestId<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<HarnessIntegrationsPage>,
  testId: string
): T | null {
  return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
}

function byTestIds<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<HarnessIntegrationsPage>,
  testId: string
): T[] {
  return Array.from(harnessRoot(fixture).querySelectorAll(`[data-testid="${testId}"]`)) as T[];
}

function byTestIdPrefix<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<HarnessIntegrationsPage>,
  prefix: string
): T[] {
  return Array.from(harnessRoot(fixture).querySelectorAll(`[data-testid^="${prefix}"]`)) as T[];
}

function innerButton(fixture: ComponentFixture<HarnessIntegrationsPage>, testId: string): HTMLButtonElement {
  const button = byTestId(fixture, testId)?.querySelector<HTMLButtonElement>('button') ?? null;
  expect(button, `button inside ${testId}`).not.toBeNull();
  return button as HTMLButtonElement;
}

function clickButton(fixture: ComponentFixture<HarnessIntegrationsPage>, testId: string): void {
  innerButton(fixture, testId).click();
  fixture.detectChanges();
}

function ruleSwitch(fixture: ComponentFixture<HarnessIntegrationsPage>, rule: string): HTMLInputElement {
  const input = byTestId(fixture, `integration-rule-${rule}`)?.querySelector<HTMLInputElement>('input') ?? null;
  expect(input, `switch inside integration-rule-${rule}`).not.toBeNull();
  return input as HTMLInputElement;
}

describe('HarnessIntegrationsPage', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [HarnessIntegrationsPage],
      providers: [{ provide: TranslateService, useValue: createTranslateStub() }],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the page shell, search and provider groups with stable testids', () => {
    const fixture = mount();

    expect(byTestId(fixture, 'integrations-page')).not.toBeNull();
    expect(byTestId(fixture, 'integrations-search')).not.toBeNull();
    expect(byTestId(fixture, 'integration-detail')).not.toBeNull();
    expect(byTestId(fixture, 'integration-connection')).not.toBeNull();
    expect(byTestId(fixture, 'integration-sync')).not.toBeNull();
    expect(byTestId(fixture, 'integration-status-mapping')).not.toBeNull();
    expect(byTestId(fixture, 'integration-field-mapping')).not.toBeNull();
    expect(byTestId(fixture, 'integration-recent-sync')).not.toBeNull();

    const groups = byTestIds(fixture, 'integrations-group');
    expect(groups.map((group) => group.getAttribute('data-group'))).toEqual(['ticketing', 'code', 'notify']);

    for (const id of ['jira', 'linear', 'zendesk', 'github', 'gitlab', 'slack']) {
      expect(byTestId(fixture, `integration-${id}`)).not.toBeNull();
    }
  });

  it('selects the first provider by default and switches selection on click', () => {
    const fixture = mount();

    const detail = byTestId(fixture, 'integration-detail');
    expect(detail?.getAttribute('data-provider')).toBe('jira');
    expect(innerButton(fixture, 'integration-jira').getAttribute('aria-pressed')).toBe('true');

    clickButton(fixture, 'integration-linear');

    expect(fixture.componentInstance.selectedId()).toBe('linear');
    expect(byTestId(fixture, 'integration-detail')?.getAttribute('data-provider')).toBe('linear');
    expect(innerButton(fixture, 'integration-linear').getAttribute('aria-pressed')).toBe('true');
    expect(innerButton(fixture, 'integration-jira').getAttribute('aria-pressed')).toBe('false');
  });

  it('toggles the connection scope segment', () => {
    const fixture = mount();
    const user = innerButton(fixture, 'integration-scope-user');
    const project = innerButton(fixture, 'integration-scope-project');

    expect(project.getAttribute('aria-pressed')).toBe('true');
    expect(user.getAttribute('aria-pressed')).toBe('false');

    clickButton(fixture, 'integration-scope-user');

    expect(fixture.componentInstance.drafts().scope).toBe('user');
    expect(innerButton(fixture, 'integration-scope-user').getAttribute('aria-pressed')).toBe('true');
    expect(innerButton(fixture, 'integration-scope-project').getAttribute('aria-pressed')).toBe('false');

    clickButton(fixture, 'integration-scope-project');

    expect(fixture.componentInstance.drafts().scope).toBe('project');
    expect(innerButton(fixture, 'integration-scope-project').getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles the sync direction segment', () => {
    const fixture = mount();
    expect(innerButton(fixture, 'integration-direction-two-way').getAttribute('aria-pressed')).toBe('true');

    clickButton(fixture, 'integration-direction-pull');
    expect(fixture.componentInstance.drafts().direction).toBe('pull');
    expect(innerButton(fixture, 'integration-direction-pull').getAttribute('aria-pressed')).toBe('true');
    expect(innerButton(fixture, 'integration-direction-two-way').getAttribute('aria-pressed')).toBe('false');

    clickButton(fixture, 'integration-direction-push');
    expect(fixture.componentInstance.drafts().direction).toBe('push');
    expect(innerButton(fixture, 'integration-direction-push').getAttribute('aria-pressed')).toBe('true');
    expect(innerButton(fixture, 'integration-direction-pull').getAttribute('aria-pressed')).toBe('false');

    clickButton(fixture, 'integration-direction-two-way');
    expect(fixture.componentInstance.drafts().direction).toBe('twoWay');
    expect(innerButton(fixture, 'integration-direction-two-way').getAttribute('aria-pressed')).toBe('true');
  });

  it('toggles every sync-rule switch and mirrors aria-checked', () => {
    const fixture = mount();

    for (const rule of ['createTasks', 'writeStatus', 'pushEvidence']) {
      const control = ruleSwitch(fixture, rule);
      expect(control.getAttribute('role')).toBe('switch');
      expect(control.getAttribute('aria-checked')).toBe('true');
      expect(control.checked).toBe(true);

      control.click();
      fixture.detectChanges();

      expect(fixture.componentInstance.isRuleOn(rule)).toBe(false);
      expect(ruleSwitch(fixture, rule).getAttribute('aria-checked')).toBe('false');
      expect(ruleSwitch(fixture, rule).checked).toBe(false);

      ruleSwitch(fixture, rule).click();
      fixture.detectChanges();

      expect(fixture.componentInstance.isRuleOn(rule)).toBe(true);
      expect(ruleSwitch(fixture, rule).getAttribute('aria-checked')).toBe('true');
      expect(ruleSwitch(fixture, rule).checked).toBe(true);
    }
  });

  it('renders a masked token and never exposes a secret value', () => {
    const fixture = mount();

    const masked = byTestId(fixture, 'integration-token-masked');
    expect(normalizeText(masked?.textContent)).toMatch(/^•+9f2a$/);
    expect(masked?.textContent).not.toContain('token');
    expect(byTestId(fixture, 'integration-token-replace')).not.toBeNull();

    const tokenInputs = Array.from(
      harnessRoot(fixture).querySelectorAll<HTMLInputElement>('input[data-testid^="integration-token"]')
    );
    expect(tokenInputs).toHaveLength(0);
  });

  it('renders the status-mapping rows with their testids and action tones', () => {
    const fixture = mount();

    const expected = ['to-do', 'in-progress', 'in-review', 'done', 'blocked'];
    expect(byTestIdPrefix(fixture, 'integration-status-row-').map((row) => row.getAttribute('data-testid'))).toEqual(
      expected.map((id) => `integration-status-row-${id}`)
    );

    for (const id of expected) {
      const row = byTestId(fixture, `integration-status-row-${id}`);
      expect(row).not.toBeNull();
      expect(row?.querySelectorAll('td')).toHaveLength(3);
      expect(row?.querySelector('[data-slot="pill"]')?.getAttribute('data-tone')).toBeTruthy();
    }
  });

  it('renders the field-mapping rows with their testids', () => {
    const fixture = mount();

    const expected = ['title', 'description', 'priority', 'externalId', 'labels'];
    expect(byTestIdPrefix(fixture, 'integration-field-row-').map((row) => row.getAttribute('data-testid'))).toEqual(
      expected.map((id) => `integration-field-row-${id}`)
    );

    for (const id of expected) {
      const row = byTestId(fixture, `integration-field-row-${id}`);
      expect(row).not.toBeNull();
      expect(row?.querySelectorAll('td')).toHaveLength(2);
    }
  });

  it('renders the recent-sync rows with their testids', () => {
    const fixture = mount();

    expect(byTestIdPrefix(fixture, 'integration-sync-').map((row) => row.getAttribute('data-testid'))).toEqual([
      'integration-sync-pull-1',
      'integration-sync-push-1',
      'integration-sync-skip-1',
    ]);
    expect(byTestId(fixture, 'integration-open-log')).not.toBeNull();
  });

  it('has no WCAG A/AA axe violations', async () => {
    const fixture = mount();

    await expectNoAxeViolations(harnessRoot(fixture));
  });
});

describe('HarnessIntegrationsPage scoped bindings', () => {
  let api: ReturnType<typeof createFakeHarnessApi>;

  beforeEach(() => {
    api = createFakeHarnessApi();
    api.projects.mockReturnValue(of([projectView({ id: 'p1', name: 'Alpha', key: 'ALP', workspaceId: 'ws-1' })]));
    api.workspaces.mockReturnValue(
      of([workspaceView({ workspaceId: 'ws-1', title: 'Main workspace', path: '/main' })])
    );
    TestBed.configureTestingModule({
      imports: [HarnessIntegrationsPage],
      providers: harnessTestProviders(api),
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(): ComponentFixture<HarnessIntegrationsPage> {
    const fixture = TestBed.createComponent(HarnessIntegrationsPage);
    fixture.detectChanges();
    return fixture;
  }

  function byTestId<T extends HTMLElement = HTMLElement>(
    fixture: ComponentFixture<HarnessIntegrationsPage>,
    testId: string
  ): T | null {
    return harnessRoot(fixture).querySelector(`[data-testid="${testId}"]`);
  }

  it('mounts the API-backed bindings panel for the first project without dropping the provider detail', () => {
    const fixture = mount();

    expect(fixture.componentInstance.selectedProjectId()).toBe('p1');
    expect(byTestId(fixture, 'integration-bindings')).not.toBeNull();
    expect(byTestId(fixture, 'integration-bindings-project-select')).not.toBeNull();
    expect(byTestId(fixture, 'integration-connection')).not.toBeNull();

    const selectHost = byTestId(fixture, 'integration-bindings-project-select')!;
    const combobox = selectHost.querySelector<HTMLElement>('[role="combobox"]');
    expect(combobox).not.toBeNull();
    combobox!.click();
    fixture.detectChanges();
    expect(
      Array.from(selectHost.querySelectorAll<HTMLElement>('[role="option"]')).map((option) =>
        normalizeText(option.textContent)
      )
    ).toEqual(['Alpha (ALP)']);

    const credentials = byTestId(fixture, 'credentials-section');
    const integrations = byTestId(fixture, 'integrations-bindings-section');
    expect(credentials?.getAttribute('data-scope-kind')).toBe('project');
    expect(integrations?.getAttribute('data-scope-kind')).toBe('project');
    expect(api.credentials).toHaveBeenCalledWith({ projectId: 'p1' });
    expect(api.integrations).toHaveBeenCalledWith({ projectId: 'p1' });
    expect(api.workspaceProjects).not.toHaveBeenCalled();
  });

  it('switches the scoped bindings to the selected workspace', () => {
    const fixture = mount();

    clickButton(fixture, 'integration-bindings-scope-workspace');

    expect(fixture.componentInstance.bindingScope()).toBe('workspace');
    expect(fixture.componentInstance.selectedWorkspaceId()).toBe('ws-1');
    expect(byTestId(fixture, 'integration-bindings-workspace-select')).not.toBeNull();
    expect(byTestId(fixture, 'credentials-section')?.getAttribute('data-scope-kind')).toBe('workspace');
    expect(byTestId(fixture, 'integrations-bindings-section')?.getAttribute('data-scope-kind')).toBe('workspace');
    expect(api.credentials).toHaveBeenCalledWith({ workspaceId: 'ws-1' });
    expect(api.integrations).toHaveBeenCalledWith({ workspaceId: 'ws-1' });
  });

  it('selecting another project re-scopes the bindings panel', () => {
    api.projects.mockReturnValue(
      of([
        projectView({ id: 'p1', name: 'Alpha', key: 'ALP', workspaceId: 'ws-1' }),
        projectView({ id: 'p2', name: 'Beta', key: 'BET' }),
      ])
    );

    const fixture = mount();
    const selectHost = byTestId(fixture, 'integration-bindings-project-select')!;
    const combobox = selectHost.querySelector<HTMLElement>('[role="combobox"]')!;
    combobox.click();
    fixture.detectChanges();
    const option = Array.from(selectHost.querySelectorAll<HTMLElement>('[role="option"]')).find(
      (candidate) => normalizeText(candidate.textContent) === 'Beta (BET)'
    );
    expect(option).toBeTruthy();
    option!.click();
    fixture.detectChanges();

    expect(fixture.componentInstance.selectedProjectId()).toBe('p2');
    expect(api.credentials).toHaveBeenCalledWith({ projectId: 'p2' });
  });
});
