import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { model, Model, type ModelArg, required } from '@decaf-ts/decorator-validation';
import { AngularEngineKeys, DcfRendererComponent, NgxMediaService } from '@decaf-ts/for-angular';
import { uielement, uimodel } from '@decaf-ts/ui-decorators';
import { NavController } from '@ionic/angular';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { vi } from 'vitest';

import { DcfAgentSettingsDrawerComponent, AgentSettingsModel } from './agent-settings-drawer.component';
import { agentSettingsDrawerTheme } from './theme';

@uimodel('ngx-decaf-crud-form')
@model()
class DrawerSettingsModel extends Model {
  @required()
  @uielement('ngx-decaf-crud-field', {
    label: 'settings.host.label',
    type: 'text',
  })
  host!: string;

  constructor(arg: ModelArg<DrawerSettingsModel> = {}) {
    super(arg);
  }
}

const TRANSLATIONS: Record<string, string> = {
  'agent.settings.title': 'Configurações',
  'agent.settings.empty': 'Sem configurações',
  'agent.settings.close': 'Fechar configurações',
};

const navControllerMock = {
  navigateRoot: vi.fn(),
  navigateForward: vi.fn(),
  navigateBack: vi.fn(),
};

const RENDERER_PROVIDERS = [
  provideTranslateService(),
  provideRouter([]),
  provideHttpClientTesting(),
  { provide: NavController, useValue: navControllerMock },
  {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: signal(false),
      toggleClass: (
        target: ElementRef<HTMLElement> | HTMLElement | unknown[],
        className: string,
        enabled: boolean
      ): void => {
        const elements = Array.isArray(target) ? target : [target];
        for (const element of elements) {
          const candidate = (element as ElementRef<HTMLElement>)?.nativeElement ?? element;
          if (candidate instanceof HTMLElement) candidate.classList.toggle(className, enabled);
        }
      },
    },
  },
];

