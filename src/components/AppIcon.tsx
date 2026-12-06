import { Package } from "lucide-react";
import { cn } from "@/lib/utils";

export function AppIcon({ url, name, className }: { url?: string | undefined; name: string; className?: string }) {
  return (
    <div className={cn("grid shrink-0 place-items-center overflow-hidden rounded-2xl bg-sage", className)}>
      {url ? (
        <img src={url} alt={`${name} icon`} className="size-full object-cover" loading="lazy" />
      ) : (
        <Package className="size-1/2 text-accent-foreground" aria-hidden />
      )}
    </div>
  );
}
