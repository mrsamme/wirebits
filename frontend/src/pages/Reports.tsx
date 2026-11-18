import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AlertTriangle, ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { useI18n, type TKey } from "@/lib/i18n";
import { fcfa, fmtDate } from "@/lib/format";
import type { MonthlyReport } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Money, PageHeader } from "@/components/kiosk/ui";

function shiftMonth(m: string, delta: number): string {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

const NET_COLORS: Record<string, string> = { MTN: "bg-momo", Orange: "bg-orange-money", Other: "bg-slate-500" };
const TYPE_KEYS: TKey[] = ["Deposit", "Withdrawal", "Airtime", "Data", "Bill_Pay"];

export default function Reports() {
  const { t, lang } = useI18n();
  const [month, setMonth] = useState<string | null>(null);
  const { data, isError } = useQuery({
    queryKey: ["reports", month ?? "current"],
    queryFn: () => apiGet<MonthlyReport>(`/reports/monthly${month ? `?month=${month}` : ""}`),
  });
  const r = isError ? undefined : data;
  const latest = useQuery({ queryKey: ["reports", "current"], queryFn: () => apiGet<MonthlyReport>("/reports/monthly") });
  const current = r?.month ?? month;
  const [cy, cm] = (current ?? "2000-01").split("-").map(Number);
  const title = current ? new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" }).format(new Date(cy, cm - 1, 15)) : "—";
  const isLatest = !month || (latest.data !== undefined && month >= latest.data.month);
  const dayFmt = (d: string) => String(Number(d.slice(8, 10)));
  const comTotal = r?.commission ?? 0;

  return (
    <>
      <PageHeader title={t("reportTitle")} sub={t("reportSub")}>
        <div className="flex items-center gap-1 rounded-lg border border-border bg-card p-1">
          <Button variant="ghost" size="icon-sm" aria-label={t("prevMonth")} data-testid="report-prev-month-btn" disabled={!current}
            onClick={() => current && setMonth(shiftMonth(current, -1))}><ChevronLeft className="size-4" /></Button>
          <span className="min-w-36 text-center text-sm font-semibold capitalize" data-testid="report-month-label">{title}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t("nextMonth")} data-testid="report-next-month-btn" disabled={!current || isLatest}
            onClick={() => current && setMonth(shiftMonth(current, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </PageHeader>

      <div className="grid gap-5 md:grid-cols-12">
        <Card className="relative overflow-hidden bg-elevated p-6 md:col-span-12 lg:col-span-5" data-testid="report-net-profit-card">
          <div className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-cash/10 blur-3xl" />
          <div className="relative">
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("netProfit")}</div>
            <div className={cn("mt-2 text-4xl", (r?.net_profit ?? 0) < 0 ? "text-destructive" : "text-cash")}>
              <Money value={r?.net_profit ?? 0} testId="report-net-profit" />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">{t("netFormula")}</p>
            <dl className="mt-5 space-y-2 font-mono text-sm">
              <div className="flex justify-between"><dt className="text-muted-foreground">{t("commissions")}</dt><dd className="text-cash" data-testid="report-commission">+{fcfa(r?.commission ?? 0)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">{t("billFees")}</dt><dd className="text-cash">+{fcfa(r?.bill_fees ?? 0)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">{t("shortages")}</dt><dd className="text-destructive" data-testid="report-shortages">−{fcfa(r?.shortage_total ?? 0)}</dd></div>
              <div className="flex justify-between"><dt className="text-muted-foreground">{t("surpluses")}</dt><dd className="text-cash">+{fcfa(r?.surplus_total ?? 0)}</dd></div>
            </dl>
          </div>
        </Card>

        <div className="grid grid-cols-2 gap-3 md:col-span-12 lg:col-span-7">
          {[
            { k: "count" as TKey, v: <span className="font-mono text-2xl font-bold" data-testid="report-tx-count">{r?.tx_count ?? 0}</span> },
            { k: "volume" as TKey, v: <Money value={r?.volume ?? 0} className="text-xl" /> },
            { k: "closingsDone" as TKey, v: <span className="font-mono text-2xl font-bold">{r?.closings ?? 0}</span> },
            { k: "shortageDays" as TKey, v: <span className={cn("font-mono text-2xl font-bold", (r?.shortage_days ?? 0) > 0 && "text-destructive")}>{r?.shortage_days ?? 0}</span> },
          ].map((x) => (
            <Card key={x.k} className="p-5">
              <div className="text-xs uppercase tracking-wider text-muted-foreground">{t(x.k)}</div>
              <div className="mt-2">{x.v}</div>
            </Card>
          ))}
        </div>

        <Card className="p-6 md:col-span-12 lg:col-span-8">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("dailyCommission")}</div>
          <div className="mt-4 h-60" data-testid="report-daily-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={r?.days ?? []} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#E8ECF3" />
                <XAxis dataKey="date" tickFormatter={dayFmt} tickLine={false} axisLine={false} tick={{ fill: "#8A97AB", fontSize: 10 }} interval={0} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#8A97AB", fontSize: 11 }} width={48} />
                <Tooltip
                  cursor={{ fill: "rgb(148 163 184 / 0.08)" }}
                  contentStyle={{ background: "#FFFFFF", border: "1px solid #E3E8F0", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "#24324A" }}
                  labelFormatter={(label: string) => fmtDate(label, lang)}
                  formatter={(value: number) => [fcfa(value), t("commission")]}
                />
                <Bar dataKey="commission" fill="#10B981" radius={[3, 3, 0, 0]} maxBarSize={22} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          {r && r.tx_count === 0 && <p className="text-sm text-muted-foreground" data-testid="report-empty">{t("noData")}</p>}
        </Card>

        <Card className="p-6 md:col-span-12 lg:col-span-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground"><Trophy className="size-3.5 text-momo-ink" />{t("bestDays")}</div>
          <ol className="mt-3 space-y-2" data-testid="report-best-days">
            {(r?.best_days ?? []).map((d, i) => (
              <li key={d.date} className="flex items-center gap-3 rounded-lg border border-border p-3" data-testid={`report-best-day-${i + 1}`}>
                <span className={cn("grid size-7 place-items-center rounded-full font-mono text-xs font-bold", i === 0 ? "bg-momo text-black" : "bg-muted")}>{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium capitalize">{fmtDate(d.date, lang)}</div>
                  <div className="text-xs text-muted-foreground">{d.tx_count} {t("count").toLowerCase()}</div>
                </div>
                <span className="font-mono text-sm font-bold text-cash">+{fcfa(d.commission)}</span>
              </li>
            ))}
            {r && r.best_days.length === 0 && <p className="text-sm text-muted-foreground">{t("noData")}</p>}
          </ol>
        </Card>

        <Card className="p-6 md:col-span-6">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("byNetwork")}</div>
          <div className="mt-4 space-y-3" data-testid="report-by-network">
            {Object.entries(r?.by_network ?? {}).map(([net, v]) => (
              <div key={net}>
                <div className="flex justify-between text-sm"><span>{net === "Orange" ? "Orange Money" : net === "MTN" ? "MTN MoMo" : "Other"}</span><span className="font-mono">{fcfa(v)}</span></div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                  <div className={cn("h-full transition-[width] duration-500", NET_COLORS[net])} style={{ width: comTotal ? `${(v / comTotal) * 100}%` : "0%" }} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-6 md:col-span-6">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("byType")}</div>
          <div className="mt-4 space-y-3" data-testid="report-by-type">
            {TYPE_KEYS.map((k) => {
              const v = r?.by_type[k] ?? 0;
              return (
                <div key={k}>
                  <div className="flex justify-between text-sm"><span>{t(k)}</span><span className="font-mono">{fcfa(v)}</span></div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full bg-primary transition-[width] duration-500" style={{ width: comTotal ? `${(v / comTotal) * 100}%` : "0%" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        {(r?.shortage_total ?? 0) > 0 && (
          <Card className="flex items-center gap-3 border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive md:col-span-12" data-testid="report-shortage-warning">
            <AlertTriangle className="size-5 shrink-0" />
            {t("shortages")}: −{fcfa(r?.shortage_total ?? 0)} · {r?.shortage_days} {t("shortageDays").toLowerCase()}
          </Card>
        )}
      </div>
    </>
  );
}
