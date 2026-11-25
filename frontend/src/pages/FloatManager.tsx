import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowRight, Bell, Pencil } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiGet, apiPost, apiPut } from "@/lib/api";
import { invalidateData, useMe } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDateTime, toInt } from "@/lib/format";
import type { FloatAdjust, FloatAlertsIn, FloatBalance, FloatMovement, FloatType, Profile, RebalanceIn } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FLOAT_ACCENT, Money, PageHeader, SimpleSelect } from "@/components/kiosk/ui";

const TYPES: FloatType[] = ["Physical_Cash", "MTN_MoMo_Float", "Orange_Money_Float"];
const PRESETS: { key: TKey; from: FloatType; to: FloatType; id: string }[] = [
  { key: "presetBuyMtn", from: "Physical_Cash", to: "MTN_MoMo_Float", id: "buy-mtn" },
  { key: "presetBuyOm", from: "Physical_Cash", to: "Orange_Money_Float", id: "buy-om" },
  { key: "presetSellMtn", from: "MTN_MoMo_Float", to: "Physical_Cash", id: "sell-mtn" },
  { key: "presetSellOm", from: "Orange_Money_Float", to: "Physical_Cash", id: "sell-om" },
];

export default function FloatManager() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const floats = useQuery({ queryKey: ["floats"], queryFn: () => apiGet<FloatBalance[]>("/floats") });
  const moves = useQuery({ queryKey: ["movements"], queryFn: () => apiGet<FloatMovement[]>("/floats/movements") });
  const [editing, setEditing] = useState<FloatBalance | null>(null);
  const [newBal, setNewBal] = useState("");
  const [rb, setRb] = useState<{ from: FloatType; to: FloatType; amount: string; note: string }>({ from: "Physical_Cash", to: "MTN_MoMo_Float", amount: "", note: "" });

  const adjust = useMutation({
    mutationFn: ({ type, body }: { type: FloatType; body: FloatAdjust }) => apiPut<FloatBalance>(`/floats/${type}`, body),
    onSuccess: () => { invalidateData(qc); setEditing(null); toast.success(t("kindAdjust")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const rebalance = useMutation({
    mutationFn: (body: RebalanceIn) => apiPost<FloatBalance[]>("/floats/rebalance", body),
    onSuccess: () => { invalidateData(qc); setRb({ ...rb, amount: "", note: "" }); toast.success(t("moved")); },
    onError: (e) => toast.error(errorDetail(e)),
  });

  const list = floats.isError ? [] : floats.data ?? [];
  const me = useMe();
  const [alerts, setAlerts] = useState<Record<string, string> | null>(null);
  const alertDraft = (): Record<string, string> =>
    alerts ?? Object.fromEntries(TYPES.map((ty) => [ty, String(me.data?.float_alerts?.[ty] ?? 0) === "0" ? "" : String(me.data?.float_alerts?.[ty])]));
  const alertVal = (ty: FloatType) => alertDraft()[ty] ?? "";
  const saveAlerts = useMutation({
    mutationFn: (body: FloatAlertsIn) => apiPut<Profile>("/floats/alerts", body),
    onSuccess: (p) => { qc.setQueryData(["me"], p); setAlerts(null); invalidateData(qc); toast.success(t("alertsSaved")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const isLow = (f: FloatBalance) => {
    const lvl = me.data?.float_alerts?.[f.float_type] ?? 0;
    return lvl > 0 && f.current_balance < lvl;
  };
  const total = list.reduce((s, f) => s + f.current_balance, 0);
  const typeOpts = TYPES.map((ty) => ({ value: ty, label: t(ty) }));

  return (
    <>
      <PageHeader title={t("floatTitle")} sub={t("floatSub")}>
        <div className="rounded-lg border border-border bg-card px-4 py-2 text-right">
          <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{t("totalCapital")}</div>
          <Money value={total} className="text-lg" testId="float-total" />
        </div>
      </PageHeader>
      <p className="-mt-2 mb-4 rounded-lg bg-primary/10 px-4 py-2 text-sm text-foreground" data-testid="float-auto-hint">{t("cashOnlyHint")}</p>

      <div className="grid gap-4 md:grid-cols-3">
        {list.map((f) => (
          <Card key={f.float_type} className={cn("relative overflow-hidden p-5", isLow(f) && "ring-2 ring-red-500/60")} data-testid={`float-card-${f.float_type.toLowerCase()}`}>
            <div className={cn("absolute inset-x-0 top-0 h-1", FLOAT_ACCENT[f.float_type].bar)} />
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-medium"><span className={cn("size-2.5 rounded-full", FLOAT_ACCENT[f.float_type].dot)} />{t(f.float_type)}</div>
              <Button size="icon-sm" variant="ghost" aria-label={t("adjust")} data-testid={`float-adjust-btn-${f.float_type.toLowerCase()}`}
                onClick={() => { setEditing(f); setNewBal(String(f.current_balance)); }}>
                <Pencil className="size-4" />
              </Button>
            </div>
            <div className="mt-4 text-3xl"><Money value={f.current_balance} testId={`float-balance-${f.float_type.toLowerCase()}`} /></div>
            <div className="mt-2 text-xs text-muted-foreground">{t("lastUpdated")} {fmtDateTime(f.last_updated, lang)}</div>
            {isLow(f) && (
              <div className="mt-2 inline-flex items-center gap-1 rounded bg-destructive/10 px-2 py-0.5 text-[11px] font-semibold text-destructive" data-testid={`float-low-badge-${f.float_type.toLowerCase()}`}>
                <AlertTriangle className="size-3" /> {t("lowFloat")} &lt; {fcfa(me.data?.float_alerts?.[f.float_type] ?? 0)}
              </div>
            )}
          </Card>
        ))}
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_380px]">
        <div className="space-y-5">
        <Card className="p-6" data-testid="float-alerts-card">
          <h2 className="text-lg font-semibold">{t("alertsTitle")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("alertsSub")}</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {TYPES.map((ty) => (
              <div key={ty} className="space-y-1.5">
                <Label className="flex items-center gap-2"><span className={cn("size-2 rounded-full", FLOAT_ACCENT[ty].dot)} />{t(ty)}</Label>
                <Input data-testid={`float-alert-input-${ty.toLowerCase()}`} inputMode="numeric" className="font-mono" placeholder="0"
                  value={alertVal(ty) ? toInt(alertVal(ty)).toLocaleString("fr-FR") : ""} onChange={(e) => setAlerts({ ...alertDraft(), [ty]: e.target.value })} />
              </div>
            ))}
          </div>
          <Button className="mt-4" disabled={saveAlerts.isPending} data-testid="float-alerts-save-btn"
            onClick={() => saveAlerts.mutate({
              Physical_Cash: toInt(alertVal("Physical_Cash")), MTN_MoMo_Float: toInt(alertVal("MTN_MoMo_Float")), Orange_Money_Float: toInt(alertVal("Orange_Money_Float")),
            })}>
            <Bell className="size-4" /> {t("saveAlerts")}
          </Button>
        </Card>
        <Card className="p-6">
          <h2 className="text-lg font-semibold">{t("rebalance")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{t("rebalanceSub")}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" data-testid={`rebalance-preset-${p.id}`} onClick={() => setRb({ ...rb, from: p.from, to: p.to })}
                className={cn("rounded-full border px-3 py-1.5 text-xs font-medium transition-colors duration-150",
                  rb.from === p.from && rb.to === p.to ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:border-foreground/30")}>
                {t(p.key)}
              </button>
            ))}
          </div>
          <form
            className="mt-5 space-y-4"
            data-testid="rebalance-form"
            onSubmit={(e) => { e.preventDefault(); rebalance.mutate({ from_type: rb.from, to_type: rb.to, amount: toInt(rb.amount), note: rb.note }); }}
          >
            <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
              <div className="space-y-1.5"><Label>{t("fromAccount")}</Label><SimpleSelect testId="rebalance-from-select" value={rb.from} onChange={(v) => setRb({ ...rb, from: v as FloatType })} options={typeOpts} /></div>
              <ArrowRight className="mx-auto mb-2 hidden size-5 text-muted-foreground sm:block" />
              <div className="space-y-1.5"><Label>{t("toAccount")}</Label><SimpleSelect testId="rebalance-to-select" value={rb.to} onChange={(v) => setRb({ ...rb, to: v as FloatType })} options={typeOpts} /></div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>{t("amount")}</Label>
                <Input data-testid="rebalance-amount-input" inputMode="numeric" className="h-11 font-mono text-lg font-bold" placeholder="100 000"
                  value={rb.amount ? toInt(rb.amount).toLocaleString("fr-FR") : ""} onChange={(e) => setRb({ ...rb, amount: e.target.value })} required />
              </div>
              <div className="space-y-1.5">
                <Label>{t("note")}</Label>
                <Input data-testid="rebalance-note-input" className="h-11" placeholder="Master agent Mboppi" value={rb.note} onChange={(e) => setRb({ ...rb, note: e.target.value })} />
              </div>
            </div>
            <Button type="submit" size="lg" className="h-11 w-full" disabled={rebalance.isPending || !toInt(rb.amount) || rb.from === rb.to} data-testid="rebalance-submit-btn">
              {t("confirmMove")}
            </Button>
          </form>
        </Card>
        </div>

        <Card className="h-fit p-5">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("history")}</div>
          <div className="mt-2 divide-y divide-border" data-testid="movement-history">
            {(moves.isError ? [] : moves.data ?? []).map((m) => (
              <div key={m.id} className="py-3 text-sm" data-testid={`movement-row-${m.id}`}>
                <div className="flex justify-between gap-2">
                  <span className="font-medium">{m.kind === "rebalance" ? t("kindRebalance") : m.kind === "sync" ? t("kindSync") : t("kindAdjust")}</span>
                  <span className="font-mono font-semibold">{fcfa(m.amount)}</span>
                </div>
                <div className="text-xs text-muted-foreground">
                  {m.kind === "rebalance" && m.from_type ? `${t(m.from_type)} → ` : ""}{m.to_type ? t(m.to_type) : ""} · {fmtDateTime(m.created_at, lang)}
                </div>
                {m.note && <div className="text-xs text-muted-foreground">{m.note}</div>}
              </div>
            ))}
            {moves.data && moves.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t("noMovements")}</p>}
          </div>
        </Card>
      </div>

      <Dialog open={editing !== null} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent data-testid="float-adjust-dialog">
          <DialogHeader>
            <DialogTitle>{t("adjustTitle")}</DialogTitle>
            <DialogDescription>{editing ? t(editing.float_type) : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label>{t("newBalance")}</Label>
            <Input data-testid="float-adjust-input" inputMode="numeric" className="h-12 font-mono text-xl font-bold"
              value={newBal ? toInt(newBal).toLocaleString("fr-FR") : ""} onChange={(e) => setNewBal(e.target.value)} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)} data-testid="float-adjust-cancel-btn">{t("cancel")}</Button>
            <Button disabled={adjust.isPending} data-testid="float-adjust-save-btn"
              onClick={() => editing && adjust.mutate({ type: editing.float_type, body: { current_balance: toInt(newBal), note: "" } })}>
              {t("adjust")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
