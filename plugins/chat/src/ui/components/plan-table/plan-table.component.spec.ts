/**
 * @module harness-chat/ui/components/plan-table/plan-table.component.spec
 * @summary Unit and contract coverage for {@link DcfHarnessChatPlanTableComponent}: the honest empty
 * state, the ordered numbered rows with their statuses, the state tones, every `theme.ts` slot
 * and `stateTone` key through the DOM, the `IDecafComponent` surface and the dark palette
 * reaction.
 */
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';

import { NgxMediaService } from '@decaf-ts/for-angular';

import { buildPaletteStylesheet } from '../../../../../../src/ui/harness/theme/theme-palette.service';
import { en } from '../../../../../../src/ui/harness/testing/catalogs';
import { DcfHarnessChatPlanTableComponent } from './plan-table.component';
import type { ChatPlanStep } from './plan-table.model';
import { chatPlanTableTheme } from './theme';

function setupTranslations(): void {
  const translate = TestBed.inject(TranslateService);
  translate.setDefaultLang('en');
  translate.use('en');
  translate.setTranslation('en', en, true);
}

function mount(steps: ChatPlanStep[] = []): ComponentFixture<DcfHarnessChatPlanTableComponent> {
  const fixture = TestBed.createComponent(DcfHarnessChatPlanTableComponent);
  fixture.componentRef.setInput('steps', steps);
  fixture.detectChanges();
  return fixture;
}

function root(fixture: ComponentFixture<DcfHarnessChatPlanTableComponent>): HTMLElement {
  return fixture.nativeElement as HTMLElement;
}

function byTestId<T extends HTMLElement = HTMLElement>(
  fixture: ComponentFixture<DcfHarnessChatPlanTableComponent>,
  testId: string
): T | null {
  return root(fixture).querySelector(`[data-testid="${testId}"]`);
}

