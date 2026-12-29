/**
 * @module harness-providers/cli/ui/components/quota/quota.component.spec
 * @summary The profiles and the quota of a CLI alone, over the real service: create, token and the states.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as appEn } from '@harness/testing/catalogs';
import pluginEn from '../../../../ui/i18n/en.json';
import { PROVIDERS_TRANSPORT } from '../../../../ui/transport/providers.transport';
import type { CliProfileView } from '../../../shared/contracts';
import { DcfHarnessProvidersCliService } from '../../services/cli.service';
import { CLI_TRANSPORT } from '../../transport/cli.transport';
import { DcfHarnessProvidersQuotaComponent } from './quota.component';

const app = appEn as any;
const en = {
  ...app,
  harness: {
    ...app.harness,
    ai: { ...app.harness.ai, cli: pluginEn.harness.ai.cli, providers: { ...pluginEn.harness.ai.providers, ...app.harness.ai.providers } },
  },
};
const text = en.harness.ai.cli;

const view = {
  id: 'claude', label: 'Claude Code', installed: true, signedIn: true, on: true, command: '', way: 'auto', isolated: true,
  timeLimit: 30, profile: 'terminal', mcpServers: [], environment: [], models: [],
};
const terminal: CliProfileView = { id: 'terminal', name: 'terminal', signedIn: true, isDefault: false };
const work: CliProfileView = { id: 'p1', name: 'work', signedIn: false, isDefault: false };

describe('DcfHarnessProvidersQuotaComponent', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersQuotaComponent>;
  let cli: Record<string, ReturnType<typeof vi.fn>>;
  let profiles: CliProfileView[];

  beforeEach(() => {
    profiles = [terminal];
    cli = {
      list: vi.fn(async () => [view]),
      get: vi.fn(async () => view),
      usage: vi.fn(async () => ({ status: 'ok', stale: false, windows: [] })),
      profiles: vi.fn(async () => profiles),
      createProfile: vi.fn(async () => work),
      updateProfile: vi.fn(async () => work),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: {} },
        { provide: CLI_TRANSPORT, useValue: cli },
      ],
    });
    const translate = TestBed.inject(TranslateService);
    translate.setTranslation('en', en);
    translate.use('en');
  });

  afterEach(() => {
    fixture?.destroy();
    document.body.replaceChildren();
  });

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null => root().querySelector<T>(selector);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const button = (testId: string) => find<HTMLButtonElement>(`[data-testid="${testId}"] button`)!;
  const type = (field: HTMLInputElement, value: string): void => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
  };

  async function mount(): Promise<void> {
    const state = TestBed.inject(DcfHarnessProvidersCliService);
    await state.load();
    state.select('claude');
    fixture = TestBed.createComponent(DcfHarnessProvidersQuotaComponent);
    document.body.appendChild(fixture.nativeElement);
    await until(() => expect(find('[data-testid="cli-profile-row"]')).not.toBeNull());
  }

  it('[C52] names each window', async () => {
    cli['usage'].mockResolvedValue({
      status: 'ok',
      stale: false,
      windows: [
        { kind: '5h', usedPercent: 30, remainingPercent: 70, resetsAt: null },
        { kind: 'week', usedPercent: 30, remainingPercent: 70, resetsAt: null },
        { kind: 'week', model: 'gpt-6', usedPercent: 30, remainingPercent: 70, resetsAt: null },
        { kind: '30d', usedPercent: 30, remainingPercent: 70, resetsAt: null },
      ],
    });
    await mount();
    await until(() => expect(root().querySelectorAll('[data-testid="cli-quota-row"]')).toHaveLength(4));
    const names = [...root().querySelectorAll('[data-testid="cli-quota-row"]')].map((row) =>
      row.querySelector('[data-testid="settings-item-label"]')!.textContent!.trim()
    );
    expect(names).toEqual(['5 hours', 'Week', 'Week, gpt-6', '30d']);
  });

  it('C69 creates a profile', async () => {
    await mount();
    const name = find<HTMLInputElement>('input[name="cli-new-profile"]')!;
    type(name, '   ');
    expect(button('cli-profile-create').disabled).toBe(true);
    type(name, '  work  ');
    await until(() => expect(button('cli-profile-create').disabled).toBe(false));
    button('cli-profile-create').click();
    await until(() => expect(name.value).toBe(''));
    expect(cli['createProfile']).toHaveBeenCalledExactlyOnceWith('claude', 'work');
  });

  it('C70 saves a token without showing it', async () => {
    profiles = [terminal, work];
    await mount();
    const field = find<HTMLInputElement>('input[name="cli-token-p1"]')!;
    type(field, 'secret-token');
    await until(() => expect(button('cli-token-save').disabled).toBe(false));
    button('cli-token-save').click();
    await until(() => expect(root().textContent).toContain(text.tokenSaved));
    await until(() => expect(find<HTMLInputElement>('input[name="cli-token-p1"]')!.value).toBe(''));
    expect(cli['updateProfile']).toHaveBeenCalledExactlyOnceWith('claude', 'p1', { token: 'secret-token' });
    expect(root().innerHTML).not.toContain('secret-token');
    for (const input of root().querySelectorAll('input')) expect(input.value).not.toContain('secret-token');
  });

  it('C71 tells its states apart', async () => {
    profiles = [terminal, work, { id: 'p2', name: 'Main', signedIn: true, isDefault: true }];
    await mount();
    const status = () => find('[data-testid="cli-quota-status"]')!.textContent!.trim();
    const rowOf = (id: string) => find(`[data-testid="cli-profile-row"][data-profile="${id}"]`)!;
    expect(rowOf('p1').textContent).toContain(text.signedOut);
    expect(rowOf('p2').textContent).not.toContain(text.signedOut);
    expect([...root().querySelectorAll<HTMLElement>('[data-testid="cli-profile-row"]')]
      .filter((item) => item.querySelector('[data-testid="cli-profile-remove"]'))
      .map((item) => item.dataset['profile'])).toEqual(['p1']);

    const answers = [
      [{ status: 'unsupported' }, text.quotaUnsupported],
      [{ status: 'unauthorized' }, text.quotaUnauthorized],
      [{ status: 'unavailable' }, text.quotaUnavailable],
      [{ status: 'ok', stale: true, windows: [{ kind: '5h', usedPercent: 40 }] }, text.quotaStale],
    ] as const;
    expect(new Set(answers.map(([, message]) => message)).size).toBe(4);
    for (const [answer, message] of answers) {
      cli['usage'].mockResolvedValueOnce({ stale: false, windows: [], ...answer });
      await until(() => expect(button('cli-quota-refresh').disabled).toBe(false));
      button('cli-quota-refresh').click();
      await until(() => expect(status()).toBe(message));
      expect(cli['usage']).toHaveBeenLastCalledWith('claude', true);
    }
    // A stale answer keeps its windows under the note.
    expect(root().querySelectorAll('[data-testid="cli-quota-row"]')).toHaveLength(1);

    cli['get'].mockResolvedValue({ ...view, signedIn: false });
    await TestBed.inject(DcfHarnessProvidersCliService).load();
    await until(() => expect(status()).toBe(text.quotaSignIn));
    expect(find('[data-testid="cli-quota-row"]')).toBeNull();
  });
});
