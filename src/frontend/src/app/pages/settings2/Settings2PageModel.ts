/**
 * @module app/pages/settings2/Settings2PageModel
 * @description Route model of the Settings2 page.
 * @summary Rendered by the default lazy page through the route's `model` loader; hosts the
 * plugin-settings panel page. The content property uses the shell position name `main`.
 */
import { model, Model, type ModelArg } from '@decaf-ts/decorator-validation';
import { uielement, uilayout, uilayoutprop } from '@decaf-ts/ui-decorators';
import { SettingsMenuComponent } from '../../components/settings-menu/settings-menu.component';
import { Settings2CardComponent } from './settings2-card.component';

@uilayout('ngx-decaf-section', true, 1)
@model()
export class Settings2PageModel extends Model {
  static ngxProviders = [SettingsMenuComponent, Settings2CardComponent];

  constructor(args: ModelArg<Settings2PageModel> = {}) {
    super(args);
  }

  @uielement('app-settings-menu', {})
  @uilayoutprop('full')
  left!: string;

  @uielement('app-settings2-card', {})
  @uilayoutprop('full')
  main!: string;
}
