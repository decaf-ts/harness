import stories, {
  DarkMode,
  Default,
  Draft,
  NewProfile,
  Publish,
  Save,
  Validation,
} from './harness-agent-editor.stories';
import { DcfHarnessAgentsPaneComponent } from './pane.component';

describe('harness-agent-editor.stories — Storybook contract', () => {
  it('exposes the Harness/Agent Editor meta and every story', () => {
    expect(stories.title).toBe('Libraries/Harness/Agent Editor');
    expect(stories.component).toBe(DcfHarnessAgentsPaneComponent);
    expect(Default).toBeDefined();
    expect(Draft).toBeDefined();
    expect(NewProfile).toBeDefined();
    expect(Validation).toBeDefined();
    expect(Save).toBeDefined();
    expect(Publish).toBeDefined();
    expect(DarkMode).toBeDefined();
  });

  it('keeps its interactions on the stories that act on the pane', () => {
    for (const story of [Validation, Save, Publish]) {
      expect(typeof (story as { play?: unknown }).play).toBe('function');
    }
    expect((DarkMode as { decorators?: unknown[] }).decorators).toHaveLength(1);
  });
});
