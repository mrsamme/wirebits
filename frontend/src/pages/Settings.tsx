import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Save } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiDelete, apiPut } from "@/lib/api";
import { useRates } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { errorDetail, fcfa } from "@/lib/format";
import type { RateRule, RateSettings, RatesUpdate, TxType } from "@/lib/types";
import { NetworkBadge, PageHeader, ProviderBadge } from "@/components/kiosk/ui";

type Field = "fee_pct" | "fee_flat" | "commission_pct" | "commission_flat";
const FIELDS: { f: Field; key: "feePct" | "feeFlat" | "comPct" | "comFlat" }[] = [
  { f: "fee_pct", key: "feePct" }, { f: "fee_flat", key: "feeFlat" },
  { f: "commission_pct", key: "comPct" }, { f: "commission_flat", key: "comFlat" },
];
const TYPES: TxType[] = ["Deposit", "Withdrawal", "Airtime", "Data"];
type Draft = Record<string, Record<Field, string>>;

const keyOf = (r: RateRule) => `${r.transaction_type}|${r.network}|${r.provider}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");

function toDraft(rules: RateRule[]): Draft {
  return Object.fromEntries(rules.map((r) => [keyOf(r), {
    fee_pct: String(r.fee_pct), fee_flat: String(r.fee_flat),
    commission_pct: String(r.commission_pct), commission_flat: String(r.commission_flat),
  }]));
}

function num(v: string, int: boolean): number {
  const n = int ? parseInt(v, 10) : parseFloat(v.replace(",", "."));
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function RulesEditor({ settings }: { settings: RateSettings }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => toDraft(settings.rules));

  const built: RateRule[] = settings.rules.map((r) => {
    const d = draft[keyOf(r)];
    return {
      ...r,
      fee_pct: num(d.fee_pct, false), fee_flat: num(d.fee_flat, true),
      commission_pct: num(d.commission_pct, false), commission_flat: num(d.commission_flat, true),
    };
  });

  const save = useMutation({
    mutationFn: (body: RatesUpdate) => apiPut<RateSettings>("/rates", body),
    onSuccess: (s) => { qc.setQueryData(["rates"], s); setDraft(toDraft(s.rules)); toast.success(t("ratesSaved")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const reset = useMutation({
    mutationFn: () => apiDelete<RateSettings>("/rates"),
    onSuccess: (s) => { qc.setQueryData(["rates"], s); setDraft(toDraft(s.rules)); toast.success(t("ratesReset")); },
    onError: (e) => toast.error(errorDetail(e)),
  });

  const set = (k: string, f: Field, v: string) => setDraft({ ...draft, [k]: { ...draft[k], [f]: v.replace(/[^\d.,]/g, "") } });

  const row = (r: RateRule) => {
    const k = keyOf(r);
    const b = built.find((x) => keyOf(x) === k)!;
    const fee = Math.round(10000 * b.fee_pct / 100 + b.fee_flat);
    const com = Math.round(10000 * b.commission_pct / 100 + b.commission_flat);
    const id = `rate-${slug(r.transaction_type)}-${slug(r.provider === "None" ? r.network : r.provider)}`;
    return (
      <div key={k} className="grid grid-cols-2 items-center gap-2 border-t border-border py-3 first:border-t-0 sm:grid-cols-[110px_repeat(4,1fr)_150px]" data-testid={id}>
        <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
          {r.provider === "None" ? <NetworkBadge network={r.network as "MTN" | "Orange" | "Other"} /> : <ProviderBadge provider={r.provider} />}
          <span className="text-sm font-medium">{r.provider === "None" ? r.network : r.provider}</span>
        </div>
        {FIELDS.map(({ f, key }) => (
          <label key={f} className="space-y-1">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground sm:hidden">{t(key)}</span>
            <Input data-testid={`${id}-${f.replace("_", "-")}`} inputMode="decimal" className="h-9 font-mono"
              value={draft[k][f]} onChange={(e) => set(k, f, e.target.value)} />
          </label>
        ))}
        <div className="col-span-2 font-mono text-[11px] text-muted-foreground sm:col-span-1 sm:text-right">
          {t("fee")} {fcfa(fee)}<br /><span className="text-cash">+{fcfa(com)}</span>
        </div>
      </div>
    );
  };

  const header = (
    <div className="hidden grid-cols-[110px_repeat(4,1fr)_150px] gap-2 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground sm:grid">
      <span />{FIELDS.map(({ key }) => <span key={key}>{t(key)}</span>)}<span className="text-right">{t("exampleOn")}</span>
    </div>
  );

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="font-mono" data-testid="rates-status-badge">{settings.customized ? t("customized") : t("defaultRates")}</Badge>
        <div className="ml-auto flex gap-2">
          <Button variant="outline" onClick={() => reset.mutate()} disabled={reset.isPending || !settings.customized} data-testid="rates-reset-btn">
            <RotateCcw className="size-4" /> {t("resetDefaults")}
          </Button>
          <Button onClick={() => save.mutate({ rules: built })} disabled={save.isPending} data-testid="rates-save-btn">
            <Save className="size-4" /> {t("saveRates")}
          </Button>
        </div>
      </div>
      <div className="grid gap-4 2xl:grid-cols-2">
        {TYPES.map((ty) => (
          <Card key={ty} className="p-5" data-testid={`rates-card-${slug(ty)}`}>
            <h2 className="mb-3 text-lg font-semibold">{t(ty)}</h2>
            {header}
            {settings.rules.filter((r) => r.transaction_type === ty).map(row)}
          </Card>
        ))}
        <Card className="p-5 2xl:col-span-2" data-testid="rates-card-bill-pay">
          <h2 className="mb-3 text-lg font-semibold">{t("billProviders")}</h2>
          {header}
          {settings.rules.filter((r) => r.transaction_type === "Bill_Pay").map(row)}
        </Card>
      </div>
    </>
  );
}

export default function Settings() {
  const { t } = useI18n();
  const rates = useRates();
  return (
    <>
      <PageHeader title={t("settingsTitle")} sub={t("settingsSub")} />
      {rates.data && !rates.isError
        ? <RulesEditor key={rates.dataUpdatedAt} settings={rates.data} />
        : <Card className="h-40 animate-pulse bg-muted/40" />}
    </>
  );
}