function normalize(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function expectClasses(node: HTMLElement | null, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  expect(node, `element carrying classes: ${classes}`).toBeTruthy();
  for (const token of tokens) expect(node!.classList.contains(token), `class token: ${token}`).toBe(true);
}

function expectSlotRendered(fixture: ComponentFixture<DcfHarnessChatPlanTableComponent>, classes: string): void {
  const tokens = classes.split(/\s+/).filter(Boolean);
  const rendered = Array.from(root(fixture).querySelectorAll<HTMLElement>('*')).find((candidate) =>
    tokens.every((token) => candidate.classList.contains(token))
  );
  expect(rendered, `theme slot classes: ${classes}`).toBeTruthy();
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

const STEPS: ChatPlanStep[] = [
  { id: 'plan-0', label: 'Inspect the workspace', status: 'completed' },
  { id: 'plan-1', label: 'Apply the patch', status: 'in_progress' },
  { id: 'plan-2', label: 'Run the checks', status: 'pending' },
];

describe('DcfHarnessChatPlanTableComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [DcfHarnessChatPlanTableComponent],
      providers: [provideTranslateService(), mediaProvider()],
    });
    setupTranslations();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  it('renders an honest empty state when there is no plan', () => {
    const fixture = mount();

    expect(byTestId(fixture, 'chat-plan-table')).not.toBeNull();
    expect(byTestId(fixture, 'chat-plan-count')?.textContent).toContain('0');
    expect(byTestId(fixture, 'chat-plan-empty')?.textContent).toContain('The plan is empty.');
    expect(byTestId(fixture, 'chat-plan-step-0')).toBeNull();
    expect(root(fixture).querySelector('table')).toBeNull();
    expectClasses(byTestId(fixture, 'chat-plan-empty'), chatPlanTableTheme.empty);
  });

  it('renders the steps in order with their status, and claims no priority', () => {
    const fixture = mount(STEPS);

    expect(byTestId(fixture, 'chat-plan-count')?.textContent).toContain('3');
    expect(byTestId(fixture, 'chat-plan-empty')).toBeNull();
    expect(normalize(root(fixture).querySelector('header')?.firstElementChild?.textContent)).toBe('Plan');

    const rows = [0, 1, 2].map((index) => byTestId(fixture, `chat-plan-step-${index}`));
    expect(rows.map((row) => row?.getAttribute('data-status'))).toEqual(['completed', 'in_progress', 'pending']);
    expect(normalize(rows[0]?.textContent)).toContain('Inspect the workspace');
    expect(normalize(rows[0]?.textContent)).toContain('done');
    expect(normalize(rows[1]?.textContent)).toContain('Apply the patch');
    expect(normalize(rows[1]?.textContent)).toContain('running');
    expect(normalize(rows[2]?.textContent)).toContain('Run the checks');
    expect(normalize(rows[2]?.textContent)).toContain('queued');

    const headers = Array.from(root(fixture).querySelectorAll('th'));
    expect(headers.map((header) => header.getAttribute('scope'))).toEqual(['col', 'col', 'col']);
    expect(headers[1]?.textContent).toContain('Step');
    expect(headers[2]?.textContent).toContain('State');
  });

  it("renders each step's treating state class from its status", () => {
    const fixture = mount(STEPS);

    expectClasses(byTestId(fixture, 'chat-plan-state-0'), chatPlanTableTheme.stateTone.completed);
    expectClasses(byTestId(fixture, 'chat-plan-state-1'), chatPlanTableTheme.stateTone.in_progress);
    expectClasses(byTestId(fixture, 'chat-plan-state-2'), chatPlanTableTheme.stateTone.pending);
  });

  it('keeps the counter and every state readable in every theme preset', () => {
    const luminance = (hex: string): number => {
      const [r, g, b] = [1, 3, 5].map((at) => {
        const c = parseInt(hex.slice(at, at + 2), 16) / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const tokenOf = (classes: string, utility: string) => new RegExp(`(?:^| )${utility}-\\[var\\((--dcf-harness-[\\w-]+)\\)\\]`).exec(classes)?.[1];
    // The default preset has its tokens in tokens.css: `chat-rows-contrast.test.ts` covers them.
    const blocks = [...buildPaletteStylesheet().matchAll(/(:root\[[^{}]+)\{([^}]*)\}/g)];
    expect(blocks).toHaveLength(40);
    const low: string[] = [];
    for (const [, selector, body] of blocks) {
      const tokens = Object.fromEntries(body.split(';').map((entry) => entry.split(':')));
      const labels = Object.entries(chatPlanTableTheme.stateTone).map(([status, tone]) => [status, `${chatPlanTableTheme.state} ${tone}`]);
      for (const [label, classes] of [['count', chatPlanTableTheme.count], ...labels]) {
        const text = luminance(tokens[tokenOf(classes, 'text')!]);
        const surface = luminance(tokens[tokenOf(classes, 'bg') ?? '--dcf-harness-bg-1']);
        const ratio = (Math.max(text, surface) + 0.05) / (Math.min(text, surface) + 0.05);
        if (!(ratio >= 4.5)) low.push(`${selector} ${label} ${ratio.toFixed(2)}`);
      }
    }
    expect(low).toEqual([]);
  });

  it('renders every theme slot and stateTone key through the DOM from the theme constant', () => {
    expect(Object.keys(chatPlanTableTheme).sort()).toEqual(
      [
        'cell',
        'columnHeader',
        'columnNumber',
        'columnState',
        'count',
        'empty',
        'header',
        'label',
        'number',
        'root',
        'row',
        'state',
        'stateTone',
        'table',
        'title',
      ].sort()
    );
    expect(Object.keys(chatPlanTableTheme.stateTone).sort()).toEqual(['completed', 'in_progress', 'pending']);

    const empty = mount();
    expectSlotRendered(empty, chatPlanTableTheme.empty);

    const fixture = mount(STEPS);
    const slots = [
      chatPlanTableTheme.root,
      chatPlanTableTheme.header,
      chatPlanTableTheme.title,
      chatPlanTableTheme.count,
      chatPlanTableTheme.table,
      chatPlanTableTheme.columnHeader,
      chatPlanTableTheme.columnNumber,
      chatPlanTableTheme.columnState,
      chatPlanTableTheme.number,
      chatPlanTableTheme.label,
      chatPlanTableTheme.state,
      chatPlanTableTheme.stateTone.pending,
      chatPlanTableTheme.stateTone.in_progress,
      chatPlanTableTheme.stateTone.completed,
      chatPlanTableTheme.row,
      chatPlanTableTheme.cell,
    ];

    for (const classes of slots) expectSlotRendered(fixture, classes);
  });

  it('implements IDecafComponent and keeps the selector without outputs', () => {
    const fixture = mount(STEPS);
    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    const component = fixture.componentInstance;
    for (const name of ['className', 'uid', 'locale', 'refreshing', 'enableDarkMode'] as const) {
      expect(isSignal(component[name])).toBe(true);
    }
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-chat-plan-table-/);
    expect(component.elementClass()).toContain('dcf-harness-chat-plan-table');
    expect(component.elementClass()).toContain('caller-class');
    expect(byTestId(fixture, 'chat-plan-table')!.classList.contains('caller-class')).toBe(true);

    const metadata = (
      DcfHarnessChatPlanTableComponent as unknown as {
        ɵcmp: { selectors: string[][]; outputs: Record<string, string> };
      }
    ).ɵcmp;
    expect(metadata.selectors).toEqual([['ngx-decaf-harness-chat-plan-table']]);
    expect(Object.keys(metadata.outputs).sort()).toEqual(['localeChange', 'refreshingChange']);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const fixture = mount(STEPS);
    const host = root(fixture);

    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(true);

    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains('dcf-palette-dark')).toBe(false);
  });
});
