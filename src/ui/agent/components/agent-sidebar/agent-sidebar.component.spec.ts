import { Component, ElementRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { DcfAgentSidebarComponent, AgentSidebarPluginStatus } from './agent-sidebar.component';
import { agentSidebarTheme } from './theme';

const TRANSLATIONS: Record<string, string> = {
  'agent.sidebar.title': 'Acme Harness',
  'agent.sidebar.sessions': 'Sessões',
  'agent.sidebar.plugins': 'Estado dos plugins',
  'agent.sidebar.collapse': 'Recolher barra lateral',
  'agent.sidebar.expand': 'Expandir barra lateral',
  'agent.sidebar.newSession': 'Nova sessão',
  'agent.sidebar.plugin.active': 'Ativo',
  'agent.sidebar.plugin.inactive': 'Inativo',
  'agent.sidebar.plugin.error': 'Erro',
};

@Component({
  standalone: true,
  imports: [DcfAgentSidebarComponent],
  template: `
    <ngx-decaf-agent-sidebar>
      <span agentSidebarBrand>Brand slot</span>
      <span agentSidebarSessions>Session slot</span>
      <span agentSidebarFooter>Footer slot</span>
    </ngx-decaf-agent-sidebar>
  `,
})
class SidebarProjectionHostComponent {}

const MEDIA_SERVICE_PROVIDER = {
  provide: NgxMediaService,
  useValue: {
    isDarkModeSignal: signal(false),
    toggleClass: (element: ElementRef<HTMLElement>, className: string, enabled: boolean) =>
      element.nativeElement.classList.toggle(className, enabled),
  },
};

function setupTranslations(translations: Record<string, string> = TRANSLATIONS): TranslateService {
  const translate = TestBed.inject(TranslateService);
  translate.setDefaultLang('en');
  translate.use('en');
  translate.setTranslation('en', translations, true);
  return translate;
}

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfAgentSidebarComponent> {
  const fixture = TestBed.createComponent(DcfAgentSidebarComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfAgentSidebarComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function query<T extends HTMLElement>(fixture: ComponentFixture<DcfAgentSidebarComponent>, selector: string): T | null {
  return element(fixture).querySelector(selector) as T | null;
}

function expectTokens(target: HTMLElement | null, classes: string): void {
  expect(target).not.toBeNull();
  for (const token of classes.split(/\s+/).filter(Boolean)) {
    expect(target?.classList.contains(token)).toBe(true);
  }
}

const PLUGINS: AgentSidebarPluginStatus[] = [
  { id: 'graph', label: 'Graph', state: 'active' },
  { id: 'files', label: 'Files', state: 'inactive', detail: 'Indexing' },
  { id: 'search', label: 'Search', state: 'error' },
];

describe('DcfAgentSidebarComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfAgentSidebarComponent, SidebarProjectionHostComponent],
      providers: [provideTranslateService(), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the default title fallback when no key or title is supplied', () => {
    const fixture = mount();

    expect(normalize(query(fixture, '[data-slot="brand-name"]')?.textContent)).toBe('Harness');
  });

  it('resolves the title key through the real TranslateService', () => {
    const fixture = mount({
      titleKey: 'agent.sidebar.title',
      titleFallback: 'Fallback harness',
    });

    expect(normalize(query(fixture, '[data-slot="brand-name"]')?.textContent)).toBe('Acme Harness');
  });

  it('falls back when the title key is missing', () => {
    const fixture = mount({
      titleKey: 'agent.sidebar.unknown',
      titleFallback: 'Fallback harness',
    });

    expect(normalize(query(fixture, '[data-slot="brand-name"]')?.textContent)).toBe('Fallback harness');
  });

  it('prefers the title input over the fallback when the key is missing', () => {
    const fixture = mount({
      titleKey: 'agent.sidebar.unknown',
      title: 'Explicit title',
      titleFallback: 'Fallback harness',
    });

    expect(normalize(query(fixture, '[data-slot="brand-name"]')?.textContent)).toBe('Explicit title');
  });

  it('reflects the collapsed state through aria-expanded, aria-controls and the hidden region', () => {
    const fixture = mount({ collapsed: true });
    const root = query(fixture, '[data-slot="root"]');
    const toggle = query<HTMLButtonElement>(fixture, 'button[data-slot="toggle"]');
    const region = query<HTMLElement>(fixture, '[data-slot="region"]');
    const brandName = query(fixture, '[data-slot="brand-name"]');

    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(region).not.toBeNull();
    expect(toggle?.getAttribute('aria-controls')).toBe(region?.id);
    expect(region?.id).toBe(fixture.componentInstance.sessionsId());
    expect(root?.getAttribute('data-collapsed')).toBe('true');
    expectTokens(root, agentSidebarTheme.variant.collapsed);
    expect(region?.classList.contains('hidden')).toBe(true);
    expect(region?.classList.contains('flex')).toBe(false);
    expect(brandName?.classList.contains('hidden')).toBe(true);

    fixture.componentRef.setInput('collapsed', false);
    fixture.detectChanges();
    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(root?.getAttribute('data-collapsed')).toBeNull();
    expectTokens(root, agentSidebarTheme.variant.expanded);
    expectTokens(region, agentSidebarTheme.region);
    expect(brandName?.classList.contains('hidden')).toBe(false);
  });

  it('emits the inverted collapse value when the toggle is clicked', () => {
    const fixture = mount({ collapsed: false });
    const emitted: boolean[] = [];
    fixture.componentInstance.collapseChange.subscribe((value) => emitted.push(value));

    query<HTMLButtonElement>(fixture, 'button[data-slot="toggle"]')?.click();

    expect(emitted).toEqual([true]);
  });

  it('emits false when expanding an already collapsed sidebar', () => {
    const fixture = mount({ collapsed: true });
    const emitted: boolean[] = [];
    fixture.componentInstance.collapseChange.subscribe((value) => emitted.push(value));

    query<HTMLButtonElement>(fixture, 'button[data-slot="toggle"]')?.click();

    expect(emitted).toEqual([false]);
  });

  it('hides the collapse toggle when collapsible is false', () => {
    const fixture = mount({ collapsible: false });

    expect(query(fixture, '[data-slot="toggle"]')).toBeNull();
  });

  it('emits newSession and does not emit when disabled', () => {
    const enabled = mount({ newSessionDisabled: false });
    const enabledEmits: void[] = [];
    enabled.componentInstance.newSession.subscribe((value) => enabledEmits.push(value));
    query<HTMLButtonElement>(enabled, 'button[data-slot="new-session"]')?.click();
    expect(enabledEmits).toHaveLength(1);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfAgentSidebarComponent, SidebarProjectionHostComponent],
      providers: [provideTranslateService(), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();

    const disabled = mount({ newSessionDisabled: true });
    const disabledEmits: void[] = [];
    disabled.componentInstance.newSession.subscribe((value) => disabledEmits.push(value));
    const button = query<HTMLButtonElement>(disabled, 'button[data-slot="new-session"]');
    expect(button?.disabled).toBe(true);
    expectTokens(button, agentSidebarTheme.newSession);
    button?.click();
    expect(disabledEmits).toHaveLength(0);
  });

  it('renders one row per plugin with translated state text and dot classes', () => {
    const fixture = mount({ plugins: PLUGINS });
    const rows = Array.from(element(fixture).querySelectorAll('[data-slot="plugin"]'));

    expect(rows).toHaveLength(PLUGINS.length);
    expect(
      Array.from(element(fixture).querySelectorAll('[data-slot="plugin-label"]')).map((row) =>
        normalize(row.textContent)
      )
    ).toEqual(['Graph', 'Files', 'Search']);
    expect(
      Array.from(element(fixture).querySelectorAll('[data-slot="plugin-state"]')).map((row) =>
        normalize(row.textContent)
      )
    ).toEqual(['Ativo', 'Inativo', 'Erro']);

    const dots = Array.from(element(fixture).querySelectorAll('[data-slot="plugin-dot"]'));
    expect(dots.map((dot) => dot.getAttribute('data-state'))).toEqual(['active', 'inactive', 'error']);
    dots.forEach((dot, index) => expectTokens(dot as HTMLElement, agentSidebarTheme.pluginDotState[PLUGINS[index].state]));

    const buttons = Array.from(element(fixture).querySelectorAll('button[data-slot="plugin-button"]'));
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Graph: Ativo',
      'Files: Inativo',
      'Search: Erro',
    ]);
    expect(buttons.map((button) => button.getAttribute('title'))).toEqual(['Graph', 'Indexing', 'Search']);
  });

  it('emits the clicked plugin through pluginOpen', () => {
    const fixture = mount({ plugins: PLUGINS });
    const emitted: AgentSidebarPluginStatus[] = [];
    fixture.componentInstance.pluginOpen.subscribe((plugin) => emitted.push(plugin));

    const buttons = element(fixture).querySelectorAll('button[data-slot="plugin-button"]');
    (buttons[1] as HTMLButtonElement).click();

    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toEqual(PLUGINS[1]);
  });

  it('hides the plugin status list when showPluginStatus is false', () => {
    const fixture = mount({ plugins: PLUGINS, showPluginStatus: false });

    expect(query(fixture, '[data-slot="plugins"]')).toBeNull();
  });

  it('renders all three projection slots in their own regions', () => {
    const fixture = TestBed.createComponent(SidebarProjectionHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(normalize(host.querySelector('[data-slot="brand-slot"]')?.textContent)).toContain('Brand slot');
    expect(normalize(host.querySelector('[data-slot="region"]')?.textContent)).toContain('Session slot');
    expect(normalize(host.querySelector('[data-slot="footer"]')?.textContent)).toContain('Footer slot');
  });

  it('exposes accessible names for the nav, sessions region, and plugin list', () => {
    const fixture = mount({ plugins: PLUGINS });

    expect(query(fixture, 'nav')?.getAttribute('aria-label')).toBe('Sidebar');
    expect(query(fixture, '[data-slot="region"]')?.getAttribute('aria-label')).toBe('Sessões');
    expect(query(fixture, '[data-slot="plugins"]')?.getAttribute('aria-label')).toBe('Estado dos plugins');
    expect(query(fixture, 'button[data-slot="toggle"]')?.getAttribute('aria-label')).toBe(
      'Recolher barra lateral'
    );
  });

  it('proves the theme root slot, the elementClass join and the dark palette toggle', async () => {
    const fixture = mount({ className: 'caller-class' });
    const root = query(fixture, `[data-slot="root"].${agentSidebarTheme.root.split(' ')[0]}`);

    expect(root).not.toBeNull();
    expect(root?.classList.contains('caller-class')).toBe(true);
    expectTokens(root, agentSidebarTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain(agentSidebarTheme.root);

    const media = TestBed.inject(NgxMediaService) as unknown as {
      isDarkModeSignal: { set(value: boolean): void };
    };
    media.isDarkModeSignal.set(true);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(element(fixture).classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });
});
