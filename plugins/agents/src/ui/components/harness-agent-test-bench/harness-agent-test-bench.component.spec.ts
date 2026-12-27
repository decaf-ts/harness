/**
 * @module harness-ui/studio/harness-agent-test-bench/harness-agent-test-bench.component.spec
 * @summary Contract coverage for {@link HarnessAgentTestBench}: the no-agent disabled rule, the
 * run/result/error transitions through the agents transport, the data-testid contract and the
 * `IDecafComponent` surface.
 */
import { ElementRef, isSignal, signal } from '@angular/core';
import type { WritableSignal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AngularEngineKeys, NgxMediaService } from '@decaf-ts/for-angular';
import { TranslateService } from '@ngx-translate/core';
import { HarnessError } from '@decaf-ts/harness/shared';
import { HarnessAgentTestBench } from './harness-agent-test-bench.component';
import { agentProfileView, agentTestBenchResult } from '@harness/testing/harness-fixtures';
import { buttonByText, harnessRoot, mountHarness, normalizeText } from '@harness/testing/harness-ui-testing';
import { createTranslateStub } from '@harness/testing/harness-ui-testing';
import { AGENTS_TRANSPORT } from '../../transport/agents.transport';

let mediaDark: WritableSignal<boolean>;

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

describe('HarnessAgentTestBench', () => {
  let transport: Record<string, ReturnType<typeof vi.fn>>;

  beforeEach(() => {
    transport = {
      test: vi.fn(async () =>
        agentTestBenchResult({
          provider: 'deepseek',
          model: 'deepseek-chat',
          output: 'hello from the bench',
          inputTokens: 12,
          outputTokens: 8,
          totalCost: 0.0042,
          currency: 'USD',
        })
      ),
    };
    TestBed.configureTestingModule({
      imports: [HarnessAgentTestBench],
      providers: [
        { provide: AGENTS_TRANSPORT, useValue: transport },
        { provide: TranslateService, useValue: createTranslateStub() },
        mediaProvider(),
      ],
    });
  });

  afterEach(() => {
    TestBed.resetTestingModule();
  });

  function mount(agent?: ReturnType<typeof agentProfileView>): ComponentFixture<HarnessAgentTestBench> {
    const fixture = mountHarness(HarnessAgentTestBench, { agent });
    fixture.detectChanges();
    return fixture;
  }

  const settle = async (fixture: ComponentFixture<HarnessAgentTestBench>): Promise<void> => {
    for (let turn = 0; turn < 4; turn += 1) {
      fixture.detectChanges();
      await new Promise((resolve) => setTimeout(resolve));
    }
    fixture.detectChanges();
  };

  it('disables the run button until an agent is selected', () => {
    const fixture = mount();
    const run = buttonByText(fixture, 'harness.studio.test.run')!;
    expect(run.disabled).toBe(true);
    expect(harnessRoot(fixture).querySelector('[data-testid="agent-test-result"]')).toBeNull();
  });

  it('runs the selected agent and renders provider, cost, tokens and output', async () => {
    const fixture = mount(agentProfileView({ id: 'a1', name: 'Reviewer' }));
    fixture.componentInstance.input.set('say hi');
    fixture.detectChanges();
    buttonByText(fixture, 'harness.studio.test.run')!.click();
    await settle(fixture);

    expect(transport['test']).toHaveBeenCalledWith('a1', 'say hi');
    expect(fixture.componentInstance.busy()).toBe(false);
    const root = harnessRoot(fixture);
    const meta = normalizeText(root.querySelector('[data-testid="agent-test-meta"]')?.textContent);
    expect(meta).toContain('deepseek / deepseek-chat');
    expect(meta).toContain('0.0042');
    expect(meta).toContain('20 tokens');
    expect(normalizeText(root.querySelector('[data-testid="agent-test-output"]')?.textContent)).toBe('hello from the bench');
  });

  it('renders the error state when the bench call fails', async () => {
    transport['test'].mockRejectedValueOnce(new HarnessError('rate limited', 'RateLimitedError', 429));
    const fixture = mount(agentProfileView({ id: 'a1', name: 'Reviewer' }));
    buttonByText(fixture, 'harness.studio.test.run')!.click();
    await settle(fixture);

    const alert = harnessRoot(fixture).querySelector('[data-testid="agent-test-error"]') as HTMLElement;
    expect(alert.getAttribute('role')).toBe('alert');
    expect(normalizeText(alert.textContent)).toContain('rate limited');
    expect(fixture.componentInstance.busy()).toBe(false);
  });

  it('exposes the IDecafComponent surface and joins caller classes on the root slot', () => {
    const fixture = mount();
    const component = fixture.componentInstance;
    expect(isSignal(component.className)).toBe(true);
    expect(isSignal(component.uid)).toBe(true);
    expect(isSignal(component.locale)).toBe(true);
    expect(isSignal(component.refreshing)).toBe(true);
    expect(isSignal(component.elementClass)).toBe(true);
    expect(component.uid()).toMatch(/^dcf-harness-agent-test-bench-/);

    fixture.componentRef.setInput('className', 'caller-class');
    fixture.detectChanges();
    const root = harnessRoot(fixture).querySelector('section') as HTMLElement;
    expect(root.classList.contains('caller-class')).toBe(true);
    expect(root.classList.contains('dcf-harness-agent-test-bench')).toBe(true);
  });

  it('follows the media service dark palette and honours enableDarkMode', () => {
    const fixture = mount();
    const host = fixture.nativeElement as HTMLElement;
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);

    mediaDark.set(true);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(true);

    fixture.componentRef.setInput('enableDarkMode', false);
    fixture.detectChanges();
    expect(host.classList.contains(AngularEngineKeys.DARK_PALETTE_CLASS)).toBe(false);
  });
});
