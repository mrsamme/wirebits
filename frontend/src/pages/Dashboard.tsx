import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownToLine, ArrowUpFromLine, CalendarCheck, Receipt, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fcfa, fmtDateTime } from "@/lib/format";
import type { Dashboard as DashboardData, Transaction } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FLOAT_ACCENT, Money, NetworkBadge, ProviderBadge } from "@/components/kiosk/ui";
import { useQuickLog } from "@/components/kiosk/quick";
import WeeklyChart from "@/components/kiosk/WeeklyChart";

export function TxRow({ tx }: { tx: Transaction }) {
  const { t, lang } = useI18n();
  const out = tx.transaction_type === "Withdrawal";
  return (
    <div className="flex items-center gap-3 py-3" data-testid={`tx-row-${tx.id}`}>
      <div className={cn("grid size-9 shrink-0 place-items-center rounded-lg", out ? "bg-orange-money/15 text-orange-money" : tx.transaction_type === "Bill_Pay" ? "bg-eneo/15 text-eneo" : "bg-cash/15 text-cash")}>
        {out ? <ArrowUpFromLine className="size-4" /> : tx.transaction_type === "Bill_Pay" ? <Receipt className="size-4" /> : <ArrowDownToLine className="size-4" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5 text-sm font-medium">
          {t(tx.transaction_type)} <NetworkBadge network={tx.network} /> <ProviderBadge provider={tx.provider} />
        </div>
        <div className="truncate font-mono text-xs text-muted-foreground">{tx.customer_phone || tx.reference_code} · {fmtDateTime(tx.created_at, lang)}{tx.recorded_by ? ` · ${tx.recorded_by}` : ""}</div>
      </div>
      <div className="shrink-0 text-right">
        <div className="whitespace-nowrap font-mono text-sm font-bold">{fcfa(tx.amount)}</div>
        <div className="font-mono text-xs text-cash">+{fcfa(tx.commission_earned)}</div>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { t } = useI18n();
  const quick = useQuickLog();
  const { data, isError } = useQuery({ queryKey: ["dashboard"], queryFn: () => apiGet<DashboardData>("/dashboard") });
  const d = isError ? undefined : data;
  const total = d?.total_working_capital ?? 0;

  return (
    <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
      {d && d.low_floats.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 sm:flex-row sm:items-center md:col-span-12" data-testid="low-float-alert">
          <AlertTriangle className="size-5 shrink-0 text-destructive" />
          <div className="flex-1 text-sm">
            <span className="font-semibold text-destructive">{t("lowFloat")}: </span>
            {d.low_floats.map((ft) => {
              const f = d.floats.find((x) => x.float_type === ft);
              return (
                <span key={ft} className="mr-3 inline-block" data-testid={`low-float-${ft.toLowerCase()}`}>
                  {t(ft)} <span className="font-mono">({fcfa(f?.current_balance ?? 0)} &lt; {fcfa(d.float_alerts[ft] ?? 0)})</span>
                </span>
              );
            })}
          </div>
          <Link to="/float" className={cn(buttonVariants({ variant: "outline", size: "sm" }), "border-destructive/40 text-destructive")} data-testid="low-float-refill-link">{t("refillNow")}</Link>
        </div>
      )}
      {/* hero */}
      <Card className="relative overflow-hidden border-border bg-elevated p-6 md:col-span-12 lg:col-span-8" data-testid="working-capital-card">
        <div className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-momo/10 blur-3xl" />
        <div className="relative">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("totalCapital")}</div>
          <div className="mt-2 text-4xl sm:text-5xl"><Money value={total} testId="total-working-capital" /></div>
          <p className="mt-1 text-xs text-muted-foreground">{t("capitalSub")}</p>
          <div className="mt-6 flex h-2.5 overflow-hidden rounded-full bg-muted">
            {d?.floats.map((f) => (
              <div key={f.float_type} className={cn(FLOAT_ACCENT[f.float_type].bar, "transition-[width] duration-500")} style={{ width: total ? `${(f.current_balance / total) * 100}%` : "0%" }} />
            ))}
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
            {(d?.floats ?? []).map((f) => (
              <Link to="/float" key={f.float_type} className={cn("rounded-lg border bg-background/40 p-3 transition-colors duration-150 hover:border-foreground/30", d?.low_floats.includes(f.float_type) ? "border-destructive/40" : "border-border")} data-testid={`dash-float-${f.float_type.toLowerCase()}`}>
                <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className={cn("size-2 rounded-full", FLOAT_ACCENT[f.float_type].dot)} />{t(f.float_type)}</div>
                <div className="mt-1 text-lg"><Money value={f.current_balance} /></div>
              </Link>
            ))}
            {!d && <div className="text-sm text-muted-foreground sm:col-span-3">—</div>}
          </div>
        </div>
      </Card>

      {/* quick actions */}
      <Card className="flex flex-col gap-3 p-6 md:col-span-12 lg:col-span-4">
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("quickActions")}</div>
        <button type="button" data-testid="log-deposit-btn" onClick={() => quick("Deposit")} className="group flex items-center gap-3 rounded-xl border border-cash/30 bg-cash/10 p-4 text-left transition-[background-color,transform] duration-150 hover:bg-cash/20 active:scale-[0.98]">
          <ArrowDownToLine className="size-6 text-cash" /><span className="font-semibold">{t("logDeposit")}</span>
        </button>
        <button type="button" data-testid="log-cashout-btn" onClick={() => quick("Withdrawal")} className="flex items-center gap-3 rounded-xl border border-orange-money/30 bg-orange-money/10 p-4 text-left transition-[background-color,transform] duration-150 hover:bg-orange-money/20 active:scale-[0.98]">
          <ArrowUpFromLine className="size-6 text-orange-money" /><span className="font-semibold">{t("logCashOut")}</span>
        </button>
        <button type="button" data-testid="pay-bill-btn" onClick={() => quick("Bill_Pay")} className="flex items-center gap-3 rounded-xl border border-eneo/30 bg-eneo/10 p-4 text-left transition-[background-color,transform] duration-150 hover:bg-eneo/20 active:scale-[0.98]">
          <Receipt className="size-6 text-eneo" /><span className="font-semibold">{t("payBill")}</span>
        </button>
      </Card>

      {/* today */}
      <Card className="p-6 md:col-span-6 lg:col-span-4">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("todayCommission")}</div>
          <TrendingUp className="size-4 text-cash" />
        </div>
        <Badge className="mt-3 h-auto bg-cash/15 px-3 py-1.5 text-2xl text-cash" data-testid="today-commission-badge">
          +{fcfa(d?.today_commission ?? 0)}
        </Badge>
        <div className="mt-5 grid grid-cols-2 gap-3 text-sm">
          <div><div className="text-xs text-muted-foreground">{t("todayTx")}</div><div className="font-mono text-xl font-bold" data-testid="today-tx-count">{d?.today_tx_count ?? 0}</div></div>
          <div><div className="text-xs text-muted-foreground">{t("todayVolume")}</div><div className="text-base"><Money value={d?.today_volume ?? 0} /></div></div>
        </div>
        <div className="mt-5 border-t border-border pt-4">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>{t("monthUsage")}</span>
            <span className="font-mono" data-testid="month-usage">{d ? `${d.month_tx_count} / ${d.month_limit ?? "∞"}` : "—"}</span>
          </div>
          {d?.month_limit ? (
            <>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                <div className={cn("h-full transition-[width] duration-500", d.month_tx_count >= d.month_limit ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(100, (d.month_tx_count / d.month_limit) * 100)}%` }} />
              </div>
              <Link to="/subscription" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline" data-testid="dash-upgrade-link">{t("upgrade")} →</Link>
            </>
          ) : d ? <div className="mt-2 text-xs font-semibold text-momo-ink">{t("unlimited")}</div> : null}
        </div>
      </Card>

      <Card className="p-6 md:col-span-6 lg:col-span-4">
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("closeDay")}</div>
        <CalendarCheck className="mt-4 size-10 text-primary" />
        <p className="mt-3 text-sm text-muted-foreground">{t("eodSub")}</p>
        <Link to="/closing" className={cn(buttonVariants({ variant: "outline" }), "mt-5 w-full")} data-testid="dash-closing-link">{t("closeDay")}</Link>
      </Card>

      {/* feed */}
      <Card className="p-6 md:col-span-12 lg:col-span-4">
        <div className="flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("recentFeed")}</div>
          <Link to="/ledger" className="text-xs font-semibold text-primary hover:underline" data-testid="dash-view-all-link">{t("viewAll")}</Link>
        </div>
        <div className="mt-2 divide-y divide-border" data-testid="recent-feed">
          {(d?.recent ?? []).slice(0, 6).map((tx) => <TxRow key={tx.id} tx={tx} />)}
          {d && d.recent.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t("noTx")}</p>}
        </div>
      </Card>

      <WeeklyChart />
    </div>
  );
}
