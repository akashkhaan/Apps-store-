import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Media bucket is private; storage rules only allow signing files of approved apps (or any, for admins). */
export function useMediaUrls(paths: (string | null | undefined)[]) {
  const clean = paths.filter((p): p is string => !!p);
  return useQuery({
    queryKey: ["media", clean],
    enabled: clean.length > 0,
    staleTime: 50 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("app-media").createSignedUrls(clean, 3600);
      if (error) throw error;
      const map: Record<string, string> = {};
      data?.forEach((d) => {
        if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
      });
      return map;
    },
  });
}
