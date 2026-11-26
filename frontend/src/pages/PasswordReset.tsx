import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, KeyRound, MailCheck } from "lucide-react";
import PublicLayout from "@/components/kiosk/PublicLayout";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiError, apiPost } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { beginSession } from "@/lib/session";
import type { ForgotIn, Profile, ResetIn, VerifyEmailIn } from "@/lib/types";

const TXT = {
  en: {
    forgotTitle: "Forgot your password?", forgotSub: "Enter your account email. We'll send you a link to choose a new password.",
    email: "Email", send: "Send the link", sentTitle: "Check your email",
    sent: "If an account exists for this email, we've sent a link. It works for 1 hour and only once. Check your spam folder too.",
    back: "Back to log in", resetTitle: "Choose a new password", newPw: "New password", confirmPw: "Confirm new password",
    min: "At least 8 characters.", mismatch: "The two passwords don't match.", save: "Save and sign in",
    invalidTitle: "This link no longer works", invalid: "It has expired or was already used. Ask for a new one — it only takes a moment.",
    newLink: "Send a new link", noToken: "This page needs the link from your email.",
    attendant: "Attendants: ask the owner to set a new PIN in My kiosks.",
  },
  fr: {
    forgotTitle: "Mot de passe oublié ?", forgotSub: "Saisissez l'e-mail de votre compte. Nous vous enverrons un lien pour choisir un nouveau mot de passe.",
    email: "E-mail", send: "Envoyer le lien", sentTitle: "Consultez vos e-mails",
    sent: "Si un compte existe pour cet e-mail, nous avons envoyé un lien. Il est valable 1 heure et une seule fois. Pensez à vérifier les spams.",
    back: "Retour à la connexion", resetTitle: "Choisissez un nouveau mot de passe", newPw: "Nouveau mot de passe", confirmPw: "Confirmez le mot de passe",
    min: "Au moins 8 caractères.", mismatch: "Les deux mots de passe ne correspondent pas.", save: "Enregistrer et se connecter",
    invalidTitle: "Ce lien ne fonctionne plus", invalid: "Il a expiré ou a déjà été utilisé. Demandez-en un nouveau — c'est rapide.",
    newLink: "Envoyer un nouveau lien", noToken: "Cette page nécessite le lien reçu par e-mail.",
    attendant: "Employés : demandez au propriétaire de définir un nouveau PIN dans Mes kiosques.",
  },
};

export function ForgotPassword() {
  const { lang } = useI18n();
  const c = TXT[lang];
  const [email, setEmail] = useState("");
  const send = useMutation({ mutationFn: (b: ForgotIn) => apiPost<{ ok: boolean }>("/auth/forgot", b) });
  return (
    <PublicLayout>
      <Card className="mx-auto max-w-md p-6" data-testid="forgot-card">
        {send.isSuccess ? (
          <div data-testid="forgot-sent">
            <MailCheck className="size-8 text-cash" />
            <h1 className="mt-3 font-heading text-2xl font-bold">{c.sentTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{c.sent}</p>
            <Link to="/login" className={buttonVariants({ variant: "outline", className: "mt-5" })} data-testid="forgot-back-login-btn">{c.back}</Link>
          </div>
        ) : (
          <>
            <KeyRound className="size-8 text-primary" />
            <h1 className="mt-3 font-heading text-2xl font-bold">{c.forgotTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{c.forgotSub}</p>
            <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); send.mutate({ email: email.trim(), lang }); }}>
              <div className="space-y-1.5">
                <Label htmlFor="fp-email">{c.email}</Label>
                <Input id="fp-email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="forgot-email-input" />
              </div>
              {send.isError && <p className="text-sm text-destructive" data-testid="forgot-error">{errorDetail(send.error)}</p>}
              <Button type="submit" className="w-full" disabled={!email.includes("@") || send.isPending} data-testid="forgot-submit-btn">{c.send}</Button>
            </form>
            <p className="mt-4 text-xs text-muted-foreground">{c.attendant}</p>
            <Link to="/login" className="mt-3 block text-sm font-semibold text-primary hover:underline" data-testid="forgot-login-link">{c.back}</Link>
          </>
        )}
      </Card>
    </PublicLayout>
  );
}

