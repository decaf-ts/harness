import { providerAddress } from "../../src/shared/address";

describe("the address of a provider", () => {
  it.each([
    ["https://api.acme.test/v1", "https://api.acme.test/v1"],
    ["  https://api.acme.test/v1/  ", "https://api.acme.test/v1"],
    ["https://api.acme.test/", "https://api.acme.test"],
    ["api.acme.test/v1", "https://api.acme.test/v1"],
    ["localhost:8443/v1", "https://localhost:8443/v1"],
    ["HTTPS://API.acme.test:8443/v1", "https://api.acme.test:8443/v1"],
    ["https://api.acme.test/v1/chat/completions", "https://api.acme.test/v1"],
    ["api.acme.test/v1/chat/completions/", "https://api.acme.test/v1"],
    ["https://api.acme.test/v1/responses", "https://api.acme.test/v1"],
    ["https://api.acme.test/v1/messages", "https://api.acme.test/v1"],
    [
      "https://api.acme.test/v1beta/models/some-model:generateContent",
      "https://api.acme.test/v1beta",
    ],
    [
      "https://api.acme.test/v1beta/models/some-model:streamGenerateContent",
      "https://api.acme.test/v1beta",
    ],
    ["https://api.acme.test/messages/v1", "https://api.acme.test/messages/v1"],
  ])("[C37-address] %j is %j", (typed, address) => {
    expect(providerAddress(typed)).toEqual({ address });
  });

  it.each([
    ["", "required"],
    ["   ", "required"],
    [undefined, "required"],
    ["http://api.acme.test/v1", "insecure"],
    ["HTTP://api.acme.test/v1", "insecure"],
    ["ftp://api.acme.test", "invalid"],
    ["https://", "invalid"],
    ["https://user:pass@api.acme.test/v1", "invalid"],
    ["user@api.acme.test/v1", "invalid"],
    ["https://api.acme.test/v1?key=1", "invalid"],
    ["https://api.acme.test/v1#part", "invalid"],
    ["two words", "invalid"],
  ])("[C37-refused] %j is refused as %s", (typed, problem) => {
    expect(providerAddress(typed)).toEqual({ problem });
  });
});
