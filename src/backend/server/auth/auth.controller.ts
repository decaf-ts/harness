import "reflect-metadata";
import { Controller, Get, Post, Put, Req, Res } from "@nestjs/common";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  isRemoteEntryRequest,
  remoteAccessOf,
  remoteVisitorIsLimited,
  remoteVisitorOf,
  signedInSessionOf,
  tokensMatch,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { HarnessError } from "../../../shared/errors";
import type { AccountService, SessionIssue } from "../../core/account/AccountService";
import { AccountAttemptLimitError, AccountReadError } from "../../core/account/errors";
import {
  accountDoorConfig,
  accountService,
  forwardedFromAnotherComputer,
  hasBearerToken,
  isLoopbackBind,
  peerOf,
} from "./account-gate";
import {
  clearSessionCookie,
  formatSessionCookie,
  isSecureRequest,
  readAnySessionCookie,
} from "./cookies";

type Request = {
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  url?: string;
  method?: string;
  socket?: { remoteAddress?: string; encrypted?: boolean };
};

type Response = {
  status(code: number): Response;
  setHeader(name: string, value: string | string[]): unknown;
  json(body: unknown): unknown;
  end(body?: unknown): unknown;
};

function sendJson(
  response: Response,
  status: number,
  body: unknown,
  headers: Record<string, string> = {}
): void {
  for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
  response.status(status).json(body);
}

function sendError(
  response: Response,
  status: number,
  message: string,
  error: string,
  headers: Record<string, string> = {}
): void {
  sendJson(response, status, { statusCode: status, message, error }, headers);
}

function failure(response: Response, error: unknown): void {
  if (error instanceof AccountAttemptLimitError) {
    sendError(
      response,
      429,
      error.message,
      "Too Many Requests",
      { "Retry-After": String(error.retryAfter) }
    );
    return;
  }
  if (error instanceof AccountReadError) {
    sendError(response, 503, error.message, "Service Unavailable");
    return;
  }
  if (error instanceof HarnessError) {
    const name =
      error.code === 400
        ? "Bad Request"
        : error.code === 401
          ? "Unauthorized"
          : error.code === 403
            ? "Forbidden"
            : error.code === 404
              ? "Not Found"
              : error.code === 409
                ? "Conflict"
                : error.code === 429
                  ? "Too Many Requests"
                  : "Error";
    sendError(response, error.code, error.message, name);
    return;
  }
  sendError(response, 500, "The account request failed", "Internal Server Error");
}

function objectBody(body: unknown): Record<string, unknown> | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
  return body as Record<string, unknown>;
}

/**
 * @description Routes of the account door: session state, sign in, sign out, creation and password change
 * @summary Reads the cookie, answers the session cookie on login and creation, and
 * enforces who may create the account and who may change its password. The
 * account gate middleware already marked a valid session in the request headers.
 * @class AuthController
 * @category Server
 */
@Controller("auth")
export class AuthController {
  constructor(private readonly context: DecafRequestContext) {}

  private accounts(): AccountService | undefined {
    return accountService();
  }

  /** Whether the open door (no account, loopback bind, no token) admits this caller. */
  private openDoorAdmits(request: Request): boolean {
    const door = accountDoorConfig();
    if (door.token.length > 0) return false;
    if (!isLoopbackBind(door.host)) return false;
    if (isRemoteEntryRequest(request)) return false;
    return !forwardedFromAnotherComputer(request as never);
  }

  /**
   * @description Read the sign-in state
   * @summary `admitted`, `account`, `session`, `token`, `limited` (an admitted device with
   * limited access) and `username` while admitted; `503` when the account record cannot be read.
   * @param {Request} request - request with marked headers.
   * @param {Response} response - response.
   * @return {Promise<void>} resolves after the answer.
   * @method session
   */
  @Get("session")
  async session(@Req() request: Request, @Res() response: Response): Promise<void> {
    const accounts = this.accounts();
    const visitor = remoteVisitorOf(request as never);
    const limited = remoteVisitorIsLimited(visitor);
    const bearerOk = hasBearerToken(request as never);
    const token = accountDoorConfig().token.length > 0;
    if (!accounts) {
      sendJson(response, 200, { admitted: true, account: false, session: false, token, limited });
      return;
    }
    const state = await accounts.state();
    if (state.kind === "error") {
      if (visitor || bearerOk) {
        sendJson(response, 200, { admitted: true, account: false, session: false, token, limited });
        return;
      }
      sendError(response, 503, "The account record cannot be read", "Service Unavailable");
      return;
    }
    const signedInKey = signedInSessionOf(request as never);
    const admitted = Boolean(
      signedInKey ||
        visitor ||
        bearerOk ||
        (state.kind === "none" && this.openDoorAdmits(request))
    );
    const body: Record<string, unknown> = {
      admitted,
      account: state.kind === "account",
      session: Boolean(signedInKey),
      token,
      limited,
    };
    if (admitted && state.kind === "account") {
      body.username = state.account.username;
      body.accountToken = Boolean(state.account.tokenHash);
    }
    sendJson(response, 200, body);
  }

