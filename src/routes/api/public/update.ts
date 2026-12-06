import { createFileRoute } from "@tanstack/react-router";

// Public, read-only: lets an installed app check for its latest approved version.
// GET /api/public/update?package=com.x.y            -> JSON with latest version
// GET /api/public/update?package=com.x.y&download=1 -> redirects to a 2-min APK link
const PACKAGE_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z][a-zA-Z0-9_]*)+$/;

async function sha256Hex(s: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export const Route = createFileRoute("/api/public/update")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const pkg = url.searchParams.get("package") ?? "";
        const headers = { "Access-Control-Allow-Origin": "*", "Cache-Control": "no-store" };
        if (!PACKAGE_RE.test(pkg) || pkg.length > 150) return Response.json({ error: "invalid package" }, { status: 400, headers });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: app } = await supabaseAdmin
          .from("apps").select("id, name, status, current_release_id").eq("package_name", pkg).maybeSingle();
        if (!app || app.status !== "approved" || !app.current_release_id) return Response.json({ error: "not found" }, { status: 404, headers });
        const { data: rel } = await supabaseAdmin
          .from("releases").select("id, version_name, version_code, size_bytes, apk_path, status").eq("id", app.current_release_id).maybeSingle();
        if (!rel || rel.status !== "approved") return Response.json({ error: "not found" }, { status: 404, headers });

        if (url.searchParams.get("download") === "1") {
          const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
          await supabaseAdmin.rpc("record_download", { _release_id: rel.id, _client_hash: await sha256Hex(`${ip}|${request.headers.get("user-agent") ?? ""}`) });
          const fileName = `${app.name}-${rel.version_name}`.replace(/[^a-zA-Z0-9._-]/g, "_") + ".apk";
          const { data: signed } = await supabaseAdmin.storage.from("apks").createSignedUrl(rel.apk_path, 120, { download: fileName });
          if (!signed) return Response.json({ error: "link failed" }, { status: 500, headers });
          return new Response(null, { status: 302, headers: { ...headers, Location: signed.signedUrl } });
        }

        return Response.json({
          package: pkg,
          versionName: rel.version_name,
          versionCode: rel.version_code,
          sizeBytes: rel.size_bytes,
          downloadUrl: `${url.origin}/api/public/update?package=${encodeURIComponent(pkg)}&download=1`,
          pageUrl: `${url.origin}/app/${app.id}`,
        }, { headers });
      },
    },
  },
});
