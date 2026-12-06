import { describe, expect, it } from "vitest";
import { appDetailsSchema, detailsMediaPaths } from "@/lib/app-details";

const id = "c2c45270-d638-4209-a6b9-9e0e9c36df88";
const input = { appId: id, description: "Nayi details", location: "Delhi", screenshotPaths: [`${id}/edit/photo.png`], videoPath: `${id}/edit/video.mp4` };
describe("App details edits", () => {
  it("keeps saved description and location", () => {
    const saved = appDetailsSchema.parse(input);
    expect(saved.description).toBe("Nayi details");
    expect(saved.location).toBe("Delhi");
  });
  it("puts video before screenshots", () => {
    expect(detailsMediaPaths(input)).toEqual([`${id}/edit/video.mp4`, `${id}/edit/photo.png`]);
  });
  it("allows removing video and all screenshots", () => {
    expect(detailsMediaPaths(appDetailsSchema.parse({ ...input, videoPath: null, screenshotPaths: [] }))).toEqual([]);
  });
  it("rejects references to another app's media", () => {
    expect(appDetailsSchema.safeParse({ ...input, videoPath: "another-app/video.mp4" }).success).toBe(false);
    expect(appDetailsSchema.safeParse({ ...input, screenshotPaths: [`${id}/../photo.png`] }).success).toBe(false);
  });
});