import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { Check, Loader2, Pencil, Undo2, Upload, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useIsAdmin, useSession } from "@/lib/auth";
import { useMediaUrls } from "@/lib/media";
import { CATEGORIES, PACKAGE_RE, formatCount, formatMB } from "@/lib/format";
import { reviewRelease, saveAppDetails, submitRelease } from "@/lib/store.functions";
import { prepareUploadFile, uploadWithProgress } from "@/lib/upload";
import { readApk } from "@/lib/apk";
import { AppIcon } from "@/components/AppIcon";
import { SiteHeader } from "@/components/SiteHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin — PixelGram Downloader" },
      { name: "description", content: "Private admin workspace." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Admin — PixelGram Downloader" },
      { property: "og:description", content: "Private admin workspace." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const { user, ready } = useSession();
  const { data: isAdmin, isLoading } = useIsAdmin(user?.id);
  if (!ready || isLoading) return <div className="grid min-h-[50vh] place-items-center"><Loader2 className="animate-spin text-primary" /></div>;
  if (!isAdmin || !user)
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-medium">Ye page sirf admin ke liye hai.</p>
        <Link to="/" className="mt-4 inline-block text-primary underline">Store par jaayein</Link>
      </div>
    );
  return (
    <>
      <SiteHeader />
    <div className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="text-2xl font-bold tracking-tight">Admin workspace</h1>
      <Tabs defaultValue="pending" className="mt-6">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="pending">Pending</TabsTrigger>
          <TabsTrigger value="approved">Approved</TabsTrigger>
          <TabsTrigger value="rejected">Rejected</TabsTrigger>
          <TabsTrigger value="upload">Upload</TabsTrigger>
          <TabsTrigger value="apps">Apps</TabsTrigger>
        </TabsList>
        <TabsContent value="pending"><ReleaseList status="pending" /></TabsContent>
        <TabsContent value="approved"><ReleaseList status="approved" /></TabsContent>
        <TabsContent value="rejected"><ReleaseList status="rejected" /></TabsContent>
        <TabsContent value="upload"><UploadForm /></TabsContent>
        <TabsContent value="apps"><AppsList /></TabsContent>
      </Tabs>
    </div>
    </>
  );
}

