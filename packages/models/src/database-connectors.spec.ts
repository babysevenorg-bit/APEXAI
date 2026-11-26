import { describe, expect, it } from "vitest";
import {
  assertDatabaseWriteAllowed,
  destructiveSqlReason,
  maskConnectionString,
  toPublicDatabaseStatus
} from "./database-connectors";

describe("Apex database connector contracts", () => {
  it("masks connection strings and strips secret-like status fields", () => {
    const raw = "mongodb+srv://user:super-secret@cluster.example.test/app?retryWrites=true&authKey=leak";
    const masked = maskConnectionString(raw);

    expect(masked).not.toContain("super-secret");
    expect(masked).not.toContain("leak");

    const status = toPublicDatabaseStatus({
      configured: true,
      source: "user",
      metadata: { host: "cluster.example.test", token: "leak" },
      // @ts-expect-error crafted secret must not survive projection
      connectionString: raw
    });

    expect(status.metadata).toEqual({ host: "cluster.example.test" });
    expect(JSON.stringify(status)).not.toContain(raw);
  });

  it("blocks destructive writes until explicitly confirmed", () => {
    expect(destructiveSqlReason("ALTER TABLE users ADD COLUMN active boolean;")).toBeNull();
    expect(() =>
      assertDatabaseWriteAllowed({ provider: "neon", operation: "query", payload: "TRUNCATE users;" })
    ).toThrow(/confirm explicitly/i);
    expect(() =>
      assertDatabaseWriteAllowed({
        provider: "neon",
        operation: "query",
        payload: "TRUNCATE users;",
        confirmDestructive: true
      })
    ).not.toThrow();
  });
});
