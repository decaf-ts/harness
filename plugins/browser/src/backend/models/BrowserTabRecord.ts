import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { expose } from "@decaf-ts/for-nest";
import { Model, type ModelArg, model, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";
import { BROWSER_TABS_TABLE } from "../../shared/constants.js";

/**
 * @description One open browser tab of a session, kept so that it comes back after a restart.
 * @summary Holds the session, the address without credentials, the title and the times; never page
 * content, cookies or form data. Written only by `BrowserTabService`. `expose` names a flavour no
 * adapter has, so for-nest generates no CRUD route for it.
 * @class BrowserTabRecord
 * @extends Model
 * @category Plugins
 */
@table(BROWSER_TABS_TABLE)
@model()
@expose("never")
export class BrowserTabRecord extends Model {
  /** Shown in the plugin catalogue. */
  static readonly description =
    "Open browser tabs of each session, restored after a restart.";

  constructor(data?: ModelArg<BrowserTabRecord>) {
    super(data);
  }

  /** Id of the tab, the same across restarts. */
  @pk()
  id!: string;

  /** Harness session the browser belongs to. */
  @required()
  @prop()
  sessionId!: string;

  /** Last http(s) address without credentials; empty for a blank page. */
  @prop()
  url!: string;

  /** Last title of the page. */
  @prop()
  title!: string;

  /** When the tab was opened, in ms. */
  @required()
  @prop()
  openedAt!: number;

  /** When its page last moved, in ms. */
  @required()
  @prop()
  usedAt!: number;

  /** When it was last the selected tab of its browser, in ms. */
  @required()
  @prop()
  selectedAt!: number;
}
