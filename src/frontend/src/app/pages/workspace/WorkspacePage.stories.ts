/**
 * @module app/pages/workspace/WorkspacePage.stories
 * @description Story of the Workspace page against the mock environment of the page stories.
 * @summary Mounts the real application on the mock server and opens `/workspace/ws-ops`. A future
 * page is one file like this with another `url`; its sessions are data files under `sessions/`.
 */
import type { Meta, StoryObj } from '@storybook/angular-vite';
import { mockPage, type MockAppComponent } from '@harness/stories/pages/mock-app';
import { WorkspaceMockServer } from '@harness/stories/pages/workspace-mock-server';
import { WorkspacePage } from './WorkspacePage';

const meta: Meta<unknown> = {
  title: 'Pages/Workspace',
  component: WorkspacePage,
  ...(mockPage(WorkspaceMockServer) as Partial<Meta<unknown>>),
};
export default meta;

export const Default: StoryObj<MockAppComponent> = { args: { url: '/workspace/ws-ops' } };
