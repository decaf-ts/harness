import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ElementRef, isSignal, signal } from '@angular/core';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NgxMediaService } from '@decaf-ts/for-angular';
import type {
  SkillCatalogEntry,
  SkillSourceView,
  SkillTransport,
} from '@decaf-ts/harness/shared';

import { AGENT_SKILL_TRANSPORT } from '../../tokens/agent-skill.tokens';
import { DcfHarnessChatSkillSourcePreviewComponent } from './skill-source-preview.component';
import { harnessSkillSourcePreviewTheme } from './theme';
import { harnessChatSkillRowTheme } from '../skill-row/theme';
import { chatReferenceTextTheme } from '../reference-text/theme';

let dark = signal(false);

const SOURCE: SkillSourceView = {
  name: 'review-pr',
  path: '/skills/review-pr/SKILL.md',
  content: '---\nname: review-pr\ndescription: Review a pull request\n---\n\n# Review\n',
  truncated: false,
};

function mediaProviders(): unknown[] {
  return [
    provideTranslateService(),
    {
      provide: NgxMediaService,
      useValue: {
        isDarkModeSignal: dark,
        toggleClass: (host: ElementRef<HTMLElement>, name: string, value: boolean) =>
          host.nativeElement.classList.toggle(name, value),
      },
    },
  ];
}

function transportWith(source: (name: string) => Promise<SkillSourceView>): SkillTransport {
  const catalog: SkillCatalogEntry[] = [];
  return {
    catalog: vi.fn(async () => catalog),
    source: vi.fn((name: string) => source(name)),
  };
}

function configure(providers: unknown[] = []): void {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    imports: [DcfHarnessChatSkillSourcePreviewComponent],
    providers: [...mediaProviders(), ...(providers as [])],
  });
}

function mount(name: string): ComponentFixture<DcfHarnessChatSkillSourcePreviewComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatSkillSourcePreviewComponent);
  fixture.componentRef.setInput('name', name);
  fixture.detectChanges();
  return fixture;
}

