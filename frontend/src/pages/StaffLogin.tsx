import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { Delete } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { beginSession } from "@/lib/session";
import type { Profile, StaffLoginIn } from "@/lib/types";
import { cn } from "@/lib/utils";
import { LanguageToggle } from "@/components/kiosk/ui";
import WirebitsMark from "@/components/kiosk/WirebitsMark";

export default function StaffLogin() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [code, setCode] = useState(() => localStorage.getItem("wb_last_kiosk_code") ?? "");
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");

  const mut = useMutation({
    mutationFn: (body: StaffLoginIn) => apiPost<Profile>("/auth/staff-login", body),
    onSuccess: () => {
      localStorage.setItem("wb_last_kiosk_code", code.trim().toUpperCase());
      beginSession();
      navigate("/", { replace: true });
    },
    onError: (e) => { setErr(errorDetail(e)); setPin(""); },
  });

  const press = (d: string) => setPin((p) => (p.length < 6 ? p + d : p));
  const submit = () => { setErr(""); mut.mutate({ kiosk_code: code, pin }); };

  return (
    <div className="flex min-h-dvh flex-col bg-background p-6">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 font-heading text-lg font-bold"><WirebitsMark className="size-8" />Wirebits</span>
        <LanguageToggle />
      </div>
      <div className="mx-auto my-auto w-full max-w-sm animate-rise py-8">
        <h1 className="text-3xl font-semibold">{t("staffLogin")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("staffLoginSub")}</p>
        <form className="mt-8 space-y-5" data-testid="staff-login-form" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <div className="space-y-1.5">
            <Label>{t("kioskCode")}</Label>
            <Input data-testid="staff-kiosk-code-input" className="h-12 text-center font-mono text-lg uppercase tracking-widest" placeholder="K-XXXXXX"
              value={code} onChange={(e) => setCode(e.target.value)} required />
          </div>
          <div className="space-y-2">
            <Label>{t("pin")}</Label>
            <div className="flex justify-center gap-3" data-testid="staff-pin-dots">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <span key={i} className={cn("size-3.5 rounded-full border-2 transition-colors duration-150", i < pin.length ? "border-primary bg-primary" : "border-border", i >= 4 && i >= pin.length && "opacity-40")} />
              ))}
            </div>
            <input data-testid="staff-pin-input" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))} className="sr-only" aria-label={t("pin")} />
            <div className="grid grid-cols-3 gap-2 pt-2">
              {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
                <button key={d} type="button" onClick={() => press(d)} data-testid={`staff-key-${d}`}
                  className="h-14 rounded-xl border border-border bg-card font-mono text-xl font-semibold shadow-sm transition-[background-color,transform] duration-150 hover:bg-muted active:scale-95">{d}</button>
              ))}
              <button type="button" onClick={() => setPin("")} data-testid="staff-key-clear" className="h-14 rounded-xl text-sm text-muted-foreground hover:bg-muted">C</button>
              <button type="button" onClick={() => press("0")} data-testid="staff-key-0"
                className="h-14 rounded-xl border border-border bg-card font-mono text-xl font-semibold shadow-sm transition-[background-color,transform] duration-150 hover:bg-muted active:scale-95">0</button>
              <button type="button" onClick={() => setPin((p) => p.slice(0, -1))} data-testid="staff-key-back" aria-label="Delete" className="grid h-14 place-items-center rounded-xl text-muted-foreground hover:bg-muted"><Delete className="size-5" /></button>
            </div>
          </div>
          {err && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="staff-login-error">{err}</p>}
          <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={mut.isPending || pin.length < 4 || code.trim().length < 4} data-testid="staff-login-submit-btn">
            {mut.isPending ? "…" : t("signIn")}
          </Button>
        </form>
        <Link to="/login" className="mt-6 block text-center text-sm font-semibold text-primary hover:underline" data-testid="staff-to-owner-login-link">{t("ownerLoginLink")}</Link>
      </div>
    </div>
  );
}
