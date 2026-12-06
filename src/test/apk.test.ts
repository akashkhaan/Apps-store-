import { describe, expect, it } from "vitest";
import { apkFields } from "@/lib/apk";

describe("APK autofill", () => {
  const manifest = { package: "com.appliberated.helloworldselfaware", versionName: "1.1.0", versionCode: 2 };
  it("fills the package from the APK, not the filename", () => {
    expect(apkFields(manifest).packageName).toBe("com.appliberated.helloworldselfaware");
  });
  it("fills version name independently of version code", () => {
    expect(apkFields(manifest).versionName).toBe("1.1.0");
  });
  it("fills the actual numeric Android version code", () => {
    expect(apkFields(manifest).versionCode).toBe("2");
  });
  it("does not invent metadata for unreadable manifest values", () => {
    expect(() => apkFields({ ...manifest, versionName: undefined })).toThrow();
    expect(() => apkFields({ ...manifest, versionCode: -1 })).toThrow();
  });
});