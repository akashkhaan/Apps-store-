import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Check, MapPin, MoreVertical, Link as LinkIcon, Copy } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useMediaUrls } from "@/lib/media";
import { formatCount, formatMB } from "@/lib/format";
import { requestDownload } from "@/lib/store.functions";
import { AppIcon } from "@/components/AppIcon";
import { Button } from "@/components/ui/button";
import { downloadPercent } from "@/lib/download-progress";
import { Skeleton } from "@/components/ui/skeleton";
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuLabel, DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";

export const Route = createFileRoute("/app/$appId")({
  head: () => ({
    meta: [
      { title: "App details — PixelGram Downloader" },
      { name: "description", content: "App ki details dekhein aur APK download karein." },
      { property: "og:title", content: "App details — PixelGram Downloader" },
      { property: "og:description", content: "App ki details dekhein aur APK download karein." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AppDetail,
});

// Above this size we let the browser's own download manager handle it (no full in-memory buffering).
const IN_PAGE_LIMIT = 150 * 1024 * 1024;

function AppDetail() {
  const { appId } = Route.useParams();
  const qc = useQueryClient();
  const getLink = useServerFn(requestDownload);
  const { data, isLoading } = useQuery({
    queryKey: ["public-app", appId],
    queryFn: async () => {
      const { data: app, error } = await supabase.from("apps").select("*").eq("id", appId).maybeSingle();
      if (error) throw error;
      if (!app || !app.current_release_id) return null;
      const { data: rel } = await supabase
        .from("releases")
        .select("version_name, version_code, size_bytes, sha256, approved_at")
        .eq("id", app.current_release_id)
        .maybeSingle();
      return { app, rel };
    },
  });
  const { data: urls } = useMediaUrls([data?.app.icon_path, data?.app.video_path, ...(data?.app.screenshot_paths ?? [])]);
  const [state, setState] = useState<{ phase: "idle" | "preparing" | "downloading" | "done" | "browser"; loaded: number; total: number | null }>({
    phase: "idle",
    loaded: 0,
    total: null,
  });
  const abortRef = useRef<AbortController | null>(null);
  const [appUrl, setAppUrl] = useState("");
  useEffect(() => () => abortRef.current?.abort(), []);

  async function copyAppLink() {
    try {
      await navigator.clipboard.writeText(appUrl);
      toast.success("App ka link copy ho gaya.");
    } catch {
      toast.error("Link copy nahi hua. Link ko daba kar copy karein.");
    }
  }

  async function download() {
    if (!data?.rel) return;
    setState({ phase: "preparing", loaded: 0, total: null });
    try {
      const link = await getLink({ data: { appId } });
      qc.invalidateQueries({ queryKey: ["public-app", appId] });
      if (link.sizeBytes > IN_PAGE_LIMIT || typeof ReadableStream === "undefined") {
        window.location.href = link.url;
        setState({ phase: "browser", loaded: 0, total: null });
        toast.info("Download browser mein shuru ho gaya. Progress browser ke downloads mein dikhega.");
        return;
      }
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const res = await fetch(link.url, { signal: ctrl.signal });
      if (!res.ok || !res.body) throw new Error("Download fail hua.");
      const lenHeader = res.headers.get("content-length");
      const headerSize = lenHeader ? Number(lenHeader) : 0;
      const total = headerSize > 0 ? headerSize : link.sizeBytes > 0 ? link.sizeBytes : null;
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      setState({ phase: "downloading", loaded: 0, total });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        loaded += value.byteLength;
        setState({ phase: "downloading", loaded, total });
      }
      if (total && loaded !== total) throw new Error("Download poora nahi hua. Dobara koshish karein.");
      const blob = new Blob(chunks, { type: "application/vnd.android.package-archive" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = link.fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      setState({ phase: "done", loaded, total });
    } catch (e) {
      if ((e as Error).name === "AbortError") {
        setState({ phase: "idle", loaded: 0, total: null });
        return;
      }
      toast.error((e as Error).message || "Download fail hua.");
      setState({ phase: "idle", loaded: 0, total: null });
    }
  }

  if (isLoading)
    return (
      <div className="mx-auto max-w-4xl space-y-4 px-4 py-10">
        <Skeleton className="h-28 rounded-3xl" />
        <Skeleton className="h-40 rounded-3xl" />
      </div>
    );

  if (!data)
    return (
      <div className="mx-auto max-w-md px-4 py-20 text-center">
        <p className="font-medium">Ye app available nahi hai.</p>
        <Link to="/" className="mt-4 inline-block text-primary underline">Store par wapas</Link>
      </div>
    );

  const { app, rel } = data;
  const pct = downloadPercent(state.loaded, state.total, state.phase === "done");
  const active = state.phase === "preparing" || state.phase === "downloading";

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:py-10">
      <div className="flex items-center justify-between">
        <Link to="/" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Store
        </Link>
        <DropdownMenu onOpenChange={(open) => { if (open) setAppUrl(`${window.location.origin}/app/${encodeURIComponent(appId)}`); }}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full" aria-label="App ka link" title="App ka link">
              <MoreVertical />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
            <DropdownMenuLabel className="flex items-center gap-2"><LinkIcon className="size-4" />App ka link</DropdownMenuLabel>
            <p className="select-all break-all px-2 py-2 text-xs text-muted-foreground">{appUrl}</p>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => { void copyAppLink(); }}><Copy />Link copy karein</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="mt-5 flex items-center gap-4">
        <div className="relative grid size-20 shrink-0 place-items-center sm:size-24">
          {active && (
            <svg viewBox="0 0 80 80" className="absolute inset-0 size-full text-primary" aria-hidden="true">
              <circle cx="40" cy="40" r="37" fill="none" stroke="currentColor" strokeWidth="2" className="text-secondary" />
              <circle cx="40" cy="40" r="37" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
                pathLength="100" strokeDasharray={`${pct === null ? 25 : pct} 100`}
                className="origin-center animate-spin motion-reduce:animate-none" />
            </svg>
          )}
          <AppIcon url={app.icon_path ? urls?.[app.icon_path] : undefined} name={app.name} className="size-12 rounded-xl sm:size-16" />
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="break-words text-2xl font-bold sm:text-3xl">{app.name}</h1>
          {active ? (
            <p className="mt-1 text-sm font-medium" role={state.phase === "downloading" ? "progressbar" : "status"} aria-label="Download" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined} aria-live="polite">
              {state.phase === "preparing" ? "Tayyar ho raha hai…" : pct !== null ? `${pct}% · ${formatMB(state.total ?? 0)}` : `${formatMB(state.loaded)}`}
            </p>
          ) : <p className="break-words text-sm text-primary">{app.developer || "Developer ka naam nahi diya gaya"}</p>}
          {app.location && (
            <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground"><MapPin className="size-3.5 shrink-0" />{app.location}</p>
          )}
        </div>
      </div>
          <dl className="mt-5 grid grid-cols-3 gap-2 border-y py-3 text-center text-sm">
            <div><dt className="text-muted-foreground">Version</dt><dd className="font-semibold">{rel?.version_name ?? "—"}</dd></div>
            <div><dt className="text-muted-foreground">Size</dt><dd className="font-semibold">{rel ? formatMB(rel.size_bytes) : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Downloads</dt><dd className="font-semibold">{formatCount(app.download_count)}</dd></div>
          </dl>

      <div className="mt-6">
        {active ? (
          <div aria-live="polite">
            {state.phase === "downloading" && <Button variant="outline" className="w-full rounded-full sm:w-auto sm:px-10" onClick={() => abortRef.current?.abort()}>Cancel</Button>}
          </div>
        ) : (
          <Button size="lg" className="w-full rounded-full sm:w-auto sm:px-10" disabled={!rel} onClick={download}>
            <Download />
            Download
          </Button>
        )}
        {state.phase === "done" && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-primary"><Check className="size-4" />100% · Download poora</p>}
      </div>

      {(app.video_path || app.screenshot_paths.length > 0) && (
        <div className="mt-6 flex gap-3 overflow-x-auto pb-2">
          {app.video_path && urls?.[app.video_path] && (
            <video key={app.video_path} src={urls[app.video_path]} controls preload="metadata" className="h-72 shrink-0 rounded-2xl border" />
          )}
          {app.screenshot_paths.map((p) =>
            urls?.[p] ? <img key={p} src={urls[p]} alt={`${app.name} screenshot`} className="h-72 shrink-0 rounded-2xl border object-cover" /> : null,
          )}
        </div>
      )}

      <section className="mt-6">
        <h2 className="text-lg font-semibold">Is app ke baare mein</h2>
        <p className="mt-2 whitespace-pre-line text-muted-foreground">{app.description || "Description nahi di gayi."}</p>
        <p className="mt-4 text-sm text-muted-foreground">Category: {app.category}</p>
        {rel?.sha256 && <p className="mt-1 break-all text-xs text-muted-foreground">SHA-256: {rel.sha256}</p>}
      </section>
    </div>
  );
}