function ReleaseList({ status }: { status: "pending" | "approved" | "rejected" }) {
  const qc = useQueryClient();
  const review = useServerFn(reviewRelease);
  const [busy, setBusy] = useState<string | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["admin-releases", status],
    queryFn: async () => {
      const statuses = status === "rejected" ? ["rejected", "revoked"] : [status];
      const { data, error } = await supabase
        .from("releases")
        .select("id, version_name, version_code, size_bytes, status, created_at, app:apps!releases_app_id_fkey(id, name, package_name, icon_path, current_release_id, download_count, category)")
        .in("status", statuses)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const { data: urls } = useMediaUrls((data ?? []).map((r) => r.app?.icon_path));

  async function act(id: string, action: "approve" | "reject" | "revoke") {
    if (action !== "approve" && !confirm(action === "reject" ? "Is release ko reject karein? APK file delete ho jayegi." : "Is release ko store se hatayein? APK file delete ho jayegi.")) return;
    setBusy(id);
    try {
      await review({ data: { releaseId: id, action } });
      toast.success(action === "approve" ? "Approve ho gaya, ab store par live hai." : action === "reject" ? "Reject ho gaya." : "Store se hata diya.");
      qc.invalidateQueries({ queryKey: ["admin-releases"] });
      qc.invalidateQueries({ queryKey: ["public-apps"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (isLoading) return <Loader2 className="mx-auto mt-10 animate-spin text-primary" />;
  if (!data?.length) return <p className="mt-6 rounded-2xl border border-dashed bg-card p-8 text-center text-muted-foreground">Yahan koi release nahi hai.</p>;

  return (
    <ul className="mt-4 space-y-3">
      {data.map((r) => (
        <li key={r.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 shadow-card sm:flex-row sm:items-center">
          <AppIcon url={r.app?.icon_path ? urls?.[r.app.icon_path] : undefined} name={r.app?.name ?? ""} className="size-14" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{r.app?.name} <span className="font-normal text-muted-foreground">v{r.version_name} ({r.version_code})</span></p>
            <p className="truncate text-sm text-muted-foreground">{r.app?.package_name} · {formatMB(r.size_bytes)} · {r.app?.category}</p>
            <p className="text-xs text-muted-foreground">
              {new Date(r.created_at).toLocaleString()} {r.status === "approved" && r.app?.current_release_id === r.id ? `· Live · ${formatCount(r.app.download_count)} downloads` : r.status === "approved" ? "· Purana version" : ""}
              {r.status === "revoked" && " · Hataya gaya"}
            </p>
          </div>
          <div className="flex gap-2">
            {r.status === "pending" && (
              <>
                <Button size="sm" disabled={busy === r.id} onClick={() => act(r.id, "approve")}><Check /> Approve</Button>
                <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r.id, "reject")}><X /> Reject</Button>
              </>
            )}
            {r.status === "approved" && (
              <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => act(r.id, "revoke")}><Undo2 /> Hatayein</Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

async function sha256File(file: File) {
  if (file.size > 200 * 1024 * 1024) return null;
  const buf = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

const IMG_TYPES = ["image/png", "image/jpeg", "image/webp"];
const ext = (f: File) => (f.type === "image/png" ? "png" : f.type === "image/webp" ? "webp" : "jpg");

function UploadForm() {
  const qc = useQueryClient();
  const submit = useServerFn(submitRelease);
  const [existingId, setExistingId] = useState<string>("");
  const [apk, setApk] = useState<File | null>(null);
  const [icon, setIcon] = useState<File | null>(null);
  const [iconUrl, setIconUrl] = useState("");
  const [shots, setShots] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [fileError, setFileError] = useState("");
  const [progress, setProgress] = useState<number | null>(null);
  const [stage, setStage] = useState("");
  const [form, setForm] = useState({ name: "", packageName: "", developer: "", category: "Tools", description: "", versionName: "", versionCode: "" });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  useEffect(() => {
    if (!icon) { setIconUrl(""); return; }
    const url = URL.createObjectURL(icon);
    setIconUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [icon]);

  const { data: apps } = useQuery({
    queryKey: ["admin-apps"],
    queryFn: async () => (await supabase.from("apps").select("id, name, package_name, developer, category, description").order("name")).data ?? [],
  });

  function pickExisting(id: string) {
    setExistingId(id);
    const a = apps?.find((x) => x.id === id);
    if (a) setForm((f) => ({ ...f, name: a.name, packageName: a.package_name, developer: a.developer ?? "", category: a.category, description: a.description }));
  }

  async function pickFiles(input: HTMLInputElement, kind: "apk" | "icon" | "shots") {
    const files = Array.from(input.files ?? []).slice(0, kind === "shots" ? 8 : 1);
    setFileError("");
    if (kind === "apk") {
      setApk(null); setIcon(null);
      setForm((f) => ({ ...f, packageName: existingId ? f.packageName : "", versionName: "", versionCode: "" }));
    }
    else if (kind === "icon") setIcon(null);
    else setShots([]);
    if (!files.length) return;
    setPreparing(true);
    try {
      const prepared: File[] = [];
      for (const file of files) {
        if (kind === "apk" && (!file.name.toLowerCase().endsWith(".apk") || file.size > 500 * 1024 * 1024)) throw new Error("APK file .apk honi chahiye aur 500 MB se badi nahi honi chahiye.");
        if (kind !== "apk" && (!IMG_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024)) throw new Error("Images PNG, JPG ya WEBP honi chahiye aur har image 5 MB se badi nahi honi chahiye.");
        prepared.push(await prepareUploadFile(file));
      }
      if (kind === "apk") {
        const file = prepared[0];
        if (!file) return;
        setApk(file);
        const details = await readApk(file);
        const existing = apps?.find((a) => a.id === existingId);
        if (existing && existing.package_name !== details.packageName) {
          setApk(null);
          throw new Error(`Ye APK ${details.packageName} ki hai, selected app ${existing.package_name} ki nahi. Sahi app ya Nayi app chunein.`);
        }
        setForm((f) => ({ ...f, packageName: details.packageName, versionName: details.versionName, versionCode: details.versionCode }));
        if (!existingId) {
          setIcon(details.icon);
          if (!details.icon) setFileError("APK ka icon image mein nahi mila. Icon alag se chunein.");
        }
      }
      else if (kind === "icon") setIcon(prepared[0] ?? null);
      else setShots(prepared);
    } catch (error) {
      input.value = "";
      const message = error instanceof Error ? error.message : "File dobara chunein.";
      setFileError(message);
      toast.error(message);
    } finally {
      setPreparing(false);
    }
  }

  async function onSubmit(e: FormEvent): Promise<void> {
    e.preventDefault();
    if (preparing || progress !== null) return;
    const formElement = e.currentTarget as HTMLFormElement;
    if (!apk || !apk.name.toLowerCase().endsWith(".apk")) { toast.error("APK file chunein (.apk)."); return; }
    if (apk.size > 500 * 1024 * 1024) { toast.error("APK 500 MB se chhoti honi chahiye."); return; }
    if (!PACKAGE_RE.test(form.packageName.trim())) { toast.error("Package name galat hai (jaise com.example.app)."); return; }
    const vc = Number(form.versionCode);
    if (!Number.isInteger(vc) || vc <= 0) { toast.error("Version code ek positive number hona chahiye."); return; }
    if (!existingId && !icon) { toast.error("Icon zaroori hai."); return; }
    for (const f of [icon, ...shots].filter(Boolean) as File[]) {
      if (!IMG_TYPES.includes(f.type)) { toast.error("Images sirf PNG, JPG ya WEBP ho sakti hain."); return; }
      if (f.size > 5 * 1024 * 1024) { toast.error("Har image 5 MB se chhoti honi chahiye."); return; }
    }

    const appId = existingId || crypto.randomUUID();
    const releaseId = crypto.randomUUID();
    const apkPath = `${appId}/${releaseId}.apk`;
    const iconPath = !existingId && icon ? `${appId}/${releaseId}/icon.${ext(icon)}` : null;
    const shotPaths = !existingId ? shots.map((f, i) => `${appId}/${releaseId}/shot-${i}.${ext(f)}`) : [];

    try {
      setFileError("");
      setProgress(0);
      setStage("Login check ho raha hai…");
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new Error("Session khatam, dobara login karein.");
      setStage("Checksum ban raha hai…");
      const sha = await sha256File(apk);
      if (iconPath && icon) {
        setStage("Icon upload…");
        await uploadWithProgress("app-media", iconPath, icon, token, () => {});
      }
      for (let i = 0; i < shotPaths.length; i++) {
        setStage(`Screenshot ${i + 1}/${shotPaths.length} upload…`);
        const path = shotPaths[i];
        const file = shots[i];
        if (path && file) await uploadWithProgress("app-media", path, file, token, () => {});
      }
      setStage("APK upload…");
      await uploadWithProgress("apks", apkPath, apk, token, (p) => setProgress(p * 100));
      setStage("Server check kar raha hai…");
      await submit({
        data: {
          existingAppId: existingId || null, appId, releaseId, apkPath, iconPath, screenshotPaths: shotPaths,
          name: form.name, packageName: form.packageName.trim(), developer: form.developer.trim() || null,
          category: form.category, description: form.description, versionName: form.versionName, versionCode: vc, sha256: sha,
        },
      });
      toast.success("Upload ho gaya. Ab Pending list mein approve karein.");
      setApk(null); setIcon(null); setShots([]); setExistingId("");
      setForm({ name: "", packageName: "", developer: "", category: "Tools", description: "", versionName: "", versionCode: "" });
      formElement.reset();
      qc.invalidateQueries({ queryKey: ["admin-releases"] });
      qc.invalidateQueries({ queryKey: ["admin-apps"] });
    } catch (err) {
      // best-effort cleanup of objects this attempt created (server also cleans up on rejection)
      await supabase.storage.from("apks").remove([apkPath]);
      const media = [iconPath, ...shotPaths].filter(Boolean) as string[];
      if (media.length) await supabase.storage.from("app-media").remove(media);
      const message = err instanceof Error && ["NotFoundError", "NotReadableError", "SecurityError"].includes(err.name)
        ? "File ab padhi nahi ja sakti. Downloads folder se dobara chunein."
        : err instanceof Error ? err.message : "Upload nahi hua. Dobara try karein.";
      setFileError(message);
      toast.error(message);
    } finally {
      setProgress(null);
      setStage("");
    }
  }

  const uploading = progress !== null;

  return (
    <form onSubmit={onSubmit} className="mt-4 space-y-5 rounded-3xl border bg-card p-5 shadow-card">
      <fieldset disabled={uploading || preparing} className="min-w-0 space-y-5">
      <div className="space-y-1.5">
        <Label htmlFor="existing">Nayi app ya existing app ka update?</Label>
        <select id="existing" value={existingId} onChange={(e) => pickExisting(e.target.value)} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
          <option value="">Nayi app</option>
          {apps?.map((a) => <option key={a.id} value={a.id}>Update: {a.name} ({a.package_name})</option>)}
        </select>
      </div>
      <Field label={`APK file${apk ? ` — ${formatMB(apk.size)}` : ""}`}>
        <Input type="file" accept=".apk,application/vnd.android.package-archive" required onChange={(e) => void pickFiles(e.currentTarget, "apk")} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="App name"><Input required maxLength={80} value={form.name} onChange={set("name")} disabled={!!existingId} /></Field>
        <Field label="Package name"><Input required placeholder="com.example.app" value={form.packageName} onChange={set("packageName")} disabled={!!existingId} /></Field>
        <Field label="Developer (optional)"><Input maxLength={80} value={form.developer} onChange={set("developer")} disabled={!!existingId} /></Field>
        <Field label="Category">
          <select value={form.category} onChange={set("category")} disabled={!!existingId} className="h-10 w-full rounded-md border bg-background px-3 text-sm">
            {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Field>
        <Field label="Version name"><Input required placeholder="1.0.0" maxLength={40} value={form.versionName} onChange={set("versionName")} /></Field>
        <Field label="Version code"><Input required inputMode="numeric" placeholder="1" value={form.versionCode} onChange={set("versionCode")} /></Field>
      </div>
      {!existingId && (
        <Field label="Description"><Textarea rows={4} maxLength={5000} value={form.description} onChange={set("description")} /></Field>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        {!existingId && (
          <>
            <Field label="Icon (PNG/JPG/WEBP)">
              {iconUrl && <img src={iconUrl} alt="APK icon" className="size-16 rounded-lg border object-contain" />}
              {icon && <span className="block text-xs text-muted-foreground">{icon.name}</span>}
              <Input type="file" accept="image/png,image/jpeg,image/webp" required={!icon} onChange={(e) => void pickFiles(e.currentTarget, "icon")} />
            </Field>
            <Field label="Screenshots (optional, max 8)"><Input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => void pickFiles(e.currentTarget, "shots")} /></Field>
          </>
        )}
      </div>
      {existingId && <p className="text-sm text-muted-foreground">Update mein sirf naya APK aur version jaata hai. Version code purane se bada hona chahiye, aur APK usi package ka hona chahiye.</p>}
      </fieldset>
      {preparing && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> File aur APK details padh rahe hain…</p>}
      {fileError && <p role="alert" className="text-sm text-destructive">{fileError}</p>}
      {uploading && (
        <div aria-live="polite">
          <div className="mb-1 flex justify-between text-sm"><span>{stage}</span><span>{Math.round(progress ?? 0)}%</span></div>
          <Progress value={progress ?? 0} />
        </div>
      )}
      <Button type="submit" disabled={uploading || preparing} className="rounded-full px-8">
        {uploading ? <Loader2 className="animate-spin" /> : <Upload />} Upload (pending)
      </Button>
    </form>
  );
}

type EditableApp = {
  id: string;
  name: string;
  package_name: string;
  status: string;
  icon_path: string | null;
  description: string;
  location: string;
  video_path: string | null;
  screenshot_paths: string[];
  download_count: number;
};

function AppsList() {
  const [editing, setEditing] = useState<EditableApp | null>(null);
  const { data, isLoading } = useQuery({
    queryKey: ["admin-apps-edit"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("apps")
        .select("id, name, package_name, status, icon_path, description, location, video_path, screenshot_paths, download_count")
        .order("name");
      if (error) throw error;
      return data as EditableApp[];
    },
  });
  const { data: urls } = useMediaUrls((data ?? []).map((a) => a.icon_path));

  if (isLoading) return <Loader2 className="mx-auto mt-10 animate-spin text-primary" />;
  if (editing) return <EditForm app={editing} onDone={() => setEditing(null)} />;
  if (!data?.length) return <p className="mt-6 rounded-2xl border border-dashed bg-card p-8 text-center text-muted-foreground">Abhi koi app nahi hai.</p>;

  return (
    <ul className="mt-4 space-y-3">
      {data.map((a) => (
        <li key={a.id} className="flex items-center gap-3 rounded-2xl border bg-card p-4 shadow-card">
          <AppIcon url={a.icon_path ? urls?.[a.icon_path] : undefined} name={a.name} className="size-12" />
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{a.name}</p>
            <p className="truncate text-sm text-muted-foreground">
              {a.status === "approved" ? "Live" : a.status} · {formatCount(a.download_count)} downloads
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={() => setEditing(a)}><Pencil /> Edit</Button>
        </li>
      ))}
    </ul>
  );
}

const VIDEO_TYPES = ["video/mp4", "video/webm"];

function EditForm({ app, onDone }: { app: EditableApp; onDone: () => void }) {
  const qc = useQueryClient();
  const save = useServerFn(saveAppDetails);
  const [description, setDescription] = useState(app.description);
  const [location, setLocation] = useState(app.location);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [shotFiles, setShotFiles] = useState<File[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const { data: urls } = useMediaUrls([app.video_path, ...app.screenshot_paths]);

  async function pickMedia(input: HTMLInputElement, kind: "video" | "shots") {
    const files = Array.from(input.files ?? []).slice(0, kind === "shots" ? 8 : 1);
    setError("");
    if (kind === "video") setVideoFile(null);
    else setShotFiles([]);
    if (!files.length) return;
    setPreparing(true);
    try {
      const prepared: File[] = [];
      for (const file of files) {
        if (kind === "video" && (!VIDEO_TYPES.includes(file.type) || file.size > 100 * 1024 * 1024))
          throw new Error("Video MP4 ya WEBP honi chahiye aur 100 MB se badi nahi.");
        if (kind === "shots" && (!IMG_TYPES.includes(file.type) || file.size > 5 * 1024 * 1024))
          throw new Error("Photos PNG, JPG ya WEBP honi chahiye aur har photo 5 MB se badi nahi.");
        prepared.push(await prepareUploadFile(file));
      }
      if (kind === "video") { setVideoFile(prepared[0] ?? null); setRemoveVideo(false); }
      else setShotFiles(prepared);
    } catch (e) {
      input.value = "";
      const message = e instanceof Error ? e.message : "File dobara chunein.";
      setError(message);
      toast.error(message);
    } finally {
      setPreparing(false);
    }
  }

  async function onSave() {
    if (preparing || saving) return;
    setSaving(true);
    setError("");
    try {
      setStage("Login check ho raha hai…");
      const { data: s } = await supabase.auth.getSession();
      const token = s.session?.access_token;
      if (!token) throw new Error("Session khatam, dobara login karein.");

      let videoPath: string | null = app.video_path;
      if (removeVideo) videoPath = null;
      if (videoFile) {
        setStage("Video upload…");
        videoPath = `${app.id}/edit/${crypto.randomUUID()}-video.${videoFile.type === "video/webm" ? "webm" : "mp4"}`;
        await uploadWithProgress("app-media", videoPath, videoFile, token, () => {});
      }

      let screenshotPaths = app.screenshot_paths;
      if (shotFiles.length) {
        screenshotPaths = [];
        for (let i = 0; i < shotFiles.length; i++) {
          setStage(`Photo ${i + 1}/${shotFiles.length} upload…`);
          const file = shotFiles[i]!;
          const path = `${app.id}/edit/${crypto.randomUUID()}-shot-${i}.${ext(file)}`;
          await uploadWithProgress("app-media", path, file, token, () => {});
          screenshotPaths.push(path);
        }
      }

      setStage("Save ho raha hai…");
      await save({ data: { appId: app.id, description: description.trim(), location: location.trim(), screenshotPaths, videoPath } });
      toast.success("Badlav save ho gaye. App page par dikhne lagenge.");
      qc.invalidateQueries({ queryKey: ["admin-apps-edit"] });
      qc.invalidateQueries({ queryKey: ["public-apps"] });
      qc.invalidateQueries({ queryKey: ["public-app", app.id] });
      onDone();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Save nahi hua. Dobara try karein.";
      setError(message);
      toast.error(message);
    } finally {
      setSaving(false);
      setStage("");
    }
  }

  const busy = preparing || saving;

  return (
    <div className="mt-4 space-y-5 rounded-3xl border bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-bold">{app.name} — Edit</h2>
          <p className="truncate text-sm text-muted-foreground">{app.package_name}</p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" size="sm" onClick={onDone} disabled={busy}>Wapas</Button>
          <Button size="sm" onClick={() => void onSave()} disabled={busy}>
            {saving ? <Loader2 className="animate-spin" /> : <Check />} Save
          </Button>
        </div>
      </div>
      <fieldset disabled={busy} className="min-w-0 space-y-5">
        <Field label="Description">
          <Textarea rows={5} maxLength={5000} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <Field label="Location (optional)">
          <Input maxLength={300} placeholder="jaise Patna, Bihar" value={location} onChange={(e) => setLocation(e.target.value)} />
        </Field>
        <Field label="Video (optional, MP4/WEBM, 100 MB tak) — photos se pehle dikhega">
          {app.video_path && !removeVideo && !videoFile && urls?.[app.video_path] && (
            <video src={urls[app.video_path]} controls className="h-40 rounded-xl border" />
          )}
          {videoFile && <span className="block text-xs text-muted-foreground">Nayi video: {videoFile.name} ({formatMB(videoFile.size)})</span>}
          <div className="flex flex-wrap items-center gap-2">
            <Input type="file" accept="video/mp4,video/webm" onChange={(e) => void pickMedia(e.currentTarget, "video")} />
            {(app.video_path || videoFile) && !removeVideo && (
              <Button type="button" variant="outline" size="sm" onClick={() => { setRemoveVideo(true); setVideoFile(null); }}>Video hatayein</Button>
            )}
            {removeVideo && <span className="text-xs text-destructive">Video hat jayegi (Save dabane par)</span>}
          </div>
        </Field>
        <Field label="Screenshots (nayi chunoge to purani badal jayengi, max 8)">
          {!shotFiles.length && app.screenshot_paths.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {app.screenshot_paths.map((p) => urls?.[p] ? <img key={p} src={urls[p]} alt="screenshot" className="h-24 shrink-0 rounded-lg border object-cover" /> : null)}
            </div>
          )}
          {shotFiles.length > 0 && <span className="block text-xs text-muted-foreground">{shotFiles.length} nayi photos chuni gayi</span>}
          <Input type="file" multiple accept="image/png,image/jpeg,image/webp" onChange={(e) => void pickMedia(e.currentTarget, "shots")} />
        </Field>
      </fieldset>
      {preparing && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> File padh rahe hain…</p>}
      {saving && stage && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> {stage}</p>}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
    </label>
  );
}
