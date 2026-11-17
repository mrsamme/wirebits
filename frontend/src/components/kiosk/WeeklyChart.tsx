import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Trophy } from "lucide-react";
import { Card } from "@/components/ui/card";
import { apiGet } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { fcfa } from "@/lib/format";
import type { WeeklyEarnings } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Money } from "./ui";

const NETS = [
  { key: "MTN", label: "MTN MoMo", color: "#FFCC00", dot: "bg-momo" },
  { key: "Orange", label: "Orange Money", color: "#FF6600", dot: "bg-orange-money" },
  { key: "Other", label: "Other", color: "#64748B", dot: "bg-slate-500" },
] as const;

export default function WeeklyChart() {
  const { t, lang } = useI18n();
  const { data, isError } = useQuery({ queryKey: ["dashboard", "weekly"], queryFn: () => apiGet<WeeklyEarnings>("/dashboard/weekly") });
  const w = isError ? undefined : data;
  const fmt = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "short", day: "2-digit" });
  const rows = (w?.days ?? []).map((d) => ({ ...d, label: fmt.format(new Date(`${d.date}T12:00:00`)) }));
  const total = w ? Object.values(w.totals).reduce((a, b) => a + b, 0) : 0;
  const top = NETS.find((n) => n.key === w?.top_network);

  return (
    <Card className="p-6 md:col-span-12" data-testid="weekly-chart-card">
      <div className="flex flex-col gap-6 lg:flex-row">
        <div className="min-w-0 flex-1">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("weeklyTitle")}</div>
          <p className="mt-1 text-xs text-muted-foreground">{t("weeklySub")}</p>
          <div className="mt-4 h-56" data-testid="weekly-chart">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={rows} margin={{ top: 4, right: 4, left: -12, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="rgb(51 65 85 / 0.5)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "#94A3B8", fontSize: 11 }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fill: "#94A3B8", fontSize: 11 }} width={48} />
                <Tooltip
                  cursor={{ fill: "rgb(148 163 184 / 0.08)" }}
                  contentStyle={{ background: "#131D33", border: "1px solid rgb(51 65 85)", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "#F8FAFC" }}
                  formatter={(value: number, name: string) => [fcfa(value), name]}
                />
                {NETS.map((n, i) => (
                  <Bar key={n.key} dataKey={n.key} name={n.label} stackId="c" fill={n.color} radius={i === NETS.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={42} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-3 lg:w-64 lg:grid-cols-1">
          <div className="col-span-2 rounded-xl border border-border bg-muted/30 p-4 lg:col-span-1" data-testid="weekly-top-network">
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><Trophy className="size-3.5 text-momo" />{t("topSim")}</div>
            <div className={cn("mt-1 font-heading text-xl font-bold", top?.key === "MTN" ? "text-momo" : top?.key === "Orange" ? "text-orange-money" : "")}>
              {top ? top.label : "—"}
            </div>
            {!top && w && <div className="text-xs text-muted-foreground">{t("noEarnings")}</div>}
          </div>
          {NETS.filter((n) => n.key !== "Other" || (w?.totals.Other ?? 0) > 0).map((n) => (
            <div key={n.key} className="rounded-lg border border-border p-3" data-testid={`weekly-total-${n.key.toLowerCase()}`}>
              <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className={cn("size-2 rounded-full", n.dot)} />{n.label}</div>
              <Money value={w?.totals[n.key] ?? 0} className="text-base" />
              {total > 0 && <div className="font-mono text-[10px] text-muted-foreground">{Math.round(((w?.totals[n.key] ?? 0) / total) * 100)}%</div>}
            </div>
          ))}
          <div className="col-span-2 flex justify-between rounded-lg bg-cash/10 p-3 text-sm lg:col-span-1">
            <span className="text-muted-foreground">{t("weekTotal")}</span>
            <span className="font-mono font-bold text-cash" data-testid="weekly-total">+{fcfa(total)}</span>
          </div>
        </div>
      </div>
    </Card>
  );
}
