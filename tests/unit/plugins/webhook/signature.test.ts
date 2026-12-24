import { createHmac } from "node:crypto";
import {
  GITHUB_DELIVERY_HEADER,
  GITHUB_EVENT_HEADER,
  GITHUB_SIGNATURE_HEADER,
  isGitHubJsonContentType,
  readSingleGitHubHeader,
  verifyGithubSignature,
} from "../../../../plugins/webhook/src/backend/github/signature";
import { describe, it, expect } from "vitest";

function signature(secret: string, body: Buffer | string): string {
  const raw = typeof body === "string" ? Buffer.from(body, "utf8") : body;
  return `sha256=${createHmac("sha256", secret).update(raw).digest("hex")}`;
}

describe("webhook signature and headers", () => {
  it("C33 verifyGithubSignature constant time and header rules", () => {
    const secret = "unit-secret";
    const body = Buffer.from('{"action":"opened","café":"ação"}', "utf8");
    const good = signature(secret, body);
    expect(verifyGithubSignature(secret, body, good)).toBe(true);
    expect(
      verifyGithubSignature(secret, body, good.replace("sha256=", "sha1="))
    ).toBe(false);
    expect(verifyGithubSignature(secret, body, good.slice(0, -2))).toBe(false);
    expect(verifyGithubSignature(secret, body, `${good}0`)).toBe(false);
    expect(verifyGithubSignature(secret, body, "sha256=ZZ")).toBe(false);
    expect(verifyGithubSignature(secret, body, undefined)).toBe(false);
    expect(verifyGithubSignature(secret, body, "")).toBe(false);
    expect(verifyGithubSignature(secret, body, good.toUpperCase())).toBe(
      false
    );
    expect(
      verifyGithubSignature(secret, body, `sha256=${good.slice(7).toUpperCase()}`)
    ).toBe(true);
    expect(verifyGithubSignature("", body, good)).toBe(false);
    expect(verifyGithubSignature(secret, body, ` ${good} `)).toBe(true);
    expect(
      verifyGithubSignature(
        secret,
        Buffer.from(body.toString("utf8"), "utf8"),
        good
      )
    ).toBe(true);
    expect(verifyGithubSignature(secret, `${body.toString("utf8")} `, good)).toBe(
      false
    );
    expect(verifyGithubSignature(secret, "other", good)).toBe(false);
    expect(
      verifyGithubSignature("other-secret", body, signature("other-secret", body))
    ).toBe(true);

    expect(isGitHubJsonContentType("application/json")).toBe(true);
    expect(isGitHubJsonContentType("Application/JSON")).toBe(true);
    expect(isGitHubJsonContentType("application/json; charset=utf-8")).toBe(
      true
    );
    expect(
      isGitHubJsonContentType('application/json; charset="utf-8"')
    ).toBe(true);
    expect(isGitHubJsonContentType("application/json; charset=latin1")).toBe(
      false
    );
    expect(
      isGitHubJsonContentType("application/json; charset=utf-8; foo=bar")
    ).toBe(false);
    expect(isGitHubJsonContentType("text/plain")).toBe(false);
    expect(isGitHubJsonContentType(undefined)).toBe(false);
    expect(isGitHubJsonContentType(12)).toBe(false);

    expect(
      readSingleGitHubHeader(
        { "X-GitHub-Delivery": " delivery-1 " },
        GITHUB_DELIVERY_HEADER
      )
    ).toEqual({ value: "delivery-1" });
    expect(readSingleGitHubHeader({}, GITHUB_DELIVERY_HEADER)).toEqual({
      problem: "missing",
    });
    expect(
      readSingleGitHubHeader(
        { "x-github-event": "   " },
        GITHUB_EVENT_HEADER
      )
    ).toEqual({ problem: "missing" });
    expect(
      readSingleGitHubHeader(
        {
          [GITHUB_SIGNATURE_HEADER]: good,
          "X-Hub-Signature-256": good,
        },
        GITHUB_SIGNATURE_HEADER
      )
    ).toEqual({ problem: "duplicate" });
    expect(
      readSingleGitHubHeader(
        { [GITHUB_SIGNATURE_HEADER]: [good] },
        GITHUB_SIGNATURE_HEADER
      )
    ).toEqual({ value: good });
    expect(
      readSingleGitHubHeader(
        { [GITHUB_SIGNATURE_HEADER]: [good, good] },
        GITHUB_SIGNATURE_HEADER
      )
    ).toEqual({ problem: "duplicate" });
  });
});
