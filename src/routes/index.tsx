import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Search, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useMediaUrls } from "@/lib/media";
import { CATEGORIES, formatCount } from "@/lib/format";
import { AppIcon } from "@/components/AppIcon";
import { SiteHeader } from "@/components/SiteHeader";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "PixelGram Downloader — Android apps download karein" },
      { name: "description", content: "Admin-approved Android APK apps search karein aur bina login download karein." },
      { property: "og:title", content: "PixelGram Downloader — Android APK Store" },
      { property: "og:description", content: "Admin-approved Android apps, bina login download." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: StorePage,
});

function StorePage() {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const { data: apps, isLoading, error } = useQuery({
    queryKey: ["public-apps"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("apps")
        .select("id, name, package_name, developer, category, icon_path, download_count")
        .order("download_count", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const { data: urls } = useMediaUrls((apps ?? []).map((a) => a.icon_path));

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (apps ?? []).filter(
      (a) =>
        (!cat || a.category === cat) &&
        (!s || a.name.toLowerCase().includes(s) || a.package_name.toLowerCase().includes(s) || a.category.toLowerCase().includes(s)),
    );
  }, [apps, q, cat]);

  const usedCats = CATEGORIES.filter((c) => apps?.some((a) => a.category === c));

  return (
    <>
      <SiteHeader />
    <div className="mx-auto max-w-6xl px-4 pb-16">
      <section className="py-6 sm:py-8">
        <div className="relative max-w-xl">
          <Search className="absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="App name, package ya category search karein"
            aria-label="Search apps"
            className="h-12 rounded-full bg-card pl-12 shadow-card"
          />
        </div>
        {usedCats.length > 0 && (
          <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
            {[null, ...usedCats].map((c) => (
              <button
                key={c ?? "all"}
                onClick={() => setCat(c)}
                className={cn(
                  "shrink-0 rounded-full border px-4 py-1.5 text-sm transition-colors",
                  cat === c ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-secondary",
                )}
              >
                {c ?? "All"}
              </button>
            ))}
          </div>
        )}
      </section>

      {error ? (
        <p className="rounded-2xl border bg-card p-6 text-center text-destructive">Apps load nahi hui. Page refresh karein.</p>
      ) : isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-24 rounded-2xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-3xl border border-dashed bg-card p-10 text-center">
          <p className="font-medium">{apps?.length ? "Koi app match nahi hui." : "Abhi store mein koi app nahi hai."}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {apps?.length ? "Dusra naam ya category try karein." : "Admin ke approve karne ke baad apps yahan dikhengi."}
          </p>
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((a) => (
            <li key={a.id}>
              <Link
                to="/app/$appId"
                params={{ appId: a.id }}
                className="flex items-center gap-4 rounded-2xl border bg-card p-4 shadow-card transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <AppIcon url={a.icon_path ? urls?.[a.icon_path] : undefined} name={a.name} className="size-16" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">{a.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{a.developer || a.package_name}</p>
                  <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="rounded-full bg-secondary px-2 py-0.5 text-secondary-foreground">{a.category}</span>
                    <span className="flex items-center gap-1">
                      <Download className="size-3" /> {formatCount(a.download_count)}
                    </span>
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
    </>
  );
}