export function ResetPassword() {
  const { lang } = useI18n();
  const c = TXT[lang];
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const reset = useMutation({
    mutationFn: (b: ResetIn) => apiPost<Profile>("/auth/reset", b),
    onSuccess: () => { beginSession(); navigate("/", { replace: true }); },
  });
  const invalid = !token || (reset.error instanceof ApiError && errorDetail(reset.error) === "RESET_LINK_INVALID");
  const mismatch = pw2.length > 0 && pw !== pw2;
  return (
    <PublicLayout>
      <Card className="mx-auto max-w-md p-6" data-testid="reset-card">
        {invalid ? (
          <div data-testid="reset-invalid">
            <h1 className="font-heading text-2xl font-bold">{c.invalidTitle}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{token ? c.invalid : c.noToken}</p>
            <Link to="/forgot-password" className={buttonVariants({ className: "mt-5" })} data-testid="reset-new-link-btn">{c.newLink}</Link>
          </div>
        ) : (
          <>
            <CheckCircle2 className="size-8 text-primary" />
            <h1 className="mt-3 font-heading text-2xl font-bold">{c.resetTitle}</h1>
            <form className="mt-5 space-y-3" onSubmit={(e) => { e.preventDefault(); if (pw.length >= 8 && pw === pw2) reset.mutate({ token, password: pw }); }}>
              <div className="space-y-1.5">
                <Label htmlFor="rp-pw">{c.newPw}</Label>
                <Input id="rp-pw" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} data-testid="reset-password-input" />
                <p className="text-xs text-muted-foreground">{c.min}</p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rp-pw2">{c.confirmPw}</Label>
                <Input id="rp-pw2" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} data-testid="reset-confirm-input" />
                {mismatch && <p className="text-xs text-destructive" data-testid="reset-mismatch">{c.mismatch}</p>}
              </div>
              {reset.isError && !invalid && <p className="text-sm text-destructive" data-testid="reset-error">{errorDetail(reset.error)}</p>}
              <Button type="submit" className="w-full" disabled={pw.length < 8 || pw !== pw2 || reset.isPending} data-testid="reset-submit-btn">{c.save}</Button>
            </form>
          </>
        )}
      </Card>
    </PublicLayout>
  );
}

export function VerifyEmail() {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const started = useRef(false);
  const [email, setEmail] = useState("");
  const [failedReq, setFailedReq] = useState(false);
  const resend = useMutation({ mutationFn: (b: ForgotIn) => apiPost<{ ok: boolean }>("/auth/verify-email/resend", b) });
  useEffect(() => {
    if (started.current || !token) return;
    started.current = true; // one-time token: send it once, even under StrictMode double effects
    apiPost<Profile>("/auth/verify-email", { token } satisfies VerifyEmailIn)
      .then(() => { beginSession(); navigate("/", { replace: true }); })
      .catch(() => setFailedReq(true));
  }, [token, navigate]);
  const failed = !token || failedReq;
  return (
    <PublicLayout>
      <Card className="mx-auto max-w-md p-6" data-testid="verify-email-card">
        {!failed ? (
          <p className="text-sm text-muted-foreground" data-testid="verify-email-pending">{fr ? "Confirmation en cours…" : "Confirming…"}</p>
        ) : resend.isSuccess ? (
          <p className="text-sm" data-testid="verify-email-resent">{fr ? "Si un compte non confirmé existe pour cet e-mail, un nouveau lien est parti." : "If an unconfirmed account exists for this email, a new link is on its way."}</p>
        ) : (
          <div data-testid="verify-email-invalid">
            <h1 className="font-heading text-2xl font-bold">{fr ? "Ce lien ne fonctionne plus" : "This link no longer works"}</h1>
            <p className="mt-2 text-sm text-muted-foreground">{fr ? "Il a expiré ou a déjà été utilisé. Si votre e-mail est déjà confirmé, connectez-vous simplement." : "It has expired or was already used. If your email is already confirmed, just log in."}</p>
            <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); resend.mutate({ email: email.trim(), lang }); }}>
              <Input type="email" placeholder="email@exemple.cm" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="verify-email-resend-input" />
              <Button type="submit" disabled={!email.includes("@") || resend.isPending} data-testid="verify-email-resend-btn">{fr ? "Nouveau lien" : "New link"}</Button>
            </form>
            <Link to="/login" className="mt-4 block text-sm font-semibold text-primary hover:underline" data-testid="verify-email-login-link">{fr ? "Se connecter" : "Log in"}</Link>
          </div>
        )}
      </Card>
    </PublicLayout>
  );
}