function setupTranslations(translations: Record<string, string> = TRANSLATIONS): TranslateService {
  const translate = TestBed.inject(TranslateService);
  translate.setDefaultLang('en');
  translate.use('en');
  translate.setTranslation('en', translations, true);
  return translate;
}

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfAgentSettingsDrawerComponent> {
  const fixture = TestBed.createComponent(DcfAgentSettingsDrawerComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfAgentSettingsDrawerComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function query<T extends HTMLElement>(
  fixture: ComponentFixture<DcfAgentSettingsDrawerComponent>,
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

function rendererModels(fixture: ComponentFixture<DcfAgentSettingsDrawerComponent>): (string | Model)[] {
  // Only the renderers the drawer itself places in its cards: a rendered model may create nested
  // renderers of its own once its async rendering settles, and those are not drawer models.
  return fixture.debugElement
    .queryAll(By.directive(DcfRendererComponent))
    .filter((debugElement) => debugElement.nativeElement.parentElement?.getAttribute('data-slot') === 'card')
    .map((debugElement) => debugElement.componentInstance.model() as string | Model);
}

describe('DcfAgentSettingsDrawerComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfAgentSettingsDrawerComponent],
      providers: RENDERER_PROVIDERS,
    });
    setupTranslations();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders nothing while open is false', () => {
    const fixture = mount({ open: false, models: [new DrawerSettingsModel({})] });

    expect(query(fixture, '[data-slot="root"]')).toBeNull();
    expect(query(fixture, '[data-slot="scrim"]')).toBeNull();
  });

  it('renders a modal dialog with the translated title when opened', () => {
    const fixture = mount({ open: true });
    const dialog = query(fixture, '[data-slot="root"]');

    expect(dialog).not.toBeNull();
    expect(dialog?.getAttribute('role')).toBe('dialog');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect(dialog?.getAttribute('aria-label')).toBe('Configurações');
    expect(dialog?.getAttribute('data-variant')).toBe('drawer');
    expectTokens(dialog, agentSettingsDrawerTheme.variant.drawer);
    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Configurações');
  });

  it('falls back to the title fallback when the key is missing', () => {
    const fixture = mount({
      open: true,
      titleKey: 'agent.settings.unknown',
      titleFallback: 'Preferences',
    });

    expect(normalize(query(fixture, '[data-slot="title"]')?.textContent)).toBe('Preferences');
  });

  it('renders one model renderer per supplied model and forwards each model', () => {
    const instance = new DrawerSettingsModel({ host: 'localhost' });
    // The renderer resolves a string through the model registry under the constructor's runtime
    // name, which the test build may suffix; pass that name, not a hardcoded literal.
    const registeredName = DrawerSettingsModel.name;
    const models: AgentSettingsModel[] = [instance, DrawerSettingsModel, registeredName];
    const fixture = mount({ open: true, models });
    const forwarded = rendererModels(fixture);

    expect(forwarded).toHaveLength(3);
    expect(forwarded[0]).toBe(instance);
    expect(forwarded[1]).toBeInstanceOf(DrawerSettingsModel);
    expect(forwarded[2]).toBe(registeredName);
    expectTokens(query(fixture, '[data-slot="card"]'), agentSettingsDrawerTheme.card);
  });

  it('renders the empty state when no models are supplied', () => {
    const fixture = mount({ open: true, models: [] });
    const empty = query(fixture, '[data-slot="empty"]');

    expect(empty).not.toBeNull();
    expect(empty?.getAttribute('role')).toBe('status');
    expect(empty?.getAttribute('aria-live')).toBe('polite');
    expect(normalize(empty?.textContent)).toBe('Sem configurações');
    expectTokens(empty, agentSettingsDrawerTheme.empty);
  });

  it('emits openChange(false) and dismiss when the close button is clicked', () => {
    const fixture = mount({ open: true });
    const openChanges: boolean[] = [];
    const dismissals: void[] = [];
    fixture.componentInstance.openChange.subscribe((value) => openChanges.push(value));
    fixture.componentInstance.dismiss.subscribe((value) => dismissals.push(value));

    const close = query<HTMLButtonElement>(fixture, 'button[data-slot="close"]');
    expect(close).not.toBeNull();
    expect(close?.getAttribute('aria-label')).toBe('Fechar configurações');
    expectTokens(close, agentSettingsDrawerTheme.close);
    close?.click();

    expect(openChanges).toEqual([false]);
    expect(dismissals).toHaveLength(1);
  });

  it('emits openChange(false) and dismiss when Escape is pressed', () => {
    const fixture = mount({ open: true });
    const openChanges: boolean[] = [];
    const dismissals: void[] = [];
    fixture.componentInstance.openChange.subscribe((value) => openChanges.push(value));
    fixture.componentInstance.dismiss.subscribe((value) => dismissals.push(value));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();

    expect(openChanges).toEqual([false]);
    expect(dismissals).toHaveLength(1);
  });

  it('moves focus to the inner close button when opened', () => {
    const fixture = mount({ open: true });
    fixture.detectChanges();

    expect(document.activeElement).toBe(query<HTMLButtonElement>(fixture, 'button[data-slot="close"]'));
  });

  it('renders the scrim for the drawer variant and omits it for the panel variant', () => {
    const drawer = mount({ open: true, variant: 'drawer' });
    expect(query(drawer, '[data-slot="scrim"]')).not.toBeNull();

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [DcfAgentSettingsDrawerComponent],
      providers: RENDERER_PROVIDERS,
    });
    setupTranslations();

    const panel = mount({ open: true, variant: 'panel' });
    expect(query(panel, '[data-slot="scrim"]')).toBeNull();
    const dialog = query(panel, '[data-slot="root"]');
    expect(dialog?.getAttribute('data-variant')).toBe('panel');
    expectTokens(dialog, agentSettingsDrawerTheme.variant.panel);
  });

  it('proves the theme root slot, the elementClass join, the panel variant and the dark palette toggle', async () => {
    const fixture = mount({ open: true, className: 'caller-class' });
    const dialog = query(fixture, `[data-slot="root"].${agentSettingsDrawerTheme.root.split(' ')[0]}`);

    expect(dialog).not.toBeNull();
    expect(dialog?.classList.contains('caller-class')).toBe(true);
    expectTokens(dialog, agentSettingsDrawerTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain(agentSettingsDrawerTheme.root);

    fixture.componentRef.setInput('variant', 'panel');
    fixture.detectChanges();
    expect(dialog?.getAttribute('data-variant')).toBe('panel');
    expectTokens(dialog, agentSettingsDrawerTheme.variant.panel);
    expect(dialog?.className).not.toContain('animate-[agent-settings-drawer-in');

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
