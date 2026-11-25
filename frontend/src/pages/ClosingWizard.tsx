import { useState } from "react";
import { flushSync } from "react-dom";
import { PrintReceipt, ShareButtons } from "@/components/kiosk/ClosingShare";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { invalidateData } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDate, signedFcfa, toInt } from "@/lib/format";
import type { EodClosing, EodCreate, EodPreview } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Money, PageHeader } from "@/components/kiosk/ui";

const STEPS: TKey[] = ["stepOpening", "stepFlows", "stepExpected", "stepCount", "stepConfirm"];

const DENOMS: { key: string; value: number; kind: "note" | "coin" }[] = [
  ...[10000, 5000, 2000, 1000, 500].map((v) => ({ key: `note_${v}`, value: v, kind: "note" as const })),
  ...[500, 100, 50, 25, 10].map((v) => ({ key: `coin_${v}`, value: v, kind: "coin" as const })),
];

function Breakdown({ data }: { data: Record<string, number> }) {
  const { t } = useI18n();
  const rows = DENOMS.filter((d) => data[d.key]);
  if (!rows.length) return null;
  return (
    <div className="mt-4 border-t border-border pt-4" data-testid="eod-breakdown">
      <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("breakdown")}</div>
      <div className="flex flex-wrap gap-2">
        {rows.map((d) => (
          <span key={d.key} className="rounded-md border border-border bg-muted/40 px-2 py-1 font-mono text-xs">
            {d.value.toLocaleString("fr-FR")} {d.kind === "coin" ? `(${t("coins").toLowerCase()}) ` : ""}× {data[d.key]} = {fcfa(d.value * data[d.key])}
          </span>
        ))}
      </div>
    </div>
  );
}

function Discrepancy({ value, testId }: { value: number; testId: string }) {
  const { t } = useI18n();
  const status = value === 0 ? "balanced" : value > 0 ? "surplus" : "shortage";
  return (
    <div
      data-testid={testId}
      data-status={status}
      className={cn(
        "rounded-xl border p-5 transition-colors duration-200",
        status === "shortage" && "border-destructive/40 bg-destructive/10 text-destructive",
        status === "surplus" && "border-cash/40 bg-cash/10 text-cash",
        status === "balanced" && "border-cash/40 bg-cash/10 text-cash",
      )}
    >
      <div className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider">
        {status === "shortage" ? <AlertTriangle className="size-4" /> : <CheckCircle2 className="size-4" />}
        {t("discrepancy")} · {t(status)}
      </div>
      <div className="mt-2 font-mono text-3xl font-bold">{signedFcfa(value)}</div>
    </div>
  );
}

function StatusPill({ status }: { status: EodClosing["status"] }) {
  const { t } = useI18n();
  return (
    <span className={cn("rounded px-2 py-0.5 text-[11px] font-bold uppercase",
      status === "shortage" ? "bg-destructive/10 text-destructive" : "bg-cash/10 text-cash")}>{t(status)}</span>
  );
}

