import { File as NodeFile } from "node:buffer";
import { describe, expect, it, vi } from "vitest";
import { prepareUploadFile, uploadWithProgress } from "@/lib/upload";

describe("Upload file preparation", () => {
  it("copies all bytes before the provider handle becomes unavailable", async () => {
    const source = new NodeFile([new Uint8Array(4 * 1024 * 1024 + 17).fill(42)], "real.apk", { type: "application/vnd.android.package-archive" });
    const read = vi.spyOn(source, "slice");
    const copy = await prepareUploadFile(source as unknown as File);
    expect(read).toHaveBeenCalledTimes(2);
    expect(copy.size).toBe(4 * 1024 * 1024 + 17);
    read.mockImplementation(() => { throw new DOMException("missing", "NotFoundError"); });
    const result = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => reader.result instanceof ArrayBuffer ? resolve(reader.result) : reject();
      reader.onerror = reject;
      reader.readAsArrayBuffer(copy);
    });
    expect(new Uint8Array(result).every((byte) => byte === 42)).toBe(true);
    expect(copy.name).toBe("real.apk");
  });

  it("rejects missing provider files without returning an uploadable file", async () => {
    const file = new NodeFile(["apk"], "missing.apk");
    vi.spyOn(file, "slice").mockImplementation(() => { throw new DOMException("missing", "NotFoundError"); });
    await expect(prepareUploadFile(file as unknown as File)).rejects.toThrow();
  });
});

describe("Upload transport", () => {
  it("does not treat HTTP status zero as a successful upload", async () => {
    class FailedXHR {
      status = 0;
      upload = {};
      onload?: () => void;
      open() {}
      setRequestHeader() {}
      send() { this.onload?.(); }
    }
    vi.stubGlobal("XMLHttpRequest", FailedXHR);
    try {
      await expect(uploadWithProgress("apks", "test.apk", new File(["apk"], "test.apk"), "test-token", vi.fn())).rejects.toThrow();
    } finally { vi.unstubAllGlobals(); }
  });
});