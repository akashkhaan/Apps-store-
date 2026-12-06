import { describe, expect, it } from "vitest";
import { downloadPercent } from "../lib/download-progress";

describe("real download percentage", () => {
  it("uses received bytes for 1 through 99, not a timer", () => {
    expect(downloadPercent(1, 100)).toBe(1);
    expect(downloadPercent(54, 100)).toBe(54);
    expect(downloadPercent(100, 100)).toBe(99);
  });
  it("shows 100 only after completion", () => {
    expect(downloadPercent(100, 100, true)).toBe(100);
  });
  it("does not invent a percentage without a known total", () => {
    expect(downloadPercent(50, null)).toBeNull();
  });
});