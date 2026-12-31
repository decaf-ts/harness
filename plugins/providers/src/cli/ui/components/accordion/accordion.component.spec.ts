/**
 * @module harness-providers/cli/ui/components/accordion/accordion.component.spec
 * @summary The collapsible rows of the CLIs alone, over the real service: one open row, its states and what it saves on the way out.
 */
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { TranslateParser, TranslateService, provideTranslateService } from '@ngx-translate/core';
import { I18nParser } from '@decaf-ts/for-angular';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { en as appEn } from '@harness/testing/catalogs';
import pluginEn from '../../../../ui/i18n/en.json';
import { PROVIDERS_STATE } from '../../../../ui/services/state';
import { PROVIDERS_TRANSPORT } from '../../../../ui/transport/providers.transport';
import { DcfHarnessProvidersCliService } from '../../services/cli.service';
import { CLI_TRANSPORT } from '../../transport/cli.transport';
import { DcfHarnessProvidersAccordionComponent } from './accordion.component';

const app = appEn as any;
const en = {
  ...app,
  harness: {
    ...app.harness,
    ai: { ...app.harness.ai, cli: pluginEn.harness.ai.cli, providers: { ...pluginEn.harness.ai.providers, ...app.harness.ai.providers } },
  },
};

const view = (id: string, label: string) => ({
  id, label, installed: true, signedIn: true, on: true, command: '', way: 'auto', isolated: true, timeLimit: 30,
  profile: 'terminal', mcpServers: [], environment: [], models: [{ id: 'large', name: 'Large' }],
});
const views = [view('claude', 'Claude Code'), view('other', 'Other CLI')];

describe('DcfHarnessProvidersAccordionComponent', () => {
  let fixture: ComponentFixture<DcfHarnessProvidersAccordionComponent>;
  let cli: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    cli = {
      list: vi.fn(async () => views),
      get: vi.fn(async (id: string) => views.find((item) => item.id === id)),
      update: vi.fn(async (id: string, body: object) => ({ ...views.find((item) => item.id === id)!, ...body })),
      usage: vi.fn(async () => ({ status: 'ok', stale: false, windows: [] })),
      profiles: vi.fn(async () => []),
    };
    TestBed.configureTestingModule({
      providers: [
        provideTranslateService({ parser: { provide: TranslateParser, useClass: I18nParser } }),
        { provide: PROVIDERS_TRANSPORT, useValue: {} },
        { provide: CLI_TRANSPORT, useValue: cli },
        // What the directive of the tab provides.
        { provide: PROVIDERS_STATE, useExisting: DcfHarnessProvidersCliService },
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

  const find = <T extends HTMLElement = HTMLElement>(selector: string): T | null =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector);
  const until = (check: () => void): Promise<void> =>
    vi.waitFor(() => {
      fixture.detectChanges();
      check();
    }, 4000);
  const row = (id: string) => find<HTMLButtonElement>(`[data-testid="cli-row-${id}"] button`)!;
  function mount(): void {
    fixture = TestBed.createComponent(DcfHarnessProvidersAccordionComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  }

  it('C67 opens one row at a time', async () => {
    mount();
    await until(() => expect(row('other')).not.toBeNull());
    const open = async (press: string, opened: string | null): Promise<void> => {
      row(press).click();
      await until(() => {
        for (const id of ['claude', 'other']) expect(row(id).getAttribute('aria-expanded')).toBe(String(id === opened));
        expect((fixture.nativeElement as HTMLElement).querySelectorAll('[data-testid="cli-panel"]')).toHaveLength(opened ? 1 : 0);
      });
    };
    await open('claude', 'claude');
    const region = find(`[id="${row('claude').getAttribute('aria-controls')}"]`)!;
    expect(region.getAttribute('role')).toBe('region');
    expect(region.getAttribute('aria-label')).toBe('Claude Code');
    expect(region.querySelector('[data-testid="cli-panel"]')).not.toBeNull();
    await open('other', 'other');
    await open('other', null);
  });

  it('C69 puts the status badge and the chevron after the name', async () => {
    mount();
    await until(() => expect(row('claude')).not.toBeNull());
    const button = row('claude');
    const name = button.querySelector('[data-name]')!;
    const status = button.querySelector('ngx-decaf-badge')!;
    const icon = button.querySelector('ngx-decaf-icon')!;
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(name.textContent!.trim()).toBe('Claude Code');
    expect(status.getAttribute('data-status')).toBe('ready');
    expect(status.textContent!.trim()).toBe(en.harness.ai.providers.status.ready);
    // Left: the mark and the name; right: the status badge, then the chevron last.
    expect(button.querySelector('img')!.compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(name.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(status.compareDocumentPosition(icon) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(button.lastElementChild).toBe(icon);
    // A long name wraps instead of being cut, and the row fills the card width.
    expect(name.className).not.toContain('truncate');
    expect(name.className).toContain('break-words');
    expect(button.className).toContain('w-full');
    expect(button.closest('ngx-decaf-button')!.className).toContain('w-full');
  });

  it('C68 tells its states apart and saves on the way out', async () => {
    let answer!: (list: unknown[]) => void;
    cli['list'].mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)));
    mount();
    expect(find('[data-testid="provider-loading"]')).not.toBeNull();
    expect(find('[data-testid="provider-empty"]')).toBeNull();
    answer([]);
    await until(() => expect(find('[data-testid="provider-empty"]')).not.toBeNull());
    expect(find('[data-testid="provider-loading"]')).toBeNull();
    expect(find('[data-testid="provider-load-error"]')).toBeNull();
    fixture.destroy();
    document.body.replaceChildren();

    cli['list'].mockRejectedValueOnce(new Error('offline'));
    mount();
    await until(() => expect(find('[data-testid="provider-load-error"]')!.textContent).toContain('offline'));
    expect(find('[data-testid="provider-empty"]')).toBeNull();
    find('[data-testid="provider-retry"] button')!.click();
    await until(() => expect(row('claude')).not.toBeNull());
    expect(find('[data-testid="provider-load-error"]')).toBeNull();

    row('claude').click();
    const command = () => find<HTMLInputElement>('[data-testid="cli-panel"] form [name="command"]')!;
    // Filled: the time limit has its stored value.
    await until(() => expect(find<HTMLInputElement>('[data-testid="cli-panel"] form [name="timeLimit"]')!.value).toBe('30'));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    // Typed and not left.
    command().value = '/opt/tool';
    command().dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();
    expect(command().value).toBe('/opt/tool');
    expect(cli['update']).not.toHaveBeenCalled();
    fixture.destroy();
    await vi.waitFor(() => expect(cli['update']).toHaveBeenCalledExactlyOnceWith('claude', { command: '/opt/tool' }));
  });
});
