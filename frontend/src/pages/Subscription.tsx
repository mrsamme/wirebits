import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CheckCircle2, Loader2, Smartphone, X } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet, apiPost } from "@/lib/api";
import { invalidateData, useMe } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDateTime } from "@/lib/format";
import type { CheckoutIn, CheckoutOut, Payment, PaymentConfig, Profile } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/kiosk/ui";

type Phase = "form" | "push" | "processing" | "pending" | "success" | "failed";

function MomoCheckout({ open, onClose, defaultPhone }: { open: boolean; onClose: () => void; defaultPhone: string }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [phase, setPhase] = useState<Phase>("form");
  const [network, setNetwork] = useState<CheckoutIn["network"]>("MTN");
  const [phone, setPhone] = useState(defaultPhone);
  const [pin, setPin] = useState("");
  const [paid, setPaid] = useState<Payment | null>(null);
  const cfg = useQuery({ queryKey: ["payconfig"], queryFn: () => apiGet<PaymentConfig>("/subscription/config"), staleTime: 60_000 });
  const mode = cfg.data?.mode ?? "simulated";
  const poll = useQuery({
    queryKey: ["payment", paid?.id],
    queryFn: () => apiGet<CheckoutOut>(`/subscription/payments/${paid?.id}`),
    enabled: phase === "pending" && !!paid,
    refetchInterval: 4000,
  });
  useEffect(() => {
    const r = poll.data;
    if (!r || phase !== "pending") return;
    if (r.payment.status === "successful") {
      qc.setQueryData(["me"], r.profile);
      qc.invalidateQueries({ queryKey: ["payments"] });
      invalidateData(qc);
      setPaid(r.payment);
      setPhase("success");
    } else if (r.payment.status === "failed") {
      qc.invalidateQueries({ queryKey: ["payments"] });
      setPhase("failed");
    }
  }, [poll.data, phase, qc]);

  const pay = useMutation({
    mutationFn: (body: CheckoutIn) => apiPost<CheckoutOut>("/subscription/checkout", body),
    onSuccess: (r) => {
      if (r.payment.status === "pending") {
        setPaid(r.payment);
        setPhase("pending");
        return;
      }
      qc.setQueryData(["me"], r.profile);
      qc.invalidateQueries({ queryKey: ["payments"] });
      invalidateData(qc);
      setPaid(r.payment);
      setPhase("success");
    },
    onError: (e) => { toast.error(errorDetail(e)); setPhase("form"); },
  });

  const reset = () => { setPhase("form"); setPin(""); setPaid(null); onClose(); };
  const confirm = () => {
    setPhase("processing");
    window.setTimeout(() => pay.mutate({ network, phone }), 1400);
  };
  const brand = network === "MTN" ? "bg-momo text-black" : "bg-orange-money text-white";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && phase !== "processing" && reset()}>
      <DialogContent className="sm:max-w-md" data-testid="momo-checkout-modal">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">{t("checkoutTitle")} <Badge variant="outline" className="font-mono text-[10px]" data-testid="checkout-mode-badge">{mode === "simulated" ? t("simulated") : cfg.data?.test_mode ? t("testModeBadge") : t("realMode")}</Badge></DialogTitle>
          <DialogDescription>{mode === "simulated" ? t("checkoutSub") : `${mode === "campay" ? "CamPay" : "Notch Pay"} · MTN MoMo / Orange Money`}</DialogDescription>
        </DialogHeader>

        {phase === "form" && (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>{t("payWith")}</Label>
              <div className="grid grid-cols-2 gap-2">
                {(["MTN", "Orange"] as const).map((n) => (
                  <button key={n} type="button" data-testid={`checkout-network-${n.toLowerCase()}`} onClick={() => setNetwork(n)}
                    className={cn("h-12 rounded-lg border font-semibold transition-colors duration-150",
                      network === n ? (n === "MTN" ? "border-momo bg-momo text-black" : "border-orange-money bg-orange-money text-white") : "border-border text-muted-foreground")}>
                    {n === "MTN" ? "MTN MoMo" : "Orange Money"}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <Label>{t("payerPhone")}</Label>
              <Input data-testid="checkout-phone-input" inputMode="tel" className="h-11 font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+237 6XX XX XX XX" />
            </div>
            <div className="flex items-center justify-between rounded-lg bg-muted/50 p-3 text-sm">
              <span>Wirebits Pro · 30 j</span><span className="font-mono font-bold">{fcfa(1500)}</span>
            </div>
            <Button className="h-12 w-full" disabled={phone.replace(/\D/g, "").length < 8} onClick={() => { if (mode === "simulated") setPhase("push"); else { setPhase("processing"); pay.mutate({ network, phone }); } }} data-testid="checkout-send-prompt-btn">
              {t("sendPrompt")}
            </Button>
          </div>
        )}

        {phase === "push" && (
          <div className="animate-rise space-y-4">
            <div className="mx-auto w-full max-w-xs rounded-3xl border-4 border-slate-700 bg-slate-950 p-4 shadow-2xl">
              <div className="flex items-center gap-2 text-xs text-slate-400"><Smartphone className="size-3.5" /> {network === "MTN" ? "MTN MoMo" : "Orange Money"} · USSD</div>
              <div className={cn("mt-3 rounded-lg px-3 py-1.5 text-xs font-bold", brand)}>{t("pushTitle")}</div>
              <p className="mt-3 text-sm text-slate-100">{t("pushBody")}</p>
              <Input data-testid="checkout-pin-input" type="password" inputMode="numeric" maxLength={5} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
                placeholder={t("pin")} className="mt-3 h-11 border-slate-700 bg-slate-900 text-center font-mono text-lg tracking-[0.5em] text-white" />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" onClick={() => setPhase("form")} data-testid="checkout-pin-cancel-btn"><X className="size-4" />{t("cancel")}</Button>
                <Button disabled={pin.length < 4} onClick={confirm} data-testid="checkout-pin-confirm-btn" className={brand}>{t("confirmPay")}</Button>
              </div>
            </div>
          </div>
        )}

        {phase === "processing" && (
          <div className="flex flex-col items-center gap-4 py-10" data-testid="checkout-processing">
            <div className="grid size-16 animate-pulse-ring place-items-center rounded-full bg-momo/20"><Loader2 className="size-8 animate-spin text-momo-ink" /></div>
            <p className="text-sm text-muted-foreground">{t("processing")}</p>
          </div>
        )}

        {phase === "pending" && paid && (
          <div className="animate-rise flex flex-col items-center gap-3 py-6 text-center" data-testid="checkout-pending">
            <div className="grid size-16 animate-pulse-ring place-items-center rounded-full bg-momo/20"><Smartphone className="size-8 text-momo-ink" /></div>
            <p className="text-lg font-semibold">{t("payPending")}</p>
            <p className="text-sm text-muted-foreground">{t("payPendingHint")}</p>
            {paid.ussd_code && <p className="rounded-lg border border-dashed border-border px-4 py-2 font-mono text-lg font-bold" data-testid="checkout-ussd-code">{paid.ussd_code}</p>}
            <p className="font-mono text-xs text-muted-foreground">{paid.reference} · {fcfa(paid.amount)}</p>
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          </div>
        )}

        {phase === "failed" && (
          <div className="animate-rise flex flex-col items-center gap-3 py-6 text-center" data-testid="checkout-failed">
            <X className="size-12 text-destructive" />
            <p className="text-lg font-semibold">{t("payFailed")}</p>
            <Button className="w-full" onClick={() => { setPaid(null); setPhase("form"); }} data-testid="checkout-retry-btn">{t("tryAgain")}</Button>
          </div>
        )}

        {phase === "success" && paid && (
          <div className="animate-rise flex flex-col items-center gap-3 py-6 text-center" data-testid="checkout-success">
            <CheckCircle2 className="size-14 text-cash" />
            <p className="text-lg font-semibold">{t("paySuccess")}</p>
            <p className="font-mono text-xs text-muted-foreground">{paid.reference} · {fcfa(paid.amount)}</p>
            <Button className="mt-2 w-full" onClick={reset} data-testid="checkout-done-btn">{t("done")}</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Feature({ k, ok = true }: { k: TKey; ok?: boolean }) {
  const { t } = useI18n();
  return (
    <li className={cn("flex items-center gap-2 text-sm", !ok && "text-muted-foreground")}>
      {ok ? <Check className="size-4 text-cash" /> : <X className="size-4" />}{t(k)}
    </li>
  );
}

export default function Subscription() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const me = useMe();
  const payments = useQuery({ queryKey: ["payments"], queryFn: () => apiGet<Payment[]>("/subscription/payments") });
  const [open, setOpen] = useState(false);
  const isPro = me.data?.subscription_status === "pro";

  const downgrade = useMutation({
    mutationFn: () => apiPost<Profile>("/subscription/cancel"),
    onSuccess: (p) => { qc.setQueryData(["me"], p); invalidateData(qc); },
    onError: (e) => toast.error(errorDetail(e)),
  });

  return (
    <>
      <PageHeader title={t("planTitle")} sub={t("planSub")}>
        <Badge variant="outline" className="h-8 px-3 font-mono" data-testid="current-plan-badge">
          {t("currentPlan")}: {isPro ? t("pro") : t("free")}
        </Badge>
      </PageHeader>

      <div className="grid gap-5 md:grid-cols-2">
        <Card className={cn("p-6", !isPro && "ring-2 ring-primary")} data-testid="plan-free-card">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("free")}</div>
          <div className="mt-2 font-mono text-4xl font-bold">0 <span className="text-base text-muted-foreground">FCFA {t("perMonth")}</span></div>
          <ul className="mt-6 space-y-2.5">
            <Feature k="freeF1" /><Feature k="freeF2" /><Feature k="freeF3" /><Feature k="freeF4" ok={false} />
          </ul>
          {isPro && (
            <Button variant="outline" className="mt-6 w-full" disabled={downgrade.isPending} onClick={() => downgrade.mutate()} data-testid="downgrade-btn">
              {t("downgrade")}
            </Button>
          )}
        </Card>

        <Card className={cn("relative overflow-hidden p-6", isPro && "ring-2 ring-momo")} data-testid="plan-pro-card">
          <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-momo/15 blur-3xl" />
          <div className="relative">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-momo-ink">{t("pro")}</div>
            <div className="mt-2 font-mono text-4xl font-bold">1 500 <span className="text-base text-muted-foreground">FCFA {t("perMonth")}</span></div>
            <ul className="mt-6 space-y-2.5">
              <Feature k="proF1" /><Feature k="proF2" /><Feature k="proF3" /><Feature k="proF4" />
            </ul>
            {isPro && me.data?.pro_until && (
              <p className="mt-5 text-sm text-muted-foreground" data-testid="pro-until">{t("activeUntil")} {fmtDateTime(me.data.pro_until, lang)}</p>
            )}
            <Button className="mt-6 h-12 w-full bg-momo text-black hover:bg-momo/90" onClick={() => setOpen(true)} data-testid="go-pro-btn">
              {isPro ? t("renew") : t("goPro")}
            </Button>
          </div>
        </Card>
      </div>

      <Card className="mt-6 p-5">
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("payments")}</div>
        <div className="mt-2 divide-y divide-border" data-testid="payment-history">
          {(payments.isError ? [] : payments.data ?? []).map((p) => (
            <div key={p.id} className="flex items-center justify-between py-3 text-sm" data-testid={`payment-row-${p.id}`}>
              <span className="font-mono text-xs">{p.reference} · {p.network} · {p.phone} {p.status !== "successful" && <span className={p.status === "failed" ? "text-destructive" : "text-momo-ink"}>· {p.status}</span>}</span>
              <span className="text-right"><span className="font-mono font-semibold">{fcfa(p.amount)}</span><span className="ml-3 text-xs text-muted-foreground">{fmtDateTime(p.created_at, lang)}</span></span>
            </div>
          ))}
          {payments.data && payments.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t("noPayments")}</p>}
        </div>
      </Card>

      {open && <MomoCheckout open={open} onClose={() => setOpen(false)} defaultPhone={me.data?.phone_number ?? ""} />}
    </>
  );
}
