import stories, {
  DarkMode,
  Default,
  Empty,
  Error as ErrorStory,
  Filter,
  Loading,
  NewProfile,
  Publish,
  Save,
  Selection,
} from './harness-agent-library.stories';
import { DcfHarnessAgentsListComponent } from './list.component';

describe('harness-agent-library.stories — Storybook contract', () => {
  it('exposes the Harness/Agent Library meta and every story', () => {
    expect(stories.title).toBe('Libraries/Harness/Agent Library');
    expect(stories.component).toBe(DcfHarnessAgentsListComponent);
    expect(Default).toBeDefined();
    expect(Selection).toBeDefined();
    expect(Filter).toBeDefined();
    expect(NewProfile).toBeDefined();
    expect(Save).toBeDefined();
    expect(Publish).toBeDefined();
    expect(Loading).toBeDefined();
    expect(ErrorStory).toBeDefined();
    expect(Empty).toBeDefined();
    expect(DarkMode).toBeDefined();
  });

  it('keeps its interactions on the stories that act on the list', () => {
    for (const story of [Selection, Filter, NewProfile]) {
      expect(typeof (story as { play?: unknown }).play).toBe('function');
    }
    expect((DarkMode as { decorators?: unknown[] }).decorators).toHaveLength(1);
  });
});
