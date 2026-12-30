/**
 * @module harness-providers/ui/components/pane/pane.component.spec
 * @summary The header and the notices of the selected provider alone, over the real services: rename, removal and save.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as appEn } from '@harness/testing/catalogs';
import { DcfHarnessProvidersCliService } from '../../../cli/ui/services/cli.service';
import { CLI_TRANSPORT } from '../../../cli/ui/transport/cli.transport';
import pluginEn from '../../i18n/en.json';
import { DcfHarnessProvidersService } from '../../services/providers.service';
import { PROVIDERS_STATE } from '../../services/state';
import { PROVIDERS_TRANSPORT } from '../../transport/providers.transport';
import { DcfHarnessProvidersPaneComponent } from './pane.component';

const app = appEn as any;
const en = {
  ...app,
  harness: {
    ...app.harness,
    ai: { ...app.harness.ai, cli: pluginEn.harness.ai.cli, providers: { ...pluginEn.harness.ai.providers, ...app.harness.ai.providers } },
  },
};
const text = en.harness.ai.providers;

const provider = {
  id: 'acme',
  label: 'Acme',
  baseUrl: 'https://acme.test/v1',
  protocol: 'openai-completions',
  models: [{ id: 'alpha' }],
  enabled: true,
  hasCredential: false,
  createdAt: 1,
  updatedAt: 1,
};

type Confirm = { confirmRemoval: (title: string, message: string) => Promise<boolean> };

describe('DcfHarnessProvidersPaneComponent', () => {
  const fixtures: ComponentFixture<DcfHarnessProvidersPaneComponent>[] = [];
  let transport: Record<string, ReturnType<typeof vi.fn>>;

  const setup = (more: unknown[] = []): void => {
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: transport },
        ...(more as []),
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  };

  beforeEach(() => {
    transport = {
      list: vi.fn(async () => [provider]),
      update: vi.fn(async (_id: string, body: object) => ({ ...provider, ...body })),
      remove: vi.fn(async () => undefined),
      pinnedSessions: vi.fn(async () => [{ sessionId: 's1', title: '<b>x</b>', model: 'alpha' }]),
    };
  });

  afterEach(() => {
    fixtures.splice(0).forEach((fixture) => fixture.destroy());
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => document.querySelector<T>(selector);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixtures.forEach((fixture) => fixture.detectChanges());
      check();
    }, 4000);
  const click = async (testId: string): Promise<void> => {
    await until(() => expect(find(`[data-testid="${testId}"]`)).not.toBeNull());
    const host = find(`[data-testid="${testId}"]`)!;
    (host.querySelector<HTMLElement>('button') ?? host).click();
    fixtures.forEach((fixture) => fixture.detectChanges());
  };

  function mount(part: 'header' | 'status' = 'header'): void {
    const fixture = TestBed.createComponent(DcfHarnessProvidersPaneComponent);
    fixture.componentRef.setInput('part', part);
    fixtures.push(fixture);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  it('C60 renames in place', async () => {
    setup();
    await TestBed.inject(DcfHarnessProvidersService).load();
    mount();
    const name = () => find('[data-testid="provider-name"]')!.textContent!.trim();
    const rename = async (value: string, key: string): Promise<void> => {
      await click('provider-menu');
      await click('provider-rename');
      await until(() => expect(find('input[name="provider-name"]')).not.toBeNull());
      expect(find('input[name="provider-name"]')!.getAttribute('aria-label')).toBe('Display name');
      const field = find<HTMLInputElement>('input[name="provider-name"]')!;
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      field.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await until(() => expect(find('input[name="provider-name"]')).toBeNull());
    };

    await rename('Renamed', 'Enter');
    await vi.waitFor(() => expect(transport['update']).toHaveBeenCalledExactlyOnceWith('acme', { label: 'Renamed' }));
    expect(name()).toBe('Renamed');
    await rename('Dropped', 'Escape');
    await rename('   ', 'Enter');
    expect(name()).toBe('Renamed');
    expect(transport['update']).toHaveBeenCalledOnce();
  });

  it('C61 removes only what was confirmed', async () => {
    setup();
    await TestBed.inject(DcfHarnessProvidersService).load();
    // The library confirmation does not answer in jsdom: its answer is given here.
    const confirm = vi
      .spyOn(DcfHarnessProvidersPaneComponent.prototype as unknown as Confirm, 'confirmRemoval')
      .mockResolvedValue(false);
    mount();
    await click('provider-menu');
    await click('provider-delete');
    await vi.waitFor(() => expect(confirm).toHaveBeenCalledOnce());
    expect(confirm.mock.calls[0][1]).toContain('<li>&lt;b&gt;x&lt;/b&gt;</li>');
    expect(confirm.mock.calls[0][1]).not.toContain('<b>');
    expect(transport['remove']).not.toHaveBeenCalled();

    confirm.mockResolvedValue(true);
    await click('provider-menu');
    await click('provider-delete');
    await vi.waitFor(() => expect(transport['remove']).toHaveBeenCalledExactlyOnceWith('acme'));
  });

  it('C62 reports the save and the program', async () => {
    setup();
    const state = TestBed.inject(DcfHarnessProvidersService);
    await state.load();
    mount('status');
    const notice = () => find('[data-testid="provider-notice"]')!.textContent!.trim();
    const alert = () => find('[data-testid="provider-save-error"]');

    let answer!: (row: unknown) => void;
    transport['update'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    state.patch({ label: 'Slow' });
    await until(() => expect(notice()).toBe(text.saving));
    expect(alert()).toBeNull();
    answer({ ...provider, label: 'Slow' });
    await until(() => expect(notice()).toBe(text.saved.replace('{provider}', 'Slow')));

    transport['update'].mockRejectedValueOnce(new Error('refused by the server'));
    state.patch({ label: 'Refused' });
    await until(() => expect(alert()!.textContent).toContain('refused by the server'));
    expect(notice()).toBe('');
    await click('provider-save-retry');
    await vi.waitFor(() => expect(transport['update']).toHaveBeenLastCalledWith('acme', { label: 'Refused' }));
    expect(transport['update']).toHaveBeenCalledTimes(3);
    await until(() => expect(alert()).toBeNull());

    // The same header for an installed program.
    fixtures.splice(0).forEach((fixture) => fixture.destroy());
    document.body.replaceChildren();
    TestBed.resetTestingModule();
    const view = {
      id: 'claude', label: 'Claude Code', installed: true, signedIn: true, version: '2.1.0', account: 'me@example.test', plan: 'max',
      on: true, command: '', way: 'auto', isolated: true, timeLimit: 30, profile: 'terminal', mcpServers: [], environment: [], models: [],
    };
    const cli = { list: async () => [view], get: async () => view };
    setup([
      { provide: CLI_TRANSPORT, useValue: cli },
      { provide: PROVIDERS_STATE, useExisting: DcfHarnessProvidersCliService },
    ]);
    const programs = TestBed.inject(DcfHarnessProvidersCliService);
    await programs.load();
    programs.select('claude');
    mount();
    await until(() => expect(document.querySelectorAll('[data-testid="provider-fact"]')).toHaveLength(3));
    expect([...document.querySelectorAll('[data-testid="provider-fact"]')].map((fact) => fact.textContent!.trim())).toEqual([
      'Installed, version 2.1.0',
      'Signed in as me@example.test',
      'Plan: max',
    ]);
    expect(find('[data-testid="provider-menu"]')).toBeNull();
    expect(document.querySelector('[role="menu"]')).toBeNull();
  });
});
