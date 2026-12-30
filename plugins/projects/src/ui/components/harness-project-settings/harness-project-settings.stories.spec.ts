import { HarnessProjectSettings } from './harness-project-settings.component';

import stories, {
  DarkMode,
  Default,
  EditPanel,
  Save,
  Empty,
  Error as ErrorStory,
  Loading,
} from './harness-project-settings.stories';

describe('harness-project-settings.stories — Storybook contract', () => {
  it('exposes the Harness/Project Settings meta and every story', () => {
    expect(stories.title).toBe('Libraries/Harness/Project Settings');
    expect(stories.component).toBe(HarnessProjectSettings);
    expect(Default).toBeDefined();
    expect(EditPanel).toBeDefined();
    expect(Save).toBeDefined();
    expect(Loading).toBeDefined();
    expect(ErrorStory).toBeDefined();
    expect(Empty).toBeDefined();
    expect(DarkMode).toBeDefined();
  });

  it('names the project and keeps its API variants', () => {
    expect(stories.args ?? {}).toEqual({ projectId: 'p1' });
    expect((Loading as any).decorators).toHaveLength(1);
    expect((ErrorStory as any).decorators).toHaveLength(1);
    expect((Empty as any).decorators).toHaveLength(1);
  });
});
