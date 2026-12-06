import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Sign in — PixelGram Downloader" },
      { name: "description", content: "PixelGram Downloader account mein sign in ya sign up karein." },
      { property: "og:title", content: "Sign in — PixelGram Downloader" },
      { property: "og:description", content: "PixelGram Downloader account mein sign in karein." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: AuthPage,
});

function friendly(msg: string) {
  if (/invalid login/i.test(msg)) return "Email ya password galat hai.";
  if (/email not confirmed/i.test(msg)) return "Pehle apni email confirm karein (inbox/spam check karein).";
  if (/already registered/i.test(msg)) return "Ye email pehle se registered hai. Sign in karein.";
  if (/password/i.test(msg) && /characters|weak|short/i.test(msg)) return "Password kam se kam 8 characters ka aur strong rakhein.";
  return msg;
}

function AuthPage() {
  const [mode, setMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const navigate = useNavigate();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setNotice(null);
    try {
      if (mode === "signin") {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        const { data: isAdmin } = await supabase.rpc("has_role", { _user_id: data.user.id, _role: "admin" });
        navigate({ to: isAdmin ? "/admin" : "/" });
      } else if (mode === "signup") {
        if (password.length < 8) throw new Error("Password kam se kam 8 characters ka rakhein.");
        const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: window.location.origin } });
        if (error) throw error;
        if (data.session) navigate({ to: "/" });
        else setNotice("Account ban gaya! Apni email mein confirmation link par click karein, phir sign in karein.");
      } else {
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/reset-password` });
        if (error) throw error;
        setNotice("Agar ye email registered hai, to password reset link bhej diya gaya hai.");
      }
    } catch (err) {
      toast.error(friendly((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[80vh] max-w-sm flex-col justify-center px-4 py-10">
      <div className="rounded-3xl border bg-card p-6 shadow-card">
        <h1 className="text-2xl font-bold tracking-tight">
          {mode === "signin" ? "Sign in" : mode === "signup" ? "Account banayein" : "Password reset"}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "forgot" ? "Email daalein, hum reset link bhejenge." : "Apps download karne ke liye login zaroori nahi hai."}
        </p>
        <form onSubmit={submit} className="mt-6 space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}
          {notice && <p className="rounded-xl bg-secondary p-3 text-sm text-secondary-foreground" role="status">{notice}</p>}
          <Button type="submit" className="w-full rounded-full" disabled={busy}>
            {busy && <Loader2 className="animate-spin" />}
            {mode === "signin" ? "Sign in" : mode === "signup" ? "Sign up" : "Reset link bhejein"}
          </Button>
        </form>
        <div className="mt-4 flex flex-col gap-1 text-center text-sm">
          {mode === "signin" ? (
            <>
              <button className="text-primary hover:underline" onClick={() => setMode("signup")}>Naya account banayein</button>
              <button className="text-muted-foreground hover:underline" onClick={() => setMode("forgot")}>Password bhool gaye?</button>
            </>
          ) : (
            <button className="text-primary hover:underline" onClick={() => setMode("signin")}>Sign in par wapas</button>
          )}
        </div>
      </div>
    </div>
  );
}
