import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { appDetailsSchema, detailsMediaPaths } from "@/lib/app-details";

const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;
const MAX_APK = 500 * 1024 * 1024;

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function assertAdmin(supabase: any, userId: string) {
  const { data, error } = await supabase.rpc("has_role", { _user_id: userId, _role: "admin" });
  if (error || data !== true) throw new Error("Sirf admin ye kaam kar sakta hai.");
}

/**
 * Public: issues a short-lived (2 min) signed link for the CURRENT approved release only.
 * Counting event = a download link was issued; deduplicated per client per release per day.
 * This is not an install count.
 */
export const requestDownload = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ appId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: app } = await supabaseAdmin
      .from("apps")
      .select("id, name, package_name, status, current_release_id")
      .eq("id", data.appId)
      .maybeSingle();
    if (!app || app.status !== "approved" || !app.current_release_id) throw new Error("Ye app abhi available nahi hai.");
    const { data: rel } = await supabaseAdmin
      .from("releases")
      .select("id, apk_path, status, version_name, size_bytes")
      .eq("id", app.current_release_id)
      .maybeSingle();
    if (!rel || rel.status !== "approved") throw new Error("Ye version abhi available nahi hai.");

    const ip = getRequestHeader("cf-connecting-ip") || getRequestHeader("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    const ua = getRequestHeader("user-agent") || "";
    const clientHash = await sha256Hex(`${ip}|${ua}`);
    await supabaseAdmin.rpc("record_download", { _release_id: rel.id, _client_hash: clientHash });

    const safeName = `${app.name}-${rel.version_name}`.replace(/[^a-zA-Z0-9._-]/g, "_") + ".apk";
    const { data: signed, error } = await supabaseAdmin.storage.from("apks").createSignedUrl(rel.apk_path, 120, { download: safeName });
    if (error || !signed) throw new Error("Download link nahi ban paya, dobara try karein.");
    return { url: signed.signedUrl, fileName: safeName, sizeBytes: rel.size_bytes };
  });

const submitSchema = z.object({
  existingAppId: z.string().uuid().nullable(),
  appId: z.string().uuid(),
  releaseId: z.string().uuid(),
  apkPath: z.string().min(1).max(300),
  iconPath: z.string().max(300).nullable(),
  screenshotPaths: z.array(z.string().max(300)).max(8),
  name: z.string().trim().min(1).max(80),
  packageName: z.string().trim().regex(PACKAGE_RE).max(150),
  developer: z.string().trim().max(80).nullable(),
  category: z.string().trim().min(1).max(40),
  description: z.string().trim().max(5000),
  versionName: z.string().trim().min(1).max(40),
  versionCode: z.number().int().positive().max(2_100_000_000),
  sha256: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
});

