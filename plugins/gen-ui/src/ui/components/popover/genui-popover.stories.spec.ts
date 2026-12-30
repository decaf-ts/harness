import { DcfHarnessGenUiPopoverComponent } from '@decaf-ts/harness-genui/ui';

import stories, { DarkMode, Default, Hover, LongText, Placements } from './genui-popover.stories';

describe('genui-popover.stories — Storybook contract', () => {
  it('exposes the Gen UI/Popover meta and its stories', () => {
    expect(stories.title).toBe('Libraries/Gen UI/Popover');
    expect(stories.component).toBe(DcfHarnessGenUiPopoverComponent);
    expect(typeof Default.play).toBe('function');
    expect(Hover.args?.trigger).toBe('hover');
    expect(LongText.args?.content?.length).toBeGreaterThan(1000);
    for (const story of [Placements, DarkMode]) expect(typeof story.render).toBe('function');
  });
});
