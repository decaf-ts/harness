import { BaseError } from "@decaf-ts/db-decorators";
import { readArchive } from "../../../../plugins/files/src/backend/extra-archive";
import { ExtraFailure, FilesError } from "../../../../plugins/files/src/shared/errors";
import { describe, it, expect } from "vitest";

describe("extra failures", () => {
  it("are files errors that keep their reason", () => {
    let failure: unknown;
    try {
      readArchive(Buffer.from("not an archive"), ["a.js"], 1024);
    } catch (error: unknown) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(ExtraFailure);
    expect(failure).toBeInstanceOf(FilesError);
    expect(failure).toBeInstanceOf(BaseError);
    expect(failure).toMatchObject({ reason: "failed", code: 502 });
  });
});