/** Admin: verifies the uploaded file server-side, then records a PENDING release. */
export const submitRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => submitSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const appId = data.existingAppId ?? data.appId;

    // Paths must live under this app/release (immutable, release-specific).
    if (data.apkPath !== `${appId}/${data.releaseId}.apk`) throw new Error("Galat file path.");
    const mediaPrefix = `${appId}/${data.releaseId}/`;
    for (const p of [data.iconPath, ...data.screenshotPaths]) {
      if (p && (!p.startsWith(mediaPrefix) || !/\.(png|jpe?g|webp)$/i.test(p))) throw new Error("Galat image path.");
    }

    const cleanup = async () => {
      await supabaseAdmin.storage.from("apks").remove([data.apkPath]);
      const media = [data.iconPath, ...data.screenshotPaths].filter(Boolean) as string[];
      if (media.length) await supabaseAdmin.storage.from("app-media").remove(media);
    };

    try {
      // Verify APK content: ZIP header + AndroidManifest.xml entry in the central directory.
      const { data: signed } = await supabaseAdmin.storage.from("apks").createSignedUrl(data.apkPath, 60);
      if (!signed) throw new Error("APK file nahi mili.");
      const head = await fetch(signed.signedUrl, { headers: { Range: "bytes=0-3" } });
      const total = Number(head.headers.get("content-range")?.split("/")[1] ?? 0);
      const magic = new Uint8Array(await head.arrayBuffer());
      if (!(magic[0] === 0x50 && magic[1] === 0x4b && magic[2] === 0x03 && magic[3] === 0x04)) throw new Error("Ye valid APK file nahi hai.");
      if (!total || total > MAX_APK) throw new Error("APK size galat hai.");
      const tailStart = Math.max(0, total - 256 * 1024);
      const tail = await fetch(signed.signedUrl, { headers: { Range: `bytes=${tailStart}-${total - 1}` } });
      const tailText = new TextDecoder("latin1").decode(await tail.arrayBuffer());
      if (!tailText.includes("AndroidManifest.xml")) throw new Error("APK mein AndroidManifest.xml nahi mila.");

      let isNew = !data.existingAppId;
      if (!isNew) {
        const { data: app } = await supabaseAdmin.from("apps").select("id, package_name").eq("id", appId).maybeSingle();
        if (!app) throw new Error("App nahi mili.");
        if (app.package_name !== data.packageName) throw new Error("Package name purani app se match nahi karta.");
        const { data: top } = await supabaseAdmin
          .from("releases").select("version_code").eq("app_id", appId).order("version_code", { ascending: false }).limit(1);
        if (top?.[0] && data.versionCode <= top[0].version_code) throw new Error(`Version code ${top[0].version_code} se bada hona chahiye.`);
      } else {
        const { data: dup } = await supabaseAdmin
          .from("apps").select("id, status, current_release_id, download_count, icon_path, screenshot_paths")
          .eq("package_name", data.packageName).maybeSingle();
        if (!data.iconPath) throw new Error("Nayi app ke liye icon zaroori hai.");
        let carriedCount = 0;
        if (dup) {
          const { data: live } = await supabaseAdmin
            .from("releases").select("id").eq("app_id", dup.id).in("status", ["approved", "pending"]).limit(1);
          if (live?.length) throw new Error("Is package name ki app pehle se hai. Update ke liye 'Existing app' chunein.");
          // App was removed (all releases rejected/revoked): replace the old record, keep its download count.
          carriedCount = Number(dup.download_count) || 0;
          const { data: oldRels } = await supabaseAdmin.from("releases").select("id, apk_path").eq("app_id", dup.id);
          const relIds = (oldRels ?? []).map((r) => r.id);
          await supabaseAdmin.from("apps").update({ current_release_id: null }).eq("id", dup.id);
          if (relIds.length) await supabaseAdmin.from("download_events").delete().in("release_id", relIds);
          await supabaseAdmin.from("app_events").delete().eq("app_id", dup.id);
          await supabaseAdmin.from("releases").delete().eq("app_id", dup.id);
          const { error: delErr } = await supabaseAdmin.from("apps").delete().eq("id", dup.id);
          if (delErr) throw new Error("Purani hataayi gayi app saaf nahi ho payi.");
          const oldApks = (oldRels ?? []).map((r) => r.apk_path);
          if (oldApks.length) await supabaseAdmin.storage.from("apks").remove(oldApks);
          const oldMedia = [dup.icon_path, ...(dup.screenshot_paths ?? [])].filter(Boolean) as string[];
          if (oldMedia.length) await supabaseAdmin.storage.from("app-media").remove(oldMedia);
        }
        const { error } = await supabaseAdmin.from("apps").insert({
          id: appId, name: data.name, package_name: data.packageName, developer: data.developer || null,
          category: data.category, description: data.description, icon_path: data.iconPath,
          screenshot_paths: data.screenshotPaths, status: "pending", created_by: context.userId,
          download_count: carriedCount,
        });
        if (error) throw new Error("App save nahi hui.");
      }

      const { error: relErr } = await supabaseAdmin.from("releases").insert({
        id: data.releaseId, app_id: appId, version_name: data.versionName, version_code: data.versionCode,
        apk_path: data.apkPath, size_bytes: total, sha256: data.sha256, status: "pending", uploaded_by: context.userId,
      });
      if (relErr) {
        if (isNew) await supabaseAdmin.from("apps").delete().eq("id", appId);
        throw new Error("Release save nahi hui.");
      }
      await supabaseAdmin.from("app_events").insert({ app_id: appId, release_id: data.releaseId, action: "uploaded", actor: context.userId });
      return { ok: true, sizeBytes: total };
    } catch (e) {
      await cleanup();
      throw e;
    }
  });

