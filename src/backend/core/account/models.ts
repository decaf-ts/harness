import "reflect-metadata";
import { pk, table } from "@decaf-ts/core";
import { model, Model, type ModelArg, required } from "@decaf-ts/decorator-validation";
import { prop } from "@decaf-ts/decoration";

/** Table of the account record of this installation. */
export const ACCOUNT_TABLE = "harness_accounts";

/** Table of the account sessions. */
export const ACCOUNT_SESSION_TABLE = "harness_account_sessions";

/** Primary key of the one account row. */
export const ACCOUNT_ID = "owner";

/**
 * @description The account of this installation
 * @summary One row (`owner`): user name, scrypt password hash and salt, the
 * cookie name key, the generation that ends every session when the password
 * changes, and the optional hash of the account token (`sha256(token)`; the
 * value itself is never stored). A user name is compared ignoring case; no
 * other field is a secret of the request.
 * @class Account
 * @extends Model
 * @category Account
 */
@table(ACCOUNT_TABLE)
@model()
export class Account extends Model {
  constructor(data?: ModelArg<Account>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  username!: string;

  @required()
  @prop()
  passwordHash!: string;

  @required()
  @prop()
  salt!: string;

  /** `sha256(account token)` in hex; absent until the account gets a token. */
  @prop()
  tokenHash?: string;

  @required()
  @prop()
  cookieKey!: string;

  @required()
  @prop()
  generation!: number;

  @prop()
  createdAt!: number;

  @prop()
  updatedAt!: number;
}

/**
 * @description One signed-in session of the account
 * @summary The primary key is `sha256(token)` of the session cookie value, so
 * the raw token is never stored. A session is valid while its row exists, its
 * generation equals the account generation and the configured limit has not
 * passed since `createdAt`.
 * @class AccountSession
 * @extends Model
 * @category Account
 */
@table(ACCOUNT_SESSION_TABLE)
@model()
export class AccountSession extends Model {
  constructor(data?: ModelArg<AccountSession>) {
    super(data);
  }

  @pk()
  id!: string;

  @required()
  @prop()
  generation!: number;

  @prop()
  createdAt!: number;

  @prop()
  usedAt!: number;
}
