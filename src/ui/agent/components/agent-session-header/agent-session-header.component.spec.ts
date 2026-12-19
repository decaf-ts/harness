import { Component, ElementRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { DcfAgentSessionHeaderComponent, AgentSessionStatus } from './agent-session-header.component';
import { agentSessionHeaderTheme } from './theme';

const TRANSLATIONS: Record<string, string> = {
  'agent.session.title': 'Sessão de análise',
  'agent.session.menu': 'Ações da sessão',
  'agent.session.status.idle': 'Ocioso',
  'agent.session.status.running': 'Em execução',
  'agent.session.status.done': 'Concluído',
  'agent.session.status.error': 'Erro',
};

@Component({
  standalone: true,
  imports: [DcfAgentSessionHeaderComponent],
  template: `
    <ngx-decaf-agent-session-header>
      <span agentSessionHeaderLeading>Leading slot</span>
      <span agentSessionHeaderActions>Actions slot</span>
    </ngx-decaf-agent-session-header>
  `,
})
class SessionHeaderProjectionHostComponent {}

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

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfAgentSessionHeaderComponent> {
  const fixture = TestBed.createComponent(DcfAgentSessionHeaderComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfAgentSessionHeaderComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function query<T extends HTMLElement>(
  fixture: ComponentFixture<DcfAgentSessionHeaderComponent>,
  selector: string
): T | null {
  return element(fixture).querySelector(selector) as T | null;
}

function expectTokens(target: HTMLElement | null, classes: string): void {
  expect(target).not.toBeNull();
  for (const token of classes.split(/\s+/).filter(Boolean)) {
    expect(target?.classList.contains(token)).toBe(true);
  }
}

describe('DcfAgentSessionHeaderComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfAgentSessionHeaderComponent, SessionHeaderProjectionHostComponent],
      providers: [provideTranslateService(), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders the default title fallback when no key or title is supplied', () => {
    const fixture = mount();

    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Session');
  });

  it('resolves the title key through the real TranslateService', () => {
    const fixture = mount({
      titleKey: 'agent.session.title',
      titleFallback: 'Fallback session',
    });

    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Sessão de análise');
  });

  it('falls back when the title key is missing', () => {
    const fixture = mount({
      titleKey: 'agent.session.unknown',
      titleFallback: 'Fallback session',
    });

    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Fallback session');
  });

  it('prefers the explicit title input over the fallback when the key is missing', () => {
    const fixture = mount({
      titleKey: 'agent.session.unknown',
      title: 'Explicit session',
      titleFallback: 'Fallback session',
    });

    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Explicit session');
  });

  it('renders the subtitle only when one is supplied', () => {
    const without = mount();
    expect(query(without, '[data-slot="subtitle"]')).toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfAgentSessionHeaderComponent, SessionHeaderProjectionHostComponent],
      providers: [provideTranslateService(), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();

    const withSubtitle = mount({ subtitle: '3 messages' });
    expect(normalize(query(withSubtitle, '[data-slot="subtitle"]')?.textContent)).toBe('3 messages');
  });

  it('renders the translated status label, data-status and per-state dot classes', () => {
    const cases: Array<[AgentSessionStatus, string]> = [
      ['idle', 'Ocioso'],
      ['running', 'Em execução'],
      ['done', 'Concluído'],
      ['error', 'Erro'],
    ];

    for (const [status, label] of cases) {
      const fixture = mount({ status });
      const chip = query(fixture, '[data-slot="status"]');
      const dot = query(fixture, '[data-slot="status-dot"]');

      expect(chip).not.toBeNull();
      expect(chip?.getAttribute('role')).toBe('status');
      expect(chip?.getAttribute('aria-live')).toBe('polite');
      expect(chip?.getAttribute('data-status')).toBe(status);
      expect(normalize(query(fixture, '[data-slot="status-label"]')?.textContent)).toBe(label);
      expectTokens(dot, agentSessionHeaderTheme.statusDot[status]);
      expectTokens(chip, agentSessionHeaderTheme.status);

      fixture.destroy();
    }
  });

  it('hides the status chip when showStatus is false', () => {
    const fixture = mount({ showStatus: false, status: 'running' });

    expect(query(fixture, '[data-slot="status"]')).toBeNull();
  });

  it('gates the menu button on showMenu and emits menu on click', () => {
    const hidden = mount({ showMenu: false });
    expect(query(hidden, '[data-slot="menu"]')).toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfAgentSessionHeaderComponent, SessionHeaderProjectionHostComponent],
      providers: [provideTranslateService(), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();

    const shown = mount({ showMenu: true });
    const emitted: void[] = [];
    shown.componentInstance.menu.subscribe((value) => emitted.push(value));
    const button = query<HTMLButtonElement>(shown, 'button[data-slot="menu"]');
    expect(button).not.toBeNull();
    expect(button?.getAttribute('aria-label')).toBe('Ações da sessão');
    expectTokens(button, agentSessionHeaderTheme.menu);

    button?.click();
    expect(emitted).toHaveLength(1);
  });

  it('renders both projection slots in their own regions', () => {
    const fixture = TestBed.createComponent(SessionHeaderProjectionHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(normalize(host.querySelector('[data-slot="leading"]')?.textContent)).toContain('Leading slot');
    expect(normalize(host.querySelector('[data-slot="actions"]')?.textContent)).toContain('Actions slot');
  });

  it('proves the theme root slot, the elementClass join and the dark palette toggle', async () => {
    const fixture = mount({ className: 'caller-class' });
    const header = query(fixture, `[data-slot="root"].${agentSessionHeaderTheme.root.split(' ')[0]}`);

    expect(header).not.toBeNull();
    expect(header?.classList.contains('caller-class')).toBe(true);
    expectTokens(header, agentSessionHeaderTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain(agentSessionHeaderTheme.root);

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
