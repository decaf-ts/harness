/**
 * @module app/models/BrandingSettings
 * @description Form model of the Theme tab of the settings.
 * @summary Decorated form rendered by the settings page: the font size of the
 * conversation (stored in the general preferences), the four branding text fields plus the logo and favicon upload rows. The asset rows are custom
 * components that inject the shared preferences service.
 */
import "reflect-metadata";
import {
  Model,
  type ModelArg,
  max,
  min,
  model,
  required,
} from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { uielement, uimodel } from "@decaf-ts/ui-decorators";
import {
  DEFAULT_CONVERSATION_FONT_SIZE,
  MAX_CONVERSATION_FONT_SIZE,
  MIN_CONVERSATION_FONT_SIZE,
} from "@decaf-ts/harness/shared";

/**
 * @description Decorated Branding settings form model
 * @class BrandingSettings
 * @memberOf module:app/models/BrandingSettings
 */
@uimodel("ngx-decaf-crud-form", {
  class: "dcfh-branding-settings-model",
})
@model()
export class BrandingSettings extends Model {
  constructor(data?: ModelArg<BrandingSettings>) {
    super(data);
  }

  /** Text size of the conversation, in pixels; saved with the general preferences. */
  @required()
  @min(MIN_CONVERSATION_FONT_SIZE)
  @max(MAX_CONVERSATION_FONT_SIZE)
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.preferences.fontSize.label",
    helperText: "settings.preferences.fontSize.description",
    type: "number",
  })
  fontSize: number = DEFAULT_CONVERSATION_FONT_SIZE;

  /** Headline shown on the empty workspace chat (up to 80 characters). */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.heroHeadline.label",
    type: "text",
    helperText: "settings.branding.heroHeadline.description",
  })
  heroHeadline: string = "";

  /** Badge shown beside the greeting headline. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.heroBadge.label",
    type: "text",
    helperText: "settings.branding.heroBadge.description",
  })
  heroBadge: string = "";

  /** Product name shown as the shell logo title and alternative text. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.harnessName.label",
    type: "text",
    helperText: "settings.branding.harnessName.description",
  })
  harnessName: string = "";

  /** Browser tab title. */
  @prop()
  @uielement("ngx-decaf-crud-field", {
    label: "settings.branding.appTitle.label",
    type: "text",
    helperText: "settings.branding.appTitle.description",
  })
  appTitle: string = "";

  /** Logo upload row (rendered by the branding asset row component). */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "logo",
    label: "settings.branding.logo.label",
    helperText: "settings.branding.logo.description",
  })
  logo: string = "";

  /** Favicon upload row (rendered by the branding asset row component). */
  @prop()
  @uielement("ngx-decaf-harness-branding-asset-row", {
    target: "favicon",
    label: "settings.branding.favicon.label",
    helperText: "settings.branding.favicon.description",
  })
  favicon: string = "";
}
