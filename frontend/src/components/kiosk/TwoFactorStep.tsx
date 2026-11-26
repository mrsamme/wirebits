import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { Profile, TwoFactorChallenge, TwoFactorResendIn, TwoFactorVerifyIn } from "@/lib/types";

export default function TwoFactorStep({ challenge, onDone, onRestart }: { challenge: TwoFactorChallenge; onDone: () => void; onRestart: () => void }) {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const verify = useMutation({
    mutationFn: (b: TwoFactorVerifyIn) => apiPost<Profile>("/auth/login/verify", b),
    onSuccess: onDone,
    onError: (e) => {
      const d = errorDetail(e);
      if (d === "CODE_EXPIRED") {
        toast.error(fr ? "Code expiré ou trop d'essais — reconnectez-vous" : "Code expired or too many tries — please log in again");
        onRestart();
      } else setErr(fr ? "Code incorrect" : "Wrong code");
    },
  });
  const resend = useMutation({
    mutationFn: (b: TwoFactorResendIn) => apiPost<{ ok: boolean }>("/auth/login/resend", b),
    onSuccess: () => toast.success(fr ? "Nouveau code envoyé" : "New code sent"),
    onError: (e) => {
      const d = errorDetail(e);
      if (d === "CODE_EXPIRED") onRestart();
      else toast.error(d);
    },
  });
  return (
    <div data-testid="two-factor-step">
      <ShieldCheck className="size-8 text-primary" />
      <h2 className="mt-3 text-3xl font-semibold">{fr ? "Vérification en deux étapes" : "Two-step sign-in"}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {fr ? "Nous avons envoyé un code à 6 chiffres à " : "We sent a 6-digit code to "}<b data-testid="two-factor-email-hint">{challenge.email_hint}</b>.
        {fr ? " Il est valable 10 minutes." : " It works for 10 minutes."}
      </p>
      <form className="mt-6 space-y-4" onSubmit={(e) => { e.preventDefault(); setErr(""); verify.mutate({ challenge_id: challenge.challenge_id, code }); }}>
        <div className="space-y-1.5">
          <Label htmlFor="tf-code">{fr ? "Code" : "Code"}</Label>
          <Input id="tf-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} autoFocus value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="h-14 text-center font-mono text-2xl tracking-[0.5em]" data-testid="two-factor-code-input" />
        </div>
        {err && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid="two-factor-error">{err}</p>}
        <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={code.length !== 6 || verify.isPending} data-testid="two-factor-submit-btn">
          {fr ? "Confirmer" : "Confirm"}
        </Button>
      </form>
      <div className="mt-4 flex flex-wrap gap-4 text-sm">
        <button type="button" className="font-semibold text-primary hover:underline disabled:opacity-50" disabled={resend.isPending}
          onClick={() => resend.mutate({ challenge_id: challenge.challenge_id })} data-testid="two-factor-resend-btn">
          {fr ? "Renvoyer le code" : "Send a new code"}
        </button>
        <button type="button" className="text-muted-foreground hover:underline" onClick={onRestart} data-testid="two-factor-back-btn">
          {fr ? "Retour" : "Back"}
        </button>
      </div>
    </div>
  );
}
