import { afterEach, describe, expect, it, vi } from "vitest";

describe("putObject on Vercel", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("refuses to write to local disk when STORAGE_DRIVER is not blob", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("STORAGE_DRIVER", "");
    const { putObject } = await import("./index");
    await expect(putObject("x.png", Buffer.from("a"), "image/png")).rejects.toThrow(/STORAGE_DRIVER must be 'blob'/);
  });

  it("still requires the blob token when STORAGE_DRIVER=blob", async () => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("STORAGE_DRIVER", "blob");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    const { putObject } = await import("./index");
    await expect(putObject("x.png", Buffer.from("a"), "image/png")).rejects.toThrow(/BLOB_READ_WRITE_TOKEN/);
  });
});