function element(fixture: ComponentFixture<DcfHarnessChatSkillSourcePreviewComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

/**
 * Asserts one theme slot renders: scans the DOM for ONE element carrying every token of the
 * slot's class string, then asserts each token individually (theme contract rule).
 */
function expectSlotRendered(root: HTMLElement, classes: string, message: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const host = Array.from(root.querySelectorAll('*')).find((node) =>
    tokens.every((token) => node.classList.contains(token))
  );
  expect(host, `${message}: no element carries the full slot class list`).toBeTruthy();
  for (const token of tokens) {
    expect((host as HTMLElement).classList.contains(token), `${message}: missing "${token}"`).toBe(true);
  }
}

/** Tailwind colour utilities that name a colour explicitly (token, hex, function or palette step). */
const COLOR_CLASS =
  /^(?:dark:)?(?:text|bg|border(?:-[trblxyse])?|outline|ring(?:-[trblxyse])?|fill|stroke|divide|placeholder|from|via|to|caret|accent|decoration)-(?:\[(?:var\(--[^)]+\)|#[0-9a-fA-F]+|rgba?\([^)]*\)|hsla?\([^)]*\)|oklch\([^)]*\)|color-mix\([^)]*\))\](?:\/\d+)?|(?:white|black|transparent|current|inherit|[a-z]+-\d{2,3})(?:\/\d+)?)$/;

function colourViolations(source: unknown, path: string): string[] {
  if (typeof source === 'string') {
    const tokens = source.split(/\s+/).filter(Boolean);
    return tokens
      .filter((token) => COLOR_CLASS.test(token))
      .filter((token) => !token.includes('var(--dcf-harness-') && !tokens.includes(`dark:${token}`))
      .map((token) => `${path}: ${token}`);
  }
  if (source && typeof source === 'object') {
    return Object.entries(source as Record<string, unknown>).flatMap(([key, value]) =>
      colourViolations(value, `${path}.${key}`)
    );
  }
  return [];
}

describe('DcfHarnessChatSkillSourcePreviewComponent', () => {
  beforeEach(() => {
    dark = signal(false);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('[C18] reads the named skill through AGENT_SKILL_TRANSPORT and shows its source text', async () => {
    const transport = transportWith(async () => SOURCE);
    configure([{ provide: AGENT_SKILL_TRANSPORT, useValue: transport }]);
    const fixture = mount('review-pr');

    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('ngx-decaf-harness-chat-code-block')).not.toBeNull();
    });
    const host = element(fixture);
    expect(transport.source).toHaveBeenCalledWith('review-pr');
    expect(host.querySelector('[data-slot="pre"]')?.textContent).toBe(SOURCE.content);
    expect(host.querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('review-pr');
    expect(host.querySelector('[data-slot="truncated"]')).toBeNull();
    fixture.destroy();
  });

  it('[C18] shows the loading state until the source settles', async () => {
    let resolve!: (view: SkillSourceView) => void;
    const pending = new Promise<SkillSourceView>((done) => (resolve = done));
    configure([{ provide: AGENT_SKILL_TRANSPORT, useValue: transportWith(() => pending) }]);
    const fixture = mount('review-pr');
    fixture.detectChanges();

    const loading = element(fixture).querySelector('[data-slot="loading"]') as HTMLElement;
    expect(loading).not.toBeNull();
    expect(loading.getAttribute('role')).toBe('status');
    expect(loading.getAttribute('aria-busy')).toBe('true');
    expect(loading.querySelector('[data-slot="loading-text"]')?.textContent).toContain(
      'Loading skill source'
    );

    resolve(SOURCE);
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="loading"]')).toBeNull();
      expect(element(fixture).querySelector('ngx-decaf-harness-chat-code-block')).not.toBeNull();
    });
    fixture.destroy();
  });

  it('[C18] shows the failed state when the transport fails or is absent', async () => {
    configure([
      {
        provide: AGENT_SKILL_TRANSPORT,
        useValue: transportWith(async () => {
          throw new Error('boom');
        }),
      },
    ]);
    const fixture = mount('review-pr');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="failed"]')).not.toBeNull();
    });
    const failed = element(fixture).querySelector('[data-slot="failed"]') as HTMLElement;
    expect(failed.getAttribute('role')).toBe('alert');
    expect(failed.textContent).toContain('Could not load the skill source');
    fixture.destroy();

    configure();
    const withoutToken = mount('review-pr');
    await vi.waitFor(() => {
      withoutToken.detectChanges();
      expect(element(withoutToken).querySelector('[data-slot="failed"]')).not.toBeNull();
    });
    withoutToken.destroy();
  });

  it('[C18] shows the truncated notice when the source was cut', async () => {
    configure([
      {
        provide: AGENT_SKILL_TRANSPORT,
        useValue: transportWith(async () => ({ ...SOURCE, truncated: true })),
      },
    ]);
    const fixture = mount('review-pr');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="truncated"]')).not.toBeNull();
    });
    const notice = element(fixture).querySelector('[data-slot="truncated"]') as HTMLElement;
    expect(notice.getAttribute('role')).toBe('status');
    expect(notice.textContent).toContain('truncated');
    fixture.destroy();
  });

  it('[C18] reloads the source and text when name changes', async () => {
    configure([
      {
        provide: AGENT_SKILL_TRANSPORT,
        useValue: transportWith(async (name) => ({
          name,
          path: `/skills/${name}/SKILL.md`,
          content: `body of ${name}`,
          truncated: false,
        })),
      },
    ]);
    const fixture = mount('review-pr');
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="pre"]')?.textContent).toBe('body of review-pr');
    });

    fixture.componentRef.setInput('name', 'only-user');
    fixture.detectChanges();
    await vi.waitFor(() => {
      fixture.detectChanges();
      expect(element(fixture).querySelector('[data-slot="pre"]')?.textContent).toBe('body of only-user');
    });
    expect(element(fixture).querySelector('[data-slot="title"]')?.textContent?.trim()).toBe('only-user');
    fixture.destroy();
  });

  it('[C19] uses only harness tokens or dark-paired utilities for colours in the row, chip and preview themes', () => {
    const violations = [
      ...colourViolations(harnessChatSkillRowTheme, 'harnessChatSkillRowTheme'),
      ...colourViolations(chatReferenceTextTheme, 'chatReferenceTextTheme'),
      ...colourViolations(harnessSkillSourcePreviewTheme, 'harnessSkillSourcePreviewTheme'),
    ];
    expect(violations).toEqual([]);
  });

  it('renders every theme slot through the DOM', async () => {
    const pending = new Promise<SkillSourceView>(() => undefined);
    configure([{ provide: AGENT_SKILL_TRANSPORT, useValue: transportWith(() => pending) }]);
    const loadingFixture = mount('review-pr');
    loadingFixture.detectChanges();
    const loadingHost = element(loadingFixture);
    expectSlotRendered(loadingHost, harnessSkillSourcePreviewTheme.root, 'root');
    expectSlotRendered(loadingHost, harnessSkillSourcePreviewTheme.loading, 'loading');
    expectSlotRendered(loadingHost, harnessSkillSourcePreviewTheme.loadingText, 'loadingText');
    loadingFixture.destroy();

    configure([
      {
        provide: AGENT_SKILL_TRANSPORT,
        useValue: transportWith(async () => ({ ...SOURCE, truncated: true })),
      },
    ]);
    const readyFixture = mount('review-pr');
    await vi.waitFor(() => {
      readyFixture.detectChanges();
      expect(element(readyFixture).querySelector('[data-slot="body"]')).not.toBeNull();
    });
    const readyHost = element(readyFixture);
    expectSlotRendered(readyHost, harnessSkillSourcePreviewTheme.truncated, 'truncated');
    expectSlotRendered(readyHost, harnessSkillSourcePreviewTheme.body, 'body');
    readyFixture.destroy();

    configure([
      {
        provide: AGENT_SKILL_TRANSPORT,
        useValue: transportWith(async () => {
          throw new Error('boom');
        }),
      },
    ]);
    const failedFixture = mount('review-pr');
    await vi.waitFor(() => {
      failedFixture.detectChanges();
      expect(element(failedFixture).querySelector('[data-slot="failed"]')).not.toBeNull();
    });
    expectSlotRendered(element(failedFixture), harnessSkillSourcePreviewTheme.failed, 'failed');
    failedFixture.destroy();
  });

  it('exposes the IDecafComponent members as signals and follows the dark palette', () => {
    configure([{ provide: AGENT_SKILL_TRANSPORT, useValue: transportWith(async () => SOURCE) }]);
    dark.set(true);
    const fixture = mount('');
    const component = fixture.componentInstance as unknown as Record<string, unknown>;
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'])
      expect(isSignal(component[name])).toBe(true);
    expect((fixture.nativeElement as HTMLElement).classList).toContain('dcf-palette-dark');
    fixture.destroy();

    configure([{ provide: AGENT_SKILL_TRANSPORT, useValue: transportWith(async () => SOURCE) }]);
    const noDark = mount('');
    noDark.componentRef.setInput('enableDarkMode', false);
    noDark.detectChanges();
    expect((noDark.nativeElement as HTMLElement).classList).not.toContain('dcf-palette-dark');
    noDark.destroy();
  });
});
