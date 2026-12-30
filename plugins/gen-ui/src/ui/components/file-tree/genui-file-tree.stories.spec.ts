import { DcfHarnessGenUiFileTreeComponent } from '@decaf-ts/harness-genui/ui';

import stories, { DarkMode, Default, EmptyFolder, LongNames } from './genui-file-tree.stories';

describe('genui-file-tree.stories — Storybook contract', () => {
  it('exposes the Gen UI/File tree meta and its stories', () => {
    expect(stories.title).toBe('Libraries/Gen UI/File tree');
    expect(stories.component).toBe(DcfHarnessGenUiFileTreeComponent);
    expect(typeof Default.play).toBe('function');
    expect(typeof LongNames.render).toBe('function');
    expect(typeof DarkMode.render).toBe('function');
  });

  it('wires a tree of three levels and an empty folder', () => {
    expect(stories.args?.items?.[0]?.children?.[0]?.children).toHaveLength(2);
    expect(EmptyFolder.args?.items?.[0]).toEqual({ name: 'dist', type: 'dir' });
  });
});