  private sendSession(
    response: Response,
    request: Request,
    issue: SessionIssue,
    status: number,
    extra: Record<string, unknown> = {}
  ): void {
    response.setHeader(
      "Set-Cookie",
      formatSessionCookie(
        issue.cookieKey,
        issue.token,
        issue.maxAge,
        isSecureRequest(request as never)
      )
    );
    sendJson(response, status, { username: issue.username, ...extra });
  }

  /**
   * @description Sign in with the user name and password
   * @param {Request} request - body `{ username, password }`.
   * @param {Response} response - answer with the session cookie.
   * @return {Promise<void>} resolves after the answer.
   * @method login
   */
  @Post("login")
  async login(@Req() request: Request, @Res() response: Response): Promise<void> {
    const body = objectBody(request.body);
    if (!body) {
      sendError(response, 400, "A JSON body with username and password is required", "Bad Request");
      return;
    }
    const accounts = this.accounts();
    if (!accounts) {
      sendError(response, 409, "No account exists on this server", "Conflict");
      return;
    }
    try {
      const peer = peerOf(request as never);
      const issue = await accounts.login(
        {
          username: body.username,
          password: body.password,
          address: peer.address,
          loopback: peer.loopback,
        },
        this.context
      );
      this.sendSession(response, request, issue, 200);
    } catch (error: unknown) {
      failure(response, error);
    }
  }

  /**
   * @description Sign in with an account token or tell a server token
   * @summary A token equal to the configured server token answers `200` `{ kind: "server" }`
   * with no cookie and no attempt counted. Any other token is checked against the account
   * token through {@link AccountService.loginWithAccountToken}; a match answers `200`
   * `{ kind: "account", username }` with the session cookie, a wrong token counts an attempt
   * and answers `401`, at the password limit `429`. A body without `token` answers `400`.
   * @param {Request} request - body `{ token }`.
   * @param {Response} response - `200` with the kind; the session cookie for an account token.
   * @return {Promise<void>} resolves after the answer.
   * @method tokenLogin
   */
  @Post("token-login")
  async tokenLogin(@Req() request: Request, @Res() response: Response): Promise<void> {
    const body = objectBody(request.body);
    if (!body || typeof body.token !== "string" || body.token.length === 0) {
      sendError(response, 400, "A JSON body with token is required", "Bad Request");
      return;
    }
    const token = body.token;
    const door = accountDoorConfig();
    if (door.token.length > 0 && tokensMatch(token, door.token)) {
      sendJson(response, 200, { kind: "server" });
      return;
    }
    const accounts = this.accounts();
    if (!accounts) {
      sendError(response, 401, "The token is not valid", "Unauthorized");
      return;
    }
    try {
      const peer = peerOf(request as never);
      const issue = await accounts.loginWithAccountToken(
        { token, address: peer.address, loopback: peer.loopback },
        this.context
      );
      this.sendSession(response, request, issue, 200, { kind: "account" });
    } catch (error: unknown) {
      failure(response, error);
    }
  }

  /**
   * @description Sign out of the session of the request
   * @param {Request} request - cookie of the session.
   * @param {Response} response - cleared cookie.
   * @return {Promise<void>} resolves after the answer.
   * @method logout
   */
  @Post("logout")
  async logout(@Req() request: Request, @Res() response: Response): Promise<void> {
    const accounts = this.accounts();
    const cookie = readAnySessionCookie(request.headers);
    try {
      const result = accounts
        ? await accounts.logout(
            cookie?.token,
            { address: peerOf(request as never).address },
            this.context
          )
        : {};
      const key = result.cookieKey ?? cookie?.key;
      if (key) {
        response.setHeader(
          "Set-Cookie",
          clearSessionCookie(key, isSecureRequest(request as never))
        );
      }
      sendJson(response, 200, { signedOut: true });
    } catch (error: unknown) {
      failure(response, error);
    }
  }

