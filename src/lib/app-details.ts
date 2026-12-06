import { z } from "zod";

export const appDetailsSchema = z.object({
  appId: z.string().uuid(),
  description: z.string().trim().max(5000),
  location: z.string().trim().max(300),
  screenshotPaths: z.array(z.string().max(300)).max(8),
  videoPath: z.string().max(300).nullable(),
}).superRefine((data, ctx) => {
  const prefix = `${data.appId}/`;
  const valid = (path: string, suffix: RegExp) => path.startsWith(prefix) && !path.includes("..") && !path.includes("\\") && suffix.test(path);
  if (data.screenshotPaths.some((path) => !valid(path, /\.(png|jpe?g|webp)$/i))) {
    ctx.addIssue({ code: "custom", message: "Galat screenshot path." });
  }
  if (data.videoPath && !valid(data.videoPath, /\.(mp4|webm)$/i)) {
    ctx.addIssue({ code: "custom", message: "Galat video path." });
  }
});

export type AppDetailsInput = z.infer<typeof appDetailsSchema>;

export function detailsMediaPaths(data: Pick<AppDetailsInput, "videoPath" | "screenshotPaths">): string[] {
  return [...(data.videoPath ? [data.videoPath] : []), ...data.screenshotPaths];
}