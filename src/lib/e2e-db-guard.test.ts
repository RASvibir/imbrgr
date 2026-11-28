import { describe, expect, it } from "vitest";
import { assertLocalDatabaseUrls, isLocalDatabaseUrl } from "./e2e-db-guard";

describe("isLocalDatabaseUrl", () => {
  it("accepts localhost forms", () => {
    expect(isLocalDatabaseUrl("postgresql://u:p@localhost:5432/db?schema=public")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@127.0.0.1:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql://u:p@[::1]:5432/db")).toBe(true);
    expect(isLocalDatabaseUrl("postgresql:///db?host=/tmp")).toBe(true);
  });

  it("rejects remote and malformed urls", () => {
    expect(isLocalDatabaseUrl("postgresql://u:p@ep-x-pooler.us-east-2.aws.neon.tech/neondb")).toBe(false);
    expect(isLocalDatabaseUrl("postgresql://u:p@localhost.evil.com/db")).toBe(false);
    expect(isLocalDatabaseUrl("postgresql://u:p@db/db?host=db.example.com")).toBe(false);
    expect(isLocalDatabaseUrl("not a url")).toBe(false);
  });
});

describe("assertLocalDatabaseUrls", () => {
  it("ignores unset values and passes local urls", () => {
    expect(() => assertLocalDatabaseUrls([undefined, "postgresql://u:p@localhost/db"], "t")).not.toThrow();
  });

  it("throws on a remote host without leaking credentials", () => {
    const url = "postgresql://user:s3cret@ep-x.neon.tech/neondb";
    try {
      assertLocalDatabaseUrls([url], "e2e global setup");
      throw new Error("should have thrown");
    } catch (err) {
      const msg = (err as Error).message;
      expect(msg).toContain("ep-x.neon.tech");
      expect(msg).not.toContain("s3cret");
      expect(msg).not.toContain("user:");
    }
  });
});
