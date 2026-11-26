import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, MailCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { beginSession } from "@/lib/session";
import type { ForgotIn, LoginIn, Profile, SignupIn, TwoFactorChallenge, VerificationSent } from "@/lib/types";
import TwoFactorStep from "@/components/kiosk/TwoFactorStep";
import { LanguageToggle } from "@/components/kiosk/ui";
import WirebitsMark from "@/components/kiosk/WirebitsMark";

const EMPTY: SignupIn = { email: "", password: "", business_name: "", operator_name: "", phone_number: "", city_region: "" };

export default function Auth({ mode }: { mode: "login" | "signup" }) {
  const { t, lang } = useI18n();
  const navigate = useNavigate();
  const [challenge, setChallenge] = useState<TwoFactorChallenge | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [unverified, setUnverified] = useState(false);
  const resend = useMutation({
    mutationFn: (b: ForgotIn) => apiPost<{ ok: boolean }>("/auth/verify-email/resend", b),
    onSuccess: () => { setUnverified(false); setSentTo(form.email); },
  });
  const [form, setForm] = useState<SignupIn>(EMPTY);
  const [err, setErr] = useState("");
  const set = (k: keyof SignupIn) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  const mut = useMutation({
    mutationFn: (): Promise<Profile | TwoFactorChallenge | VerificationSent> =>
      mode === "login"
        ? apiPost<Profile | TwoFactorChallenge>("/auth/login", { email: form.email, password: form.password, lang } satisfies LoginIn)
        : apiPost<VerificationSent>(`/auth/signup?lang=${lang}`, form),
    onSuccess: (r) => {
      if ("two_factor" in r) {
        setChallenge(r);
        return;
      }
      if ("verification_sent" in r) {
        setSentTo(r.email);
        return;
      }
      done();
    },
    onError: (e) => {
      const d = errorDetail(e);
      if (d === "EMAIL_NOT_VERIFIED") setUnverified(true);
      else setErr(d);
    },
  });

  function done() {
    beginSession();
    navigate("/", { replace: true });
  }

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setUnverified(false);
    mut.mutate();
  };
  const p = mode === "login" ? "login" : "signup";

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <section className="relative hidden overflow-hidden border-r border-border bg-panel p-12 lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-24 top-1/3 size-[28rem] rounded-full bg-momo/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-0 size-[22rem] rounded-full bg-orange-money/10 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <WirebitsMark className="size-10" />
          <span className="font-heading text-xl font-bold">Wirebits</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <div className="mb-5 flex gap-2">
            <span className="rounded bg-momo px-2 py-1 text-xs font-bold text-black">MTN MoMo</span>
            <span className="rounded bg-orange-money px-2 py-1 text-xs font-bold text-white">Orange Money</span>
            <span className="rounded bg-eneo px-2 py-1 text-xs font-bold text-white">ENEO</span>
            <span className="rounded bg-camwater px-2 py-1 text-xs font-bold text-white">Camwater</span>
          </div>
          <h1 className="text-5xl font-bold leading-[1.05]">{t("heroTitle")}</h1>
          <p className="mt-5 text-lg text-muted-foreground">{t("heroBody")}</p>
          <ul className="mt-8 space-y-3">
            {(["heroP1", "heroP2", "heroP3"] as const).map((k) => (
              <li key={k} className="flex items-center gap-3 text-sm"><CheckCircle2 className="size-5 text-cash" />{t(k)}</li>
            ))}
          </ul>
          <div className="mt-10 rounded-xl border border-border bg-elevated/70 p-5 font-mono text-sm backdrop-blur">
            <div className="flex justify-between text-muted-foreground"><span>Fonds de roulement</span><span>Douala · Akwa</span></div>
            <div className="mt-2 text-3xl font-bold">1 395 500 <span className="text-base text-muted-foreground">FCFA</span></div>
          </div>
        </div>
      </section>

      <section className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-2 font-heading text-lg font-bold lg:invisible"><WirebitsMark className="size-8" />Wirebits</span>
          <LanguageToggle />
        </div>
        <div className="mx-auto my-auto w-full max-w-md animate-rise py-10">
          {sentTo ? (
            <div data-testid="verify-sent">
              <MailCheck className="size-8 text-cash" />
              <h2 className="mt-3 text-3xl font-semibold">{lang === "fr" ? "Confirmez votre e-mail" : "Confirm your email"}</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {lang === "fr" ? "Nous avons envoyé un lien de confirmation à " : "We sent a confirmation link to "}<b>{sentTo}</b>.
                {lang === "fr" ? " Ouvrez-le pour activer votre compte (valable 24 h). Pensez aux spams." : " Open it to activate your account (valid 24 h). Check your spam folder too."}
              </p>
              <div className="mt-5 flex flex-wrap gap-3">
                <Button variant="outline" disabled={resend.isPending} onClick={() => resend.mutate({ email: sentTo, lang })} data-testid="verify-resend-btn">{lang === "fr" ? "Renvoyer le lien" : "Send the link again"}</Button>
                <Link to="/login" onClick={() => setSentTo(null)} className="self-center text-sm font-semibold text-primary hover:underline" data-testid="verify-login-link">{t("signIn")}</Link>
              </div>
            </div>
          ) : challenge ? (
            <TwoFactorStep challenge={challenge} onDone={done} onRestart={() => { setChallenge(null); setForm({ ...form, password: "" }); }} />
          ) : (
          <>
          <h2 className="text-3xl font-semibold">{mode === "login" ? t("loginTitle") : t("signupTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{mode === "login" ? t("loginSub") : t("signupSub")}</p>
          <form onSubmit={submit} className="mt-8 space-y-4" data-testid={`${p}-form`}>
            {mode === "signup" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>{t("businessName")}</Label>
                  <Input data-testid="signup-business-input" value={form.business_name} onChange={set("business_name")} placeholder="Kiosque Bonapriso" required />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("operatorName")}</Label>
                  <Input data-testid="signup-operator-input" value={form.operator_name} onChange={set("operator_name")} required />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("phone")}</Label>
                  <Input data-testid="signup-phone-input" inputMode="tel" value={form.phone_number} onChange={set("phone_number")} placeholder="+237 6XX XX XX XX" required />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label>{t("cityRegion")}</Label>
                  <Input data-testid="signup-city-input" value={form.city_region} onChange={set("city_region")} placeholder="Yaoundé, Centre" required />
                </div>
              </div>
            )}
            <div className="space-y-1.5">
              <Label>{t("email")}</Label>
              <Input data-testid={`${p}-email-input`} type="email" autoComplete="email" value={form.email} onChange={set("email")} required />
            </div>
            <div className="space-y-1.5">
              <Label>{t("password")}</Label>
              <Input data-testid={`${p}-password-input`} type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={mode === "signup" ? 8 : 1} value={form.password} onChange={set("password")} required />
            </div>
            {err && <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive" data-testid={`${p}-error`}>{err}</p>}
            {unverified && (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900" data-testid="login-unverified">
                {lang === "fr" ? "Confirmez d'abord votre adresse e-mail avec le lien reçu." : "Please confirm your email address with the link we sent first."}{" "}
                <button type="button" className="font-semibold underline" disabled={resend.isPending} onClick={() => resend.mutate({ email: form.email, lang })} data-testid="login-resend-verify-btn">
                  {lang === "fr" ? "Renvoyer le lien" : "Send the link again"}
                </button>
              </div>
            )}
            <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={mut.isPending} data-testid={`${p}-submit-btn`}>
              {mut.isPending ? "…" : mode === "login" ? t("signIn") : t("createAccount")}
            </Button>
          </form>
          {mode === "login" && (
            <Link to="/forgot-password" className="mt-3 inline-block text-sm font-semibold text-primary hover:underline" data-testid="login-forgot-link">{t("forgotPw")}</Link>
          )}
          <p className="mt-6 text-sm text-muted-foreground">
            {mode === "login" ? t("noAccount") : t("haveAccount")}{" "}
            <Link to={mode === "login" ? "/signup" : "/login"} className="font-semibold text-primary hover:underline" data-testid={`${p}-switch-link`}>
              {mode === "login" ? t("createAccount") : t("signIn")}
            </Link>
          </p>
          <div className="mt-4 flex gap-4 text-xs text-muted-foreground">
            <Link to="/about" className="hover:text-foreground hover:underline" data-testid="auth-about-link">{t("navAbout")}</Link>
            <Link to="/help" className="hover:text-foreground hover:underline" data-testid="auth-help-link">{t("navHelp")}</Link>
          </div>
          {mode === "login" && (
            <Link to="/staff-login" className="mt-4 block rounded-lg border border-border bg-card p-3 text-center text-sm font-semibold text-primary transition-colors duration-150 hover:border-primary/50" data-testid="login-staff-link">
              {t("staffLoginLink")}
            </Link>
          )}
          {mode === "login" && (
            <button
              type="button"
              data-testid="login-demo-fill-btn"
              onClick={() => setForm({ ...form, email: "demo@kioskflow.cm", password: "Demo1234!" })}
              className="mt-6 w-full rounded-lg border border-dashed border-border p-3 text-left font-mono text-xs text-muted-foreground transition-colors duration-150 hover:border-primary/60"
            >
              {t("demoHint")}: demo@kioskflow.cm / Demo1234!
            </button>
          )}
          </>
          )}
        </div>
      </section>
    </div>
  );
}
