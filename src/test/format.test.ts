import { describe, expect, it } from "vitest";
import { PACKAGE_RE, formatMB } from "@/lib/format";

describe("store rules", () => {
  it("accepts valid Android package names and rejects bad ones", () => {
    expect(PACKAGE_RE.test("com.example.app")).toBe(true);
    expect(PACKAGE_RE.test("example")).toBe(false);
    expect(PACKAGE_RE.test("com..app")).toBe(false);
    expect(PACKAGE_RE.test("1com.app")).toBe(false);
  });
  it("shows real APK byte size in MB", () => {
    expect(formatMB(5 * 1024 * 1024)).toBe("5.00 MB");
    expect(formatMB(150 * 1024 * 1024)).toBe("150.0 MB");
  });
});
