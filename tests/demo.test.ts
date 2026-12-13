import { afterEach, describe, expect, it } from "vitest";
import { assertNotDemo, isDemo } from "../src/lib/demo";

describe("public demo mode", () => {
  const saved = process.env.DEMO_MODE;
  afterEach(() => {
    if (saved === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = saved;
  });

  it("is off unless DEMO_MODE is exactly 1 (the real app never blocks anything)", () => {
    delete process.env.DEMO_MODE;
    expect(isDemo()).toBe(false);
    expect(() => assertNotDemo("Backup")).not.toThrow();
    process.env.DEMO_MODE = "true";
    expect(isDemo()).toBe(false);
  });

  it("blocks file-storing and lock-out actions when on", () => {
    process.env.DEMO_MODE = "1";
    expect(isDemo()).toBe(true);
    expect(() => assertNotDemo("Uploading documents")).toThrow("Uploading documents is switched off in this public demo.");
  });
});
