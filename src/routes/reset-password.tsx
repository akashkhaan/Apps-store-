import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/reset-password")({
  head: () => ({
    meta: [
      { title: "Naya password — PixelGram Downloader" },
      { name: "description", content: "Apna naya password set karein." },
      { property: "og:title", content: "Naya password — PixelGram Downloader" },
      { property: "og:description", content: "Apna naya password set karein." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPage,
});

function friendly(msg: string) {
  if (/different from the old/i.test(msg)) return "Naya password purane se alag hona chahiye.";
  if (/weak|pwned|known|easy/i.test(msg)) return "Ye password bahut common hai. Koi strong password rakhein (letters, numbers, symbol).";
  if (/at least|characters/i.test(msg)) return "Password kam se kam 8 characters ka rakhein.";
  if (/session|jwt|expired|missing/i.test(msg)) return "Reset link expire ho gaya. Dobara 'Password bhool gaye?' se naya link mangwayein.";
  return msg;
}

function ResetPage() {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"checking" | "ready" | "invalid">("checking");
  const navigate = useNavigate();

  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const query = new URLSearchParams(window.location.search);
    if (hash.get("error") || query.get("error")) {
      setStatus("invalid");
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session && (event === "PASSWORD_RECOVERY" || event === "SIGNED_IN" || event === "INITIAL_SESSION")) setStatus("ready");
    });
    // Link tokens are processed asynchronously; wait for a session before allowing save.
    const t = setTimeout(async () => {
      const { data: s } = await supabase.auth.getSession();
      setStatus((cur) => (cur === "checking" ? (s.session ? "ready" : "invalid") : cur));
    }, 2500);
    return () => {
      data.subscription.unsubscribe();
      clearTimeout(t);
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password.length < 8) {
      toast.error("Password kam se kam 8 characters ka rakhein.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      toast.error(friendly(error.message));
      return;
    }
    toast.success("Password badal gaya.");
    const { data: u } = await supabase.auth.getUser();
    const { data: isAdmin } = u.user ? await supabase.rpc("has_role", { _user_id: u.user.id, _role: "admin" }) : { data: false };
    navigate({ to: isAdmin ? "/admin" : "/" });
  }

  return (
    <div className="mx-auto flex min-h-[70vh] max-w-sm flex-col justify-center px-4">
      <div className="space-y-4 rounded-3xl border bg-card p-6 shadow-card">
        <h1 className="text-2xl font-bold">Naya password</h1>
        {status === "checking" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Link check ho raha hai…</p>
        )}
        {status === "invalid" && (
          <div className="space-y-3">
            <p className="text-sm text-destructive">Ye link expire ho gaya ya pehle use ho chuka hai. Naya link mangwayein aur sabse naya email hi kholein.</p>
            <Button className="w-full rounded-full" onClick={() => navigate({ to: "/auth" })}>Naya link mangwayein</Button>
          </div>
        )}
        {status === "ready" && (
          <form onSubmit={submit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pw">Password</Label>
              <Input id="pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <Button type="submit" className="w-full rounded-full" disabled={busy}>Save</Button>
          </form>
        )}
      </div>
    </div>
  );
}
