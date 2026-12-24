import { DcfHarnessGenUiIconComponent } from '@decaf-ts/harness-genui/ui';

import stories, { DarkMode, Default, LoadedOnFirstUse, Sizes, Tones, UnknownName } from './genui-icon.stories';

describe('genui-icon.stories — Storybook contract', () => {
  it('exposes the Gen UI/Icon meta and its stories', () => {
    expect(stories.title).toBe('Libraries/Gen UI/Icon');
    expect(stories.component).toBe(DcfHarnessGenUiIconComponent);
    expect(Default).toBeDefined();
    expect(typeof LoadedOnFirstUse.play).toBe('function');
    expect(UnknownName.args?.name).toBe('NoSuchIcon');
    for (const story of [Sizes, Tones, DarkMode]) expect(typeof story.render).toBe('function');
  });
});
