import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TranslateModule } from '@ngx-translate/core';
import { provideGenui } from '../../helpers/genui.config';
import { GenuiPanelService } from '../../services/genui-panel.service';
import { GENUI_LIMITS } from '../../../shared/genui/runtime/limits';
import { type GenuiRenderContext } from '../../helpers/render-context';
import { type GenuiSpec } from '../../helpers/types/spec';
import { DcfHarnessGenUiBlockComponent } from '../block/block.component';
import { DcfHarnessGenUiPanelDockComponent } from '../panel-dock/panel-dock.component';

// jsdom's global `getComputedStyle` stub has no `getPropertyValue`, so the
// iframe `load` theme relay would throw during the async load event; stubbing
// it with an empty style lets every token resolve to its fallback. The theme
// helper itself is covered by `visual-document.spec.ts`; here we only prove the
// node/block/panel wiring mounts the isolated iframe.

const CONTEXT: GenuiRenderContext = {
  sessionId: 'session-visual',
  blockId: 'block-visual',
  specId: 'spec-visual',
};

function innerDocument(frame: HTMLIFrameElement): Document {
  const outer = new DOMParser().parseFromString(frame.getAttribute('srcdoc') ?? frame.srcdoc ?? '', 'text/html');
  const inner = outer.querySelector('iframe')?.getAttribute('srcdoc') ?? '';
  return new DOMParser().parseFromString(inner, 'text/html');
}

function mountBlock(spec: GenuiSpec): ComponentFixture<DcfHarnessGenUiBlockComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiBlockComponent);
  fixture.componentRef.setInput('spec', spec);
  fixture.componentRef.setInput('context', CONTEXT);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

function mountPanel(): ComponentFixture<DcfHarnessGenUiPanelDockComponent> {
  const fixture = TestBed.createComponent(DcfHarnessGenUiPanelDockComponent);
  fixture.componentRef.setInput('context', CONTEXT);
  fixture.detectChanges();
  fixture.detectChanges();
  return fixture;
}

describe('visual node wiring', () => {
  beforeEach(() => {
    localStorage.clear();
    // jsdom's computed style carries no `getPropertyValue`; give the iframe
    // theme relay a stable empty style so it resolves fallback tokens instead
    // of throwing during the async load event.
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: () => '' }));
    TestBed.configureTestingModule({
      imports: [TranslateModule.forRoot()],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), provideGenui({ autoRelay: false })],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('renders an inline `visual` node through the block and node path', () => {
    const fixture = mountBlock({
      items: [{ type: 'visual', html: '<p>inline visual</p>', title: 'Inline visual' }],
    });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual')).not.toBeNull();
    const frame = host.querySelector('ngx-decaf-harness-gen-ui-visual [data-slot="frame"]') as HTMLIFrameElement | null;
    expect(frame).not.toBeNull();
    expect(frame?.getAttribute('sandbox')).toContain('allow-scripts');
    expect(innerDocument(frame!).querySelector('p')?.textContent).toBe('inline visual');
    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual [data-slot="title"]')?.textContent?.trim()).toBe('Inline visual');
  });

  it('renders a blank `visual` node as a rejection without an iframe', () => {
    const fixture = mountBlock({ items: [{ type: 'visual', html: '   ' }] });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual')).not.toBeNull();
    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual [data-slot="frame"]')).toBeNull();
    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual ngx-decaf-alert[data-slot="invalid"] [role="alert"]')?.getAttribute('role')).toBe('alert');
  });

  it('renders an oversized `visual` node as a rejection without an iframe', () => {
    const fixture = mountBlock({
      items: [{ type: 'visual', html: 'x'.repeat(GENUI_LIMITS.maxCode + 1) }],
    });
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual [data-slot="frame"]')).toBeNull();
    expect(host.querySelector('ngx-decaf-harness-gen-ui-visual ngx-decaf-alert[data-slot="invalid"] [role="alert"]')?.textContent).toContain(String(GENUI_LIMITS.maxCode));
  });

  it('renders a published panel visual through the panel/surface path', () => {
    TestBed.inject(GenuiPanelService).publish(CONTEXT.sessionId, {
      title: 'Visual panel',
      items: [{ type: 'visual', html: '<p>panel visual</p>', title: 'Panel visual' }],
    });
    const fixture = mountPanel();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('Visual panel');
    expect(host.querySelector('ngx-decaf-harness-gen-ui-block')).not.toBeNull();
    const frame = host.querySelector('ngx-decaf-harness-gen-ui-visual [data-slot="frame"]') as HTMLIFrameElement | null;
    expect(frame).not.toBeNull();
    expect(innerDocument(frame!).querySelector('p')?.textContent).toBe('panel visual');
  });
});