/** Admin: approve / reject / revoke a release. */
export const saveAppDetails = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => appDetailsSchema.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { data: app, error: readError } = await context.supabase.from("apps").select("id").eq("id", data.appId).maybeSingle();
    if (readError || !app) throw new Error("App nahi mili.");
    // Authorize before importing the privileged client; verify every referenced object exists.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (const path of detailsMediaPaths(data)) {
      const { data: info, error } = await supabaseAdmin.storage.from("app-media").info(path);
      if (error || !info) throw new Error("Photo ya video nahi mili. Dobara chunein.");
      const video = path === data.videoPath;
      const size = Number(info.size);
      const type = info.contentType;
      if (!Number.isFinite(size) || size <= 0 || size > (video ? 100 : 5) * 1024 * 1024 ||
        !(video ? ["video/mp4", "video/webm"] : ["image/png", "image/jpeg", "image/webp"]).includes(type ?? "")) {
        throw new Error(video ? "Video MP4/WEBM aur 100 MB tak honi chahiye." : "Photo PNG/JPG/WEBP aur 5 MB tak honi chahiye.");
      }
    }
    const { error } = await supabaseAdmin.from("apps").update({
      description: data.description, location: data.location,
      screenshot_paths: data.screenshotPaths, video_path: data.videoPath,
      updated_at: new Date().toISOString(),
    }).eq("id", data.appId);
    if (error) throw new Error("Badlav save nahi hue. Dobara try karein.");
    await supabaseAdmin.from("app_events").insert({ app_id: data.appId, action: "details_edited", actor: context.userId });
    return { ok: true };
  });

/** Admin: approve / reject / revoke a release. */
export const reviewRelease = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z.object({ releaseId: z.string().uuid(), action: z.enum(["approve", "reject", "revoke"]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: rel } = await supabaseAdmin.from("releases").select("*").eq("id", data.releaseId).maybeSingle();
    if (!rel) throw new Error("Release nahi mili.");

    if (data.action === "approve") {
      if (rel.status !== "pending") throw new Error("Sirf pending release approve ho sakti hai.");
      await supabaseAdmin.from("releases").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", rel.id);
      await supabaseAdmin.from("apps").update({ status: "approved", current_release_id: rel.id }).eq("id", rel.app_id);
    } else {
      if (data.action === "reject" && rel.status !== "pending") throw new Error("Sirf pending release reject ho sakti hai.");
      if (data.action === "revoke" && rel.status !== "approved") throw new Error("Sirf approved release hatayi ja sakti hai.");
      await supabaseAdmin.from("releases").update({ status: data.action === "reject" ? "rejected" : "revoked" }).eq("id", rel.id);
      await supabaseAdmin.storage.from("apks").remove([rel.apk_path]);
      // Fall back to the newest remaining approved release, else hide the app.
      const { data: prev } = await supabaseAdmin
        .from("releases").select("id").eq("app_id", rel.app_id).eq("status", "approved")
        .order("version_code", { ascending: false }).limit(1);
      if (prev?.[0]) {
        await supabaseAdmin.from("apps").update({ current_release_id: prev[0].id, status: "approved" }).eq("id", rel.app_id);
      } else {
        await supabaseAdmin.from("apps").update({ current_release_id: null, status: "rejected" }).eq("id", rel.app_id);
      }
    }
    await supabaseAdmin.from("app_events").insert({ app_id: rel.app_id, release_id: rel.id, action: data.action, actor: context.userId });
    return { ok: true };
  });
