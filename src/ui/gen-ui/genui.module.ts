import { NgModule } from '@angular/core';
import { GenuiNodeComponent } from './components/genui-node/genui-node.component';
import { GenuiVisualComponent } from './components/genui-visual/genui-visual.component';
import { GenuiGanttComponent } from './components/genui-gantt/genui-gantt.component';
import { GenuiScheduleComponent } from './components/genui-schedule/genui-schedule.component';
import { GenuiSocialPostComponent } from './components/genui-social-post/genui-social-post.component';

const COMPONENTS = [
  GenuiNodeComponent,
  GenuiVisualComponent,
  GenuiScheduleComponent,
  GenuiGanttComponent,
  GenuiSocialPostComponent,
];

/**
 * @description NgModule exporting the GenUI renderer components
 * @summary Groups the block, fence, node, panel dock, action-provenance, and
 * schedule/gantt/social renderer components for apps that still use NgModule
 * imports. Standalone consumers can import the components directly instead.
 * @class GenuiModule
 */
@NgModule({
  imports: COMPONENTS,
  exports: COMPONENTS,
})
export class GenuiModule {}
