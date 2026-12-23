import { Component, ElementRef, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { DcfHarnessChatComposerComponent } from '@decaf-ts/harness-chat/ui';
import { DcfAgentComposerShellComponent } from './agent-composer-shell.component';
import { AgentComposerSlotDirective } from './agent-composer-slot.directive';
import { agentComposerShellTheme } from './theme';

const TRANSLATIONS: Record<string, string> = {
  'agent.composer.notice': 'Aviso do harness',
  'agent.composer.permissions': 'Permissões',
};

@Component({
  standalone: true,
  imports: [DcfAgentComposerShellComponent, AgentComposerSlotDirective],
  template: `
    <ngx-decaf-agent-composer-shell>
      <span agentComposerAccessory>Accessory slot</span>
      <span agentComposerDock>Dock slot</span>
      <span agentComposerTools>Tools slot</span>
      <span agentComposerFooter>Footer slot</span>
    </ngx-decaf-agent-composer-shell>
  `,
})
class ComposerShellSlotsHostComponent {}

@Component({
  standalone: true,
  imports: [DcfAgentComposerShellComponent],
  template: `<ngx-decaf-agent-composer-shell />`,
})
class ComposerShellEmptyHostComponent {}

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

function mount(inputs: Record<string, unknown> = {}): ComponentFixture<DcfAgentComposerShellComponent> {
  const fixture = TestBed.createComponent(DcfAgentComposerShellComponent);
  for (const [key, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(key, value);
  }
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfAgentComposerShellComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function query<T extends HTMLElement>(
  fixture: ComponentFixture<DcfAgentComposerShellComponent>,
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

function composerOf(fixture: ComponentFixture<DcfAgentComposerShellComponent>): DcfHarnessChatComposerComponent {
  const debugElement = fixture.debugElement.query(By.directive(DcfHarnessChatComposerComponent));
  expect(debugElement).not.toBeNull();
  return debugElement.componentInstance as DcfHarnessChatComposerComponent;
}

describe('DcfAgentComposerShellComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        DcfAgentComposerShellComponent,
        DcfHarnessChatComposerComponent,
        ComposerShellSlotsHostComponent,
        ComposerShellEmptyHostComponent,
      ],
      providers: [provideTranslateService(), provideRouter([]), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders exactly one chat composer', () => {
    const fixture = mount();

    expect(element(fixture).querySelectorAll('ngx-decaf-harness-chat-composer')).toHaveLength(1);
    expect(fixture.debugElement.queryAll(By.directive(DcfHarnessChatComposerComponent))).toHaveLength(1);
  });

  it('forwards all six inputs to the chat composer', () => {
    const fixture = mount({
      value: 'draft prompt',
      running: true,
      disabled: true,
      placeholder: 'Ask anything',
      minRows: 2,
      maxRows: 9,
    });
    const composer = composerOf(fixture);

    expect(composer.value()).toBe('draft prompt');
    expect(composer.running()).toBe(true);
    expect(composer.disabled()).toBe(true);
    expect(composer.placeholder()).toBe('Ask anything');
    expect(composer.minRows()).toBe(2);
    expect(composer.maxRows()).toBe(9);
  });

  it('forwards send, stop, valueChange and slashQuery to the shell outputs', () => {
    const fixture = mount();
    const composer = composerOf(fixture);
    const sends: string[] = [];
    const stops: void[] = [];
    const valueChanges: string[] = [];
    const slashQueries: (string | null)[] = [];
    fixture.componentInstance.send.subscribe((value) => sends.push(value));
    fixture.componentInstance.stop.subscribe((value) => stops.push(value));
    fixture.componentInstance.valueChange.subscribe((value) => valueChanges.push(value));
    fixture.componentInstance.slashQuery.subscribe((value) => slashQueries.push(value));

    composer.send.emit('hello');
    composer.stop.emit();
    composer.valueChange.emit('next draft');
    composer.slashQuery.emit('help');

    expect(sends).toEqual(['hello']);
    expect(stops).toHaveLength(1);
    expect(valueChanges).toEqual(['next draft']);
    expect(slashQueries).toEqual(['help']);
  });

  it('reflects the running state through data-running and the card theme slot', () => {
    const idle = mount();
    expect(query(idle, '[data-slot="root"]')?.getAttribute('data-running')).toBeNull();
    expectTokens(query(idle, '[data-slot="card"]'), agentComposerShellTheme.card);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        DcfAgentComposerShellComponent,
        DcfHarnessChatComposerComponent,
        ComposerShellSlotsHostComponent,
        ComposerShellEmptyHostComponent,
      ],
      providers: [provideTranslateService(), provideRouter([]), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();

    const running = mount({ running: true });
    expect(query(running, '[data-slot="root"]')?.getAttribute('data-running')).toBe('true');
    expect(query(running, '[data-slot="editor"]')).not.toBeNull();
  });

  it('renders the notice from a translated key', () => {
    const fixture = mount({ noticeKey: 'agent.composer.notice' });
    const notice = query(fixture, '[data-slot="notice"]');

    expect(notice).not.toBeNull();
    expect(notice?.getAttribute('role')).toBe('status');
    expect(notice?.getAttribute('aria-live')).toBe('polite');
    expect(normalize(notice?.textContent)).toBe('Aviso do harness');
    expectTokens(notice, agentComposerShellTheme.notice);
  });

  it('renders a literal notice when no key is supplied', () => {
    const fixture = mount({ notice: 'Heads up' });

    expect(normalize(query(fixture, '[data-slot="notice"]')?.textContent)).toBe('Heads up');
  });

  it('omits the notice when neither key nor literal is supplied', () => {
    const fixture = mount();

    expect(query(fixture, '[data-slot="notice"]')).toBeNull();
  });

  it('renders the permissions trigger only when showPermissions is true', () => {
    const hidden = mount({ showPermissions: false });
    expect(query(hidden, '[data-slot="permissions"]')).toBeNull();
  });

  it('reflects permissionsActive through aria-pressed and emits permissionsOpen', () => {
    const inactive = mount({ showPermissions: true, permissionsActive: false });
    const inactiveButton = query<HTMLButtonElement>(inactive, 'button[data-slot="permissions"]');
    expect(inactiveButton).not.toBeNull();
    expect(inactiveButton?.getAttribute('aria-pressed')).toBe('false');
    expect(normalize(inactiveButton?.textContent)).toBe('Permissões');
    expectTokens(inactiveButton, agentComposerShellTheme.permissions);
    expect(inactiveButton?.classList.contains('border-primary-600')).toBe(false);

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [
        DcfAgentComposerShellComponent,
        DcfHarnessChatComposerComponent,
        ComposerShellSlotsHostComponent,
        ComposerShellEmptyHostComponent,
      ],
      providers: [provideTranslateService(), provideRouter([]), MEDIA_SERVICE_PROVIDER],
    });
    setupTranslations();

    const active = mount({ showPermissions: true, permissionsActive: true });
    const emitted: void[] = [];
    active.componentInstance.permissionsOpen.subscribe((value) => emitted.push(value));
    const activeButton = query<HTMLButtonElement>(active, 'button[data-slot="permissions"]');
    expect(activeButton?.getAttribute('aria-pressed')).toBe('true');
    expectTokens(activeButton, agentComposerShellTheme.permissionsActive);
    expect(activeButton?.classList.contains('border-gray-300')).toBe(false);

    activeButton?.click();
    expect(emitted).toHaveLength(1);
  });

  it('renders the tools row only when tools are projected or permissions are shown', () => {
    const empty = mount();
    expect(query(empty, '[data-slot="tools"]')).toBeNull();
  });

  it('renders projected tools in the tools row', () => {
    const fixture = TestBed.createComponent(ComposerShellSlotsHostComponent);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const tools = host.querySelector('[data-slot="tools"]');

    expect(tools).not.toBeNull();
    expect(normalize(tools?.querySelector('[data-slot="tools-slot"]')?.textContent)).toContain('Tools slot');
  });

  it('renders the accessory, dock and footer only when projected', () => {
    const empty = TestBed.createComponent(ComposerShellEmptyHostComponent);
    empty.detectChanges();
    const emptyHost = empty.nativeElement as HTMLElement;
    expect(emptyHost.querySelector('[data-slot="accessory"]')).toBeNull();
    expect(emptyHost.querySelector('[data-slot="dock"]')).toBeNull();
    expect(emptyHost.querySelector('[data-slot="footer"]')).toBeNull();

    // Real template projection: no content flag is overridden, so the slot markers must be detected.
    const slots = TestBed.createComponent(ComposerShellSlotsHostComponent);
    slots.detectChanges();
    const host = slots.nativeElement as HTMLElement;

    expect(normalize(host.querySelector('[data-slot="accessory"]')?.textContent)).toContain('Accessory slot');
    expect(normalize(host.querySelector('[data-slot="dock"]')?.textContent)).toContain('Dock slot');
    expect(normalize(host.querySelector('[data-slot="footer"]')?.textContent)).toContain('Footer slot');
  });

  it('proves the theme root slot, the elementClass join and the dark palette toggle', async () => {
    const fixture = mount({ className: 'caller-class' });
    const root = query(fixture, `[data-slot="root"].${agentComposerShellTheme.root.split(' ')[0]}`);

    expect(root).not.toBeNull();
    expect(root?.classList.contains('caller-class')).toBe(true);
    expectTokens(root, agentComposerShellTheme.root);
    expect(fixture.componentInstance.elementClass()).toContain(agentComposerShellTheme.root);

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