export default function ClosingWizard() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const preview = useQuery({ queryKey: ["eod", "preview"], queryFn: () => apiGet<EodPreview>("/eod/preview") });
  const history = useQuery({ queryKey: ["eod", "history"], queryFn: () => apiGet<EodClosing[]>("/eod") });
  const [step, setStep] = useState(0);
  const [opening, setOpening] = useState<string | null>(null);
  const [counted, setCounted] = useState("");
  const [notes, setNotes] = useState("");
  const [sync, setSync] = useState(true);
  const [result, setResult] = useState<EodClosing | null>(null);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const [printing, setPrinting] = useState<EodClosing | null>(null);
  const doPrint = (c: EodClosing) => {
    flushSync(() => setPrinting(c));
    window.print();
  };

  const updateCount = (key: string, v: string) => {
    const next = { ...counts, [key]: v.replace(/\D/g, "") };
    setCounts(next);
    const sum = DENOMS.reduce((s, d) => s + toInt(next[d.key] ?? "") * d.value, 0);
    setCounted(Object.values(next).some((x) => x !== "") ? String(sum) : "");
  };
  const breakdown = Object.fromEntries(
    Object.entries(counts).map(([k, v]) => [k, toInt(v)]).filter(([, v]) => (v as number) > 0),
  ) as Record<string, number>;

  const p = preview.isError ? undefined : preview.data;
  const openingVal = opening === null ? p?.opening_cash ?? 0 : toInt(opening);
  const cashIn = p?.cash_deposits_in ?? 0;
  const cashOut = p?.cash_withdrawals_out ?? 0;
  const expected = openingVal + cashIn - cashOut;
  const diff = toInt(counted) - expected;

  const close = useMutation({
    mutationFn: (body: EodCreate) => apiPost<EodClosing>("/eod", body),
    onSuccess: (c) => { setResult(c); invalidateData(qc); toast.success(t("closedOk")); },
    onError: (e) => toast.error(errorDetail(e)),
  });

  const closedToday = p?.already_closed || result !== null;
  const todayClosing = result ?? history.data?.find((h) => h.closing_date === p?.closing_date) ?? null;

  return (
    <>
      <PrintReceipt closing={printing} />
      <div className="print:hidden">
      <PageHeader title={t("eodTitle")} sub={`${t("eodSub")}${p ? ` · ${fmtDate(p.closing_date, lang)}` : ""}`} />

      {closedToday && todayClosing ? (
        <Card className="animate-rise p-6" data-testid="eod-closed-summary">
          <p className="mb-4 text-sm text-muted-foreground">{result ? t("closedOk") : t("alreadyClosed")}</p>
          <div className="grid gap-4 md:grid-cols-[1fr_1fr]">
            <dl className="grid grid-cols-2 gap-y-2 font-mono text-sm">
              <dt className="text-muted-foreground">{t("opening")}</dt><dd className="text-right">{fcfa(todayClosing.opening_cash)}</dd>
              <dt className="text-muted-foreground">{t("cashIn")}</dt><dd className="text-right text-cash">+{fcfa(todayClosing.cash_deposits_in)}</dd>
              <dt className="text-muted-foreground">{t("cashOut")}</dt><dd className="text-right text-orange-money">−{fcfa(todayClosing.cash_withdrawals_out)}</dd>
              <dt className="border-t border-border pt-2 text-muted-foreground">{t("expected")}</dt><dd className="border-t border-border pt-2 text-right font-bold">{fcfa(todayClosing.expected_closing_cash)}</dd>
              <dt className="text-muted-foreground">{t("counted")}</dt><dd className="text-right font-bold">{fcfa(todayClosing.actual_counted_cash)}</dd>
            </dl>
            <Discrepancy value={todayClosing.discrepancy_shortage} testId="eod-final-discrepancy" />
          </div>
          <Breakdown data={todayClosing.cash_breakdown ?? {}} />
          <div className="mt-5 border-t border-border pt-4"><ShareButtons closing={todayClosing} onPrint={doPrint} /></div>
        </Card>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[240px_1fr]">
          <ol className="flex gap-2 overflow-x-auto lg:flex-col" data-testid="eod-stepper">
            {STEPS.map((s, i) => (
              <li key={s}>
                <button type="button" onClick={() => i <= step && setStep(i)} data-testid={`eod-step-${i + 1}`}
                  className={cn("flex w-full items-center gap-3 whitespace-nowrap rounded-lg border px-3 py-2.5 text-left text-sm transition-colors duration-150",
                    i === step ? "border-primary bg-primary/10 text-foreground" : i < step ? "border-border text-foreground" : "border-transparent text-muted-foreground")}>
                  <span className={cn("grid size-6 shrink-0 place-items-center rounded-full font-mono text-xs font-bold",
                    i < step ? "bg-cash text-black" : i === step ? "bg-primary text-primary-foreground" : "bg-muted")}>
                    {i < step ? <Check className="size-3.5" /> : i + 1}
                  </span>
                  {t(s)}
                </button>
              </li>
            ))}
          </ol>

          {p && p.sms_gaps.length > 0 && (
            <Card className="border-destructive/40 bg-destructive/5 p-4 lg:order-first lg:col-span-2" data-testid="eod-sms-gaps">
              <div className="flex items-center gap-2 font-semibold text-destructive"><AlertTriangle className="size-4" />{t("gapTitle")} ({p.sms_gaps.length})</div>
              <p className="mt-1 text-sm text-muted-foreground">{t("gapSub")}</p>
              <ul className="mt-2 space-y-1 text-sm">
                {p.sms_gaps.map((g) => (
                  <li key={g.id} className="font-mono text-xs" data-testid={`eod-sms-gap-${g.id}`}>
                    {g.network} · {g.reference_code} · <b className="text-destructive">{g.diff > 0 ? "+" : ""}{fcfa(g.diff)}</b> ({t("gapLine").replace("{e}", fcfa(g.expected)).replace("{r}", fcfa(g.reported))})
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="p-6" data-testid={`eod-panel-${step + 1}`}>
            <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("step")} {step + 1} / 5</div>
            <h2 className="mt-1 text-2xl font-semibold">{t(STEPS[step])}</h2>

            <div key={step} className="mt-6 animate-rise">
              {step === 0 && (
                <div className="max-w-md space-y-2">
                  <Label>{t("stepOpening")} (FCFA)</Label>
                  <Input data-testid="eod-opening-input" inputMode="numeric" className="h-14 font-mono text-2xl font-bold"
                    value={openingVal.toLocaleString("fr-FR")} onChange={(e) => setOpening(e.target.value)} />
                  <p className="text-xs text-muted-foreground">{p?.opening_source === "last_closing" ? t("openingFromLast") : t("openingNone")}</p>
                  {p && <p className="text-xs text-muted-foreground">{t("currentDrawer")}: <span className="font-mono">{fcfa(p.current_drawer_cash)}</span></p>}
                </div>
              )}
              {step === 1 && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-cash/30 bg-cash/10 p-5">
                    <div className="text-xs text-muted-foreground">{t("cashIn")}</div>
                    <div className="mt-1 text-2xl text-cash"><Money value={cashIn} testId="eod-cash-in" /></div>
                  </div>
                  <div className="rounded-xl border border-orange-money/30 bg-orange-money/10 p-5">
                    <div className="text-xs text-muted-foreground">{t("cashOut")}</div>
                    <div className="mt-1 text-2xl text-orange-money"><Money value={cashOut} testId="eod-cash-out" /></div>
                  </div>
                  <div className="text-sm text-muted-foreground">{t("todayTx")}: <span className="font-mono font-semibold text-foreground">{p?.tx_count ?? 0}</span></div>
                  <div className="text-sm text-muted-foreground">{t("todayCommission")}: <span className="font-mono font-semibold text-cash">+{fcfa(p?.commission_total ?? 0)}</span></div>
                </div>
              )}
              {step === 2 && (
                <div className="max-w-lg space-y-2 font-mono">
                  <div className="flex justify-between"><span className="text-muted-foreground">{t("opening")}</span><span>{fcfa(openingVal)}</span></div>
                  <div className="flex justify-between text-cash"><span>+ {t("cashIn")}</span><span>{fcfa(cashIn)}</span></div>
                  <div className="flex justify-between text-orange-money"><span>− {t("cashOut")}</span><span>{fcfa(cashOut)}</span></div>
                  <div className="flex items-end justify-between border-t border-border pt-3">
                    <span className="text-sm text-muted-foreground">{t("expectedFormula")}</span>
                    <span className="text-3xl font-bold" data-testid="eod-expected">{fcfa(expected)}</span>
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="grid gap-5 xl:grid-cols-[1.3fr_1fr]">
                  <div className="rounded-xl border border-border bg-muted/30 p-4" data-testid="eod-cash-counter">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold">{t("counterTitle")}</div>
                        <div className="text-xs text-muted-foreground">{t("counterHint")}</div>
                      </div>
                      <Button variant="ghost" size="sm" onClick={() => { setCounts({}); setCounted(""); }} data-testid="eod-counter-clear-btn">{t("clearCounter")}</Button>
                    </div>
                    {(["note", "coin"] as const).map((kind) => (
                      <div key={kind} className="mt-4">
                        <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">{kind === "note" ? t("banknotes") : t("coins")}</div>
                        <div className="grid grid-cols-1 gap-2 2xl:grid-cols-2">
                          {DENOMS.filter((d) => d.kind === kind).map((d) => {
                            const c = toInt(counts[d.key] ?? "");
                            return (
                              <div key={d.key} className="flex items-center gap-2 rounded-lg border border-border bg-background/50 px-2 py-1.5">
                                <span className={cn("w-16 shrink-0 rounded px-1.5 py-1 text-center font-mono text-xs font-bold", kind === "note" ? "bg-cash/15 text-cash" : "bg-momo/15 text-momo-ink")}>
                                  {d.value.toLocaleString("fr-FR")}
                                </span>
                                <span className="text-xs text-muted-foreground">×</span>
                                <Input data-testid={`eod-count-${d.key.replace("_", "-")}`} inputMode="numeric" className="h-8 w-20 shrink-0 px-2 text-center font-mono" placeholder="0"
                                  value={counts[d.key] ?? ""} onChange={(e) => updateCount(d.key, e.target.value)} />
                                <span className="ml-auto whitespace-nowrap font-mono text-xs">{c ? fcfa(c * d.value) : "—"}</span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <Label>{t("countedCash")}</Label>
                      <Input data-testid="eod-count-cash-input" inputMode="numeric" className="h-14 font-mono text-2xl font-bold" placeholder="0"
                        value={counted ? toInt(counted).toLocaleString("fr-FR") : ""} onChange={(e) => { setCounts({}); setCounted(e.target.value); }} />
                      <p className="text-xs text-muted-foreground">{t("expected")}: <span className="font-mono">{fcfa(expected)}</span></p>
                    </div>
                    {counted !== "" && <Discrepancy value={diff} testId="eod-live-discrepancy" />}
                  </div>
                </div>
              )}
              {step === 4 && (
                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2">
                    <dl className="grid grid-cols-2 gap-y-2 font-mono text-sm">
                      <dt className="text-muted-foreground">{t("expected")}</dt><dd className="text-right">{fcfa(expected)}</dd>
                      <dt className="text-muted-foreground">{t("counted")}</dt><dd className="text-right font-bold">{fcfa(toInt(counted))}</dd>
                    </dl>
                    <Discrepancy value={diff} testId="eod-confirm-discrepancy" />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("notes")}</Label>
                    <Textarea data-testid="eod-notes-input" value={notes} onChange={(e) => setNotes(e.target.value)} />
                  </div>
                  <label className="flex items-center gap-2 text-sm">
                    <Checkbox checked={sync} onCheckedChange={(c) => setSync(Boolean(c))} data-testid="eod-sync-checkbox" />
                    {t("syncDrawer")}
                  </label>
                </div>
              )}
            </div>

            <div className="mt-8 flex justify-between gap-3">
              <Button variant="outline" disabled={step === 0} onClick={() => setStep(step - 1)} data-testid="eod-back-btn">{t("back")}</Button>
              {step < 4 ? (
                <Button onClick={() => setStep(step + 1)} disabled={step === 3 && counted === ""} data-testid="eod-next-btn">{t("next")}</Button>
              ) : (
                <Button disabled={close.isPending || !p} data-testid="eod-close-btn"
                  onClick={() => close.mutate({ opening_cash: openingVal, actual_counted_cash: toInt(counted), notes, sync_drawer: sync, cash_breakdown: breakdown })}>
                  {t("closeNow")}
                </Button>
              )}
            </div>
          </Card>
        </div>
      )}

      <Card className="mt-6 p-5">
        <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("closingHistory")}</div>
        <div className="mt-2 divide-y divide-border" data-testid="eod-history">
          {(history.isError ? [] : history.data ?? []).map((h) => (
            <div key={h.id} className="grid grid-cols-2 items-center gap-2 py-3 text-sm sm:grid-cols-6" data-testid={`eod-history-row-${h.closing_date}`}>
              <span className="font-medium">{fmtDate(h.closing_date, lang)}</span>
              <span className="font-mono text-xs text-muted-foreground sm:text-sm">{t("expected")}: {fcfa(h.expected_closing_cash)}</span>
              <span className="font-mono text-xs text-muted-foreground sm:text-sm">{t("counted")}: {fcfa(h.actual_counted_cash)}</span>
              <span className={cn("font-mono font-semibold", h.discrepancy_shortage < 0 ? "text-destructive" : "text-cash")}>{signedFcfa(h.discrepancy_shortage)}</span>
              <span className="sm:text-right"><StatusPill status={h.status} /></span>
              <span className="flex sm:justify-end"><ShareButtons closing={h} onPrint={doPrint} compact /></span>
            </div>
          ))}
          {history.data && history.data.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t("noClosings")}</p>}
        </div>
      </Card>
      </div>
    </>
  );
}
