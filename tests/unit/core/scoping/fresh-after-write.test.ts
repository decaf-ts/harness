import { noteSecretWrite } from "../../../../src/backend/core/credentials/secretWrites";
import { scopedCredentialResolver } from "../../../../src/backend/core/scoping/ScopedCredentialResolver";
import { describe, it, expect } from "vitest";

describe("a secret write while the old value is being read", () => {
  it("answers with the new value, and keeps it", async () => {
    let value = "old";
    let release!: () => void;
    let held = true;
    const resolver = scopedCredentialResolver(
      {
        resolveCredential: async () => ({
          binding: { id: "b", key: "K", secretRef: "secretRef:K" },
          effectiveScope: "organization",
          sourceId: "s",
        }),
      } as never,
      {
        retrieve: async () => {
          const read = value;
          if (held) {
            held = false;
            await new Promise<void>((resolve) => (release = resolve));
          }
          return read as never;
        },
      }
    );

    const reading = resolver.resolve("${credential:K}");
    while (!release) await new Promise((resolve) => setImmediate(resolve));
    value = "new";
    noteSecretWrite();
    release();

    expect(await reading).toBe("new");
    expect(await resolver.resolve("${credential:K}")).toBe("new");
  });
});
