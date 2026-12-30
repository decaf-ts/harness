import stories, { Busy, DarkMode, Default, Error as ErrorStory, NoAgent, RunResult } from './harness-agent-test-bench.stories';
import { DcfHarnessAgentsBenchComponent } from './bench.component';

describe('harness-agent-test-bench.stories — Storybook contract', () => {
  it('exposes the Harness/Agent Test Bench meta and every story', () => {
    expect(stories.title).toBe('Libraries/Harness/Agent Test Bench');
    expect(stories.component).toBe(DcfHarnessAgentsBenchComponent);
    expect(Default).toBeDefined();
    expect(RunResult).toBeDefined();
    expect(NoAgent).toBeDefined();
    expect(Busy).toBeDefined();
    expect(ErrorStory).toBeDefined();
    expect(DarkMode).toBeDefined();
  });

  it('keeps its interactions on the stories that act on the window', () => {
    for (const story of [RunResult, NoAgent, Busy, ErrorStory]) {
      expect(typeof (story as { play?: unknown }).play).toBe('function');
    }
    expect((DarkMode as { decorators?: unknown[] }).decorators).toHaveLength(2);
  });
});
