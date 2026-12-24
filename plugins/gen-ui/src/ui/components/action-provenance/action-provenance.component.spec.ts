import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { GenuiActionService, type GenuiActionProvenance } from '../../services/genui-action.service';
import { GenuiI18nService } from '../../services/genui-i18n';
import { DcfHarnessGenUiActionProvenanceComponent } from './action-provenance.component';
import { genuiActionProvenanceTheme } from './theme';

let mediaDark: WritableSignal<boolean>;

/** Media-service stub: records the dark signal and toggles the class on the host. */
function mediaProvider(): { provide: unknown; useValue: unknown } {
  mediaDark = signal(false);
  return {
    provide: NgxMediaService,
    useValue: {
      isDarkModeSignal: mediaDark,
      toggleClass: (host: ElementRef<HTMLElement>, name: string, enabled: boolean) =>
        host.nativeElement.classList.toggle(name, enabled),
    },
  };
}

function mount(): ComponentFixture<DcfHarnessGenUiActionProvenanceComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiActionProvenanceComponent);
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<DcfHarnessGenUiActionProvenanceComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function text(fixture: ComponentFixture<DcfHarnessGenUiActionProvenanceComponent>, selector: string): string {
  return el(fixture).querySelector(selector)?.textContent?.trim() ?? '';
}

/** Asserts that ONE rendered element carries every token of a theme slot. */
function expectSlotRendered(fixture: ComponentFixture<DcfHarnessGenUiActionProvenanceComponent>, classes: string): void {
  const tokens = classes.split(' ').filter(Boolean);
  const match = Array.from(el(fixture).querySelectorAll('*')).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(match, `no element carries "${classes}"`).toBeDefined();
}

function setRecord(patch: Partial<GenuiActionProvenance> = {}): GenuiActionProvenance {
  const record: GenuiActionProvenance = {
    name: 'approve',
    payload: { label: 'Approve' },
    blockId: 'block-1',
    specId: 'spec-1',
    status: 'sent',
    at: 1,
    ...patch,
  };
  TestBed.inject(GenuiActionService).provenance.set(record);
  return record;
}

describe('DcfHarnessGenUiActionProvenanceComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiActionProvenanceComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), mediaProvider()],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders nothing before the first relayed action', () => {
    const fixture = mount();

    expect(el(fixture).querySelector(`[data-slot="root"]`)).toBeNull();
    expect(el(fixture).textContent?.trim()).toBe('');
  });

  it.each([
    ['pending', 'Sending…'],
    ['sent', 'Sent to the model'],
    ['failed', 'Action could not be sent'],
  ] as const)('renders the %s status label and data-status', (status, label) => {
    setRecord({ status });
    const fixture = mount();

    expect(el(fixture).querySelector(`[data-slot="root"]`)?.getAttribute('data-status')).toBe(status);
    expect(text(fixture, `[data-slot="status"]`)).toBe(label);
  });

  it.each([
    ['pending', 'warning'],
    ['sent', 'success'],
    ['failed', 'error'],
  ] as const)('renders the %s status through ngx-decaf-badge in its %s color', (status, color) => {
    setRecord({ status });
    const fixture = mount();

    expect(el(fixture).querySelector('ngx-decaf-badge')).not.toBeNull();
    expect(text(fixture, `[data-slot="status"]`)).not.toBe('');
    expect(fixture.componentInstance.badgeColor()).toBe(color);
  });

  it('renders the action name, the localized label and the pretty payload details', () => {
    setRecord({ name: 'approve', payload: { label: 'Approve' } });
    const fixture = mount();

    expect(text(fixture, `[data-slot="label"]`)).toBe('Action:');
    expect(text(fixture, `[data-slot="name"]`)).toBe('approve');
    expect(text(fixture, `[data-slot="json"]`)).toBe('{\n  "label": "Approve"\n}');
  });

  it('GU13: shows the sent payload in the inner block of the terminal look', () => {
    setRecord();
    const fixture = mount();
    const payload = el(fixture).querySelector('[data-slot="json"]')!;

    for (const token of 'rounded-md border bg-gray-50 px-3 py-2 font-mono'.split(' ')) {
      expect(payload.classList.contains(token), token).toBe(true);
    }
  });

  it('truncates a long payload summary at 157 characters plus an ellipsis', () => {
    const record = setRecord({ payload: { note: 'x'.repeat(200) } });
    const fixture = mount();
    const full = JSON.stringify(record.payload);
    expect(full.length).toBeGreaterThan(160);

    const summary = el(fixture).querySelector(`[data-slot="summary"]`);
    expect(summary?.textContent).toBe(`${full.slice(0, 157)}…`);
    expect(summary?.textContent).toHaveLength(158);
    expect(summary?.textContent?.endsWith('…')).toBe(true);
    expect(summary?.getAttribute('aria-hidden')).toBe('true');
  });

  it('renders the empty-payload fallback for an unserializable payload', () => {
    const payload: Record<string, unknown> = {};
    payload['self'] = payload;
    setRecord({ payload });
    const fixture = mount();

    expect(text(fixture, `[data-slot="empty"]`)).toBe('No payload');
    expect(el(fixture).querySelector(`[data-slot="json"]`)).toBeNull();
    expect(el(fixture).querySelector(`[data-slot="summary"]`)).toBeNull();
  });

  it('localizes the labels into Portuguese', () => {
    TestBed.inject(GenuiI18nService).setLocale('pt');
    setRecord();
    const fixture = mount();

    expect(el(fixture).querySelector(`[data-slot="root"]`)?.getAttribute('aria-label')).toBe(
      'Proveniência da ação GenUI'
    );
    expect(text(fixture, `[data-slot="label"]`)).toBe('Ação:');
    expect(text(fixture, `[data-slot="status"]`)).toBe('Enviado ao modelo');
    expect(text(fixture, `details[data-slot="details"] summary`)).toBe('Conteúdo');
  });

  it('binds every theme slot through the rendered DOM', () => {
    setRecord();
    const fixture = mount();

    for (const [slot, classes] of Object.entries(genuiActionProvenanceTheme)) {
      expectSlotRendered(fixture, classes);
      expect(el(fixture).querySelector(`[data-slot="${slot}"]`)).not.toBeNull();
    }
    fixture.destroy();

    const circular: Record<string, unknown> = {};
    circular['self'] = circular;
    TestBed.inject(GenuiActionService).provenance.update((current) =>
      current === null ? current : { ...current, payload: circular, name: 'circular' }
    );
    const empty = mount();
    expect(empty.nativeElement.textContent).toContain('No payload');
  });

  it('honours the IDecafComponent surface, caller classes and the dark palette', () => {
    setRecord();
    const fixture = mount();
    const component = fixture.componentInstance;

    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(component[name]), name).toBe(true);
    }
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-genui-action-provenance-/);
    expect(component.elementClass()).toContain(genuiActionProvenanceTheme.root);

    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    expect(
      el(fixture).querySelector(`[data-slot="root"]`)?.classList.contains('caller-class')
    ).toBe(true);

    const host = el(fixture);
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(true);
    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
  });

  it('registers with the rendering engine under its selector', () => {
    expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-action-provenance').constructor).toBe(
      DcfHarnessGenUiActionProvenanceComponent
    );
  });
});
