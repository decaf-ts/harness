import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NgxMediaService, NgxRenderingEngine } from '@decaf-ts/for-angular';
import { TranslateModule } from '@ngx-translate/core';
import { GenuiPanelService } from '../../services/genui-panel.service';
import { provideGenui } from '../../helpers/genui.config';
import { type GenuiRenderContext } from '../../helpers/render-context';
import { DcfHarnessGenUiFenceComponent } from './fence.component';
import { genuiFenceTheme } from './theme';

const CONTEXT: GenuiRenderContext = {
  sessionId: 'session-1',
  blockId: 'block-1',
  specId: 'spec-1',
};

function mount(value: string, context: GenuiRenderContext = CONTEXT): ComponentFixture<DcfHarnessGenUiFenceComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiFenceComponent);
  fixture.componentRef.setInput('text', value);
  fixture.componentRef.setInput('context', context);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function el(fixture: ComponentFixture<DcfHarnessGenUiFenceComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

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

describe('DcfHarnessGenUiFenceComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessGenUiFenceComponent, TranslateModule.forRoot()],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideGenui({ autoRelay: false }),
        mediaProvider(),
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders plain text without a block', () => {
    const fixture = mount('just some text');

    expect(el(fixture).querySelector('[data-slot="text"]')?.textContent?.trim()).toBe('just some text');
    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
  });

  it('renders a GenUI spec found inside a decaf-ui fence', () => {
    const fixture = mount(
      ['Before', '```decaf-ui', '{"items":[{"type":"callout","content":"from the fence"}]}', '```'].join('\n')
    );

    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
    expect(el(fixture).querySelector('ngx-decaf-alert')?.textContent).toContain('from the fence');
  });

  it('renders a GenUI spec found inside a legacy dsh-ui fence', () => {
    const fixture = mount(
      ['Before', '```dsh-ui', '{"items":[{"type":"callout","content":"from the legacy fence"}]}', '```'].join('\n')
    );

    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
    expect(el(fixture).querySelector('ngx-decaf-alert')?.textContent).toContain('from the legacy fence');
  });

  it('renders a non-genui fence as text', () => {
    const value = '```json\n{"a":1}\n```';
    const fixture = mount(value);

    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
    expect(el(fixture).querySelector('[data-slot="text"]')?.textContent).toContain('```json');
  });

  it('falls back to a visible <pre> for an unresolved genui spec instead of crashing', () => {
    const fixture = mount(['```decaf-ui', 'definitely not json', '```'].join('\n'));

    const fallback = el(fixture).querySelector('[data-slot="fallback"]');
    expect(fallback).not.toBeNull();
    expect(fallback?.tagName.toLowerCase()).toBe('pre');
    expect(fallback?.textContent).toContain('definitely not json');
    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
  });

  it('GU42: draws the fence without reading whether the plugin is on, so a disabled plugin changes nothing here', () => {
    const fixture = mount(['```decaf-ui', '{"items":[{"type":"callout","content":"still drawn"}]}', '```'].join('\n'));

    expect(el(fixture).querySelector('ngx-decaf-alert')?.textContent).toContain('still drawn');
    TestBed.inject(HttpTestingController).verify();
  });

  it('GU15: shows the raw text while an invalid spec streams and the unresolved state after it ends', () => {
    const streaming = mount('```decaf-ui\ndefinitely not json');
    expect(el(streaming).querySelector('[data-slot="root"]')?.textContent).toContain('definitely not json');
    expect(el(streaming).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();

    const ended = mount('```decaf-ui\ndefinitely not json\n```');
    expect(el(ended).querySelector('[data-slot="fallback"]')?.textContent).toContain('definitely not json');
    expect(el(ended).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
  });

  it('publishes a panel spec to the session panel and shows the panel hint', () => {
    const panels = TestBed.inject(GenuiPanelService);
    const fixture = mount(
      [
        '```decaf-ui',
        '{"panel":true,"title":"Session panel","items":[{"type":"text","content":"panel body"}]}',
        '```',
      ].join('\n')
    );

    expect(el(fixture).querySelector('[data-slot="panel"]')).not.toBeNull();
    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).toBeNull();
    expect(panels.forSession(CONTEXT.sessionId)).toMatchObject({
      title: 'Session panel',
      items: [{ type: 'text', content: 'panel body' }],
    });
  });

  it('forwards block actions through the fence action output', () => {
    const fixture = mount(['```decaf-ui', '{"items":[{"type":"button","label":"Go","action":"go"}]}', '```'].join('\n'));
    const emitted: string[] = [];
    fixture.componentInstance.action.subscribe((event) => emitted.push(event.name));

    (el(fixture).querySelector('[data-testid="genui-button"] button') as HTMLButtonElement).click();

    expect(emitted).toEqual(['go']);
  });

  it('renders multiple segments in document order', () => {
    const fixture = mount(
      ['lead-in', '```decaf-ui', '{"items":[{"type":"text","content":"segment"}]}', '```', 'tail'].join('\n')
    );

    const textSegments = Array.from(el(fixture).querySelectorAll('[data-slot="text"]')).map((node) =>
      node.textContent?.trim()
    );
    expect(textSegments).toEqual(['lead-in', 'tail']);
    expect(el(fixture).querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
  });

  describe('component contract', () => {
    it('renders the root slot on the wrapper with every root utility token', () => {
      const fixture = mount('just some text');

      const root = el(fixture).querySelector(`[data-slot="root"]`);
      expect(root).not.toBeNull();
      expect(root?.tagName.toLowerCase()).toBe('div');
      for (const token of genuiFenceTheme.root.split(' ').filter(Boolean)) {
        expect(root?.classList.contains(token), `root: ${token}`).toBe(true);
      }
    });

    it('renders the text segment at its data-slot hook', () => {
      const fixture = mount('just some text');

      expect(el(fixture).querySelector(`[data-slot="text"]`)?.textContent?.trim()).toBe('just some text');
    });

    it('renders the panel slot with every panel utility token', () => {
      const fixture = mount(
        ['```decaf-ui', '{"panel":true,"items":[{"type":"text","content":"panel body"}]}', '```'].join('\n')
      );

      const panel = el(fixture).querySelector(`[data-slot="panel"]`);
      expect(panel).not.toBeNull();
      for (const token of genuiFenceTheme.panel.split(' ').filter(Boolean)) {
        expect(panel?.classList.contains(token), `panel: ${token}`).toBe(true);
      }
    });

    it('renders the fallback slot with every fallback utility token', () => {
      const fixture = mount(['```decaf-ui', 'definitely not json', '```'].join('\n'));

      const fallback = el(fixture).querySelector(`[data-slot="fallback"]`);
      expect(fallback?.tagName.toLowerCase()).toBe('pre');
      for (const token of genuiFenceTheme.fallback.split(' ').filter(Boolean)) {
        expect(fallback?.classList.contains(token), `fallback: ${token}`).toBe(true);
      }
    });

    it('exposes the IDecafComponent surface, a generated uid and the caller class merge', () => {
      const fixture = mount('just some text');
      const component = fixture.componentInstance;

      for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
        expect(isSignal(component[name]), name).toBe(true);
      }
      expect(isSignal(component.elementClass)).toBe(true);
      expect(component.uid()).toMatch(/^dcf-genui-fence-/);
      expect(component.elementClass()).toContain(genuiFenceTheme.root);

      fixture.componentRef.setInput('className', 'caller-class');
      fixture.detectChanges();
      const root = el(fixture).querySelector(`[data-slot="root"]`)!;
      expect(root.classList.contains('caller-class')).toBe(true);
      expect(root.classList.contains('dcf-genui-fence')).toBe(true);
    });

    it('toggles the dark palette class from the media signal', () => {
      const fixture = mount('just some text');
      const host = el(fixture);

      expect(host.classList.contains('dcf-palette-dark')).toBe(false);
      mediaDark.set(true);
      fixture.detectChanges();
      expect(host.classList.contains('dcf-palette-dark')).toBe(true);
      fixture.componentRef.setInput('enableDarkMode', false);
      fixture.detectChanges();
      expect(host.classList.contains('dcf-palette-dark')).toBe(false);
    });

    it('registers with the rendering engine under its tag', () => {
      expect(NgxRenderingEngine.components('ngx-decaf-harness-gen-ui-fence').constructor).toBe(DcfHarnessGenUiFenceComponent);
    });
  });
});