  /**
   * @description Create the account once and sign the caller in
   * @summary Only a caller the door already admits: loopback on a loopback
   * bind without a token, or the configured bearer token. Refused for a limited
   * device and for a request forwarded for another computer.
   * @param {Request} request - body `{ username, password }`.
   * @param {Response} response - `201` with the session cookie.
   * @return {Promise<void>} resolves after the answer.
   * @method create
   */
  @Put("account")
  async create(@Req() request: Request, @Res() response: Response): Promise<void> {
    const visitor = remoteVisitorOf(request as never);
    if (remoteVisitorIsLimited(visitor)) {
      sendError(
        response,
        403,
        "The account is managed on the computer that runs the harness",
        "Forbidden"
      );
      return;
    }
    const door = accountDoorConfig();
    const bearerOk = hasBearerToken(request as never);
    if (door.token.length > 0) {
      if (!bearerOk) {
        sendError(response, 401, "A valid bearer token is required", "Unauthorized");
        return;
      }
    } else {
      if (!isLoopbackBind(door.host)) {
        sendError(
          response,
          401,
          "On a server bound outside this computer the account is created with the harness account set command",
          "Unauthorized"
        );
        return;
      }
      const fullVisitor = visitor !== undefined && remoteAccessOf(visitor) === "full";
      if (
        (isRemoteEntryRequest(request as never) && !visitor) ||
        (forwardedFromAnotherComputer(request as never) && !fullVisitor)
      ) {
        sendError(
          response,
          403,
          "Creating the account from another computer requires HARNESS__AUTH__TOKEN",
          "Forbidden"
        );
        return;
      }
    }
    const body = objectBody(request.body);
    if (!body) {
      sendError(response, 400, "A JSON body with username and password is required", "Bad Request");
      return;
    }
    const accounts = this.accounts();
    try {
      if (!accounts) throw new AccountReadError();
      const issue = await accounts.createAccount(
        {
          username: body.username,
          password: body.password,
          address: peerOf(request as never).address,
        },
        this.context
      );
      this.sendSession(response, request, issue, 201, { token: issue.accountToken });
    } catch (error: unknown) {
      failure(response, error);
    }
  }

  /**
   * @description Generate a new account token, shown once
   * @summary The signed-in person only: a session cookie, the configured bearer token or
   * an admitted device; a limited device gets `403`. Replaces the previous token and
   * leaves open sessions open.
   * @param {Request} request - request of the signed-in person.
   * @param {Response} response - `200` `{ token }`.
   * @return {Promise<void>} resolves after the answer.
   * @method generateAccountToken
   */
  @Post("account/token")
  async generateAccountToken(@Req() request: Request, @Res() response: Response): Promise<void> {
    const visitor = remoteVisitorOf(request as never);
    if (remoteVisitorIsLimited(visitor)) {
      sendError(
        response,
        403,
        "The account is managed on the computer that runs the harness",
        "Forbidden"
      );
      return;
    }
    const accounts = this.accounts();
    if (!accounts) throw new AccountReadError();
    const state = await accounts.state();
    if (state.kind === "error") throw new AccountReadError();
    const signedInKey = signedInSessionOf(request as never);
    const admitted = Boolean(
      signedInKey ||
        hasBearerToken(request as never) ||
        visitor ||
        (state.kind === "none" && this.openDoorAdmits(request))
    );
    if (!admitted || state.kind !== "account") {
      sendError(response, 401, "Sign in to generate a new token", "Unauthorized");
      return;
    }
    try {
      const peer = peerOf(request as never);
      const generated = await accounts.generateAccountToken(
        { address: peer.address },
        this.context
      );
      sendJson(response, 200, { token: generated.token });
    } catch (error: unknown) {
      failure(response, error);
    }
  }

  /**
   * @description Change the password of the signed-in account
   * @summary Requires the current password; answers a new cookie and ends
   * every other session and its connections.
   * @param {Request} request - body `{ current, password }`.
   * @param {Response} response - `200` with the new session cookie.
   * @return {Promise<void>} resolves after the answer.
   * @method changePassword
   */
  @Post("account/password")
  async changePassword(@Req() request: Request, @Res() response: Response): Promise<void> {
    const visitor = remoteVisitorOf(request as never);
    if (remoteVisitorIsLimited(visitor)) {
      sendError(
        response,
        403,
        "The account is managed on the computer that runs the harness",
        "Forbidden"
      );
      return;
    }
    const accounts = this.accounts();
    if (!accounts) throw new AccountReadError();
    const state = await accounts.state();
    const signedInKey = signedInSessionOf(request as never);
    const admitted = Boolean(
      signedInKey ||
        hasBearerToken(request as never) ||
        visitor ||
        (state.kind === "none" && this.openDoorAdmits(request))
    );
    if (!admitted) {
      sendError(response, 401, "Sign in to change the password", "Unauthorized");
      return;
    }
    const body = objectBody(request.body);
    if (!body) {
      sendError(response, 400, "A JSON body with current and password is required", "Bad Request");
      return;
    }
    try {
      const peer = peerOf(request as never);
      const issue = await accounts.changePassword(
        {
          current: body.current,
          password: body.password,
          address: peer.address,
          loopback: peer.loopback,
        },
        this.context
      );
      this.sendSession(response, request, issue, 200);
    } catch (error: unknown) {
      failure(response, error);
    }
  }
}
