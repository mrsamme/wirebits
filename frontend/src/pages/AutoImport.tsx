import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Copy, KeyRound, MessageSquareText, PlugZap, RefreshCw, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDateTime } from "@/lib/format";
import type { IngestSettings, InboxItem, SmsGap, SmsIn, SmsPreview } from "@/lib/types";
import GapList from "@/components/kiosk/GapList";
import { cn } from "@/lib/utils";
import { PageHeader } from "@/components/kiosk/ui";

const STATUS_STYLE: Record<InboxItem["status"], string> = {
  imported: "bg-cash/15 text-cash",
  duplicate: "bg-muted text-muted-foreground",
  ignored: "bg-amber-100 text-amber-800",
  error: "bg-destructive/15 text-destructive",
};

function CopyRow({ value, testId }: { value: string; testId: string }) {
  const { t } = useI18n();
  return (
    <div className="flex gap-2">
      <Input readOnly value={value} className="font-mono text-xs" data-testid={testId} onFocus={(e) => e.currentTarget.select()} />
      <Button variant="outline" size="icon" aria-label={t("copied")} data-testid={`${testId}-copy-btn`}
        onClick={() => { navigator.clipboard?.writeText(value); toast.success(t("copied")); }}><Copy className="size-4" /></Button>
    </div>
  );
}

export default function AutoImport() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const me = useMe();
  const { data } = useQuery({ queryKey: ["ingest"], queryFn: () => apiGet<IngestSettings>("/ingest"), refetchInterval: 15_000 });
  const gaps = useQuery({ queryKey: ["sms-gaps"], queryFn: () => apiGet<SmsGap[]>("/sms-gaps") });
  const [sms, setSms] = useState<SmsIn>({ text: "", sender: "" });
  const rotate = useMutation({
    mutationFn: () => apiPost<IngestSettings>("/ingest/token"),
    onSuccess: (d) => { qc.setQueryData(["ingest"], d); toast.success(t("linkRotated")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const test = useMutation({
    mutationFn: (body: SmsIn) => apiPost<SmsPreview>("/ingest/test-sms", body),
    onError: (e) => toast.error(errorDetail(e)),
  });
  const origin = window.location.origin;
  const isStaff = Boolean(me.data?.staff_name);
  const p = test.data?.parsed;

  return (
    <>
      <PageHeader title={t("autoTitle")} sub={t("autoSub")}>
        <div className="rounded-xl border border-border bg-card px-4 py-2 text-right">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{t("importedToday")}</div>
          <div className="font-mono text-2xl font-bold" data-testid="auto-imported-today">{data?.imported_today ?? "…"}</div>
        </div>
      </PageHeader>

      <div className="grid gap-4 xl:grid-cols-[1.2fr_1fr]">
        <Card className="p-5" data-testid="auto-sms-card">
          <div className="flex items-center gap-2 font-semibold"><MessageSquareText className="size-4 text-primary" />{t("smsWay")}</div>
          <p className="mt-1 text-sm text-muted-foreground">{t("smsWaySub")}</p>
          <div className="mt-4">{data && <CopyRow value={origin + data.sms_path} testId="auto-sms-url" />}</div>
          <ul className="mt-3 space-y-1.5 text-sm text-muted-foreground">
            <li>• {t("smsStep1")}</li>
            <li>• <span className="font-mono text-xs">{t("smsStep2")}</span></li>
            <li className="text-amber-700">• {t("smsStep3")}</li>
          </ul>
          {!isStaff && (
            <Button variant="ghost" size="sm" className="mt-3" onClick={() => rotate.mutate()} disabled={rotate.isPending} data-testid="auto-rotate-link-btn">
              <RefreshCw className="size-4" />{t("newLink")}
            </Button>
          )}
        </Card>

        <Card className="p-5" data-testid="auto-try-card">
          <div className="font-semibold">{t("tryTitle")}</div>
          <p className="mt-1 text-sm text-muted-foreground">{t("trySub")}</p>
          <form className="mt-3 space-y-2" onSubmit={(e) => { e.preventDefault(); test.mutate(sms); }}>
            <Input placeholder="MobileMoney / OrangeMoney" value={sms.sender} onChange={(e) => setSms({ ...sms, sender: e.target.value })} data-testid="auto-try-sender-input" />
            <Textarea rows={4} placeholder="Retrait effectue: Vous avez recu 25 000 FCFA de … Transaction Id: …" value={sms.text}
              onChange={(e) => setSms({ ...sms, text: e.target.value })} data-testid="auto-try-text-input" />
            <Button type="submit" disabled={sms.text.trim().length < 5 || test.isPending} data-testid="auto-try-btn">{t("tryBtn")}</Button>
          </form>
          {test.data && (
            <div className={cn("mt-3 rounded-lg px-3 py-2 text-sm", test.data.ok ? "bg-cash/10" : "bg-amber-50 text-amber-800")} data-testid="auto-try-result">
              {p ? (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1 font-semibold text-cash"><CheckCircle2 className="size-4" />{t("readAs")}</span>
                  <span>{p.network} · {t(p.transaction_type as TKey)}</span>
                  <span className="font-mono font-bold">{fcfa(p.amount)}</span>
                  {p.commission_earned !== null && <span className="font-mono text-cash">+{fcfa(p.commission_earned)}</span>}
                  {p.new_balance !== null && <span className="font-mono text-xs" data-testid="auto-try-balance">{t("smsBalance")}: {fcfa(p.new_balance)}</span>}
                  <span className="font-mono text-xs text-muted-foreground">{p.reference_code}{p.customer_phone ? ` · ${p.customer_phone}` : ""}</span>
                </div>
              ) : (
                <span className="flex items-center gap-1"><XCircle className="size-4" />{t("notRead")}: {test.data.reason}</span>
              )}
            </div>
          )}
        </Card>
      </div>

      <Card className="mt-4 p-5" data-testid="auto-api-card">
        <div className="flex items-center gap-2 font-semibold"><PlugZap className="size-4 text-primary" />{t("apiWay")}</div>
        <p className="mt-1 text-sm text-muted-foreground">{t("apiWaySub")}</p>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {(data?.operators ?? []).map((o) => (
            <div key={o.network} className="rounded-lg border border-border p-4" data-testid={`auto-operator-${o.network.toLowerCase()}`}>
              <div className="flex items-center justify-between">
                <span className="font-semibold">{o.network === "MTN" ? "MTN Mobile Money" : "Orange Money"}</span>
                <Badge variant="outline" className={o.connected ? "border-cash text-cash" : "border-amber-400 text-amber-700"} data-testid={`auto-operator-status-${o.network.toLowerCase()}`}>
                  {o.connected ? t("connected") : t("notConnected")}
                </Badge>
              </div>
              {!o.connected && (
                <>
                  <div className="mt-3 flex items-center gap-1 text-xs uppercase tracking-wider text-muted-foreground"><KeyRound className="size-3" />{t("keysNeeded")}</div>
                  <div className="mt-1 flex flex-wrap gap-1">{o.missing_keys.map((k) => <code key={k} className="rounded bg-muted px-1.5 py-0.5 text-[11px]">{k}</code>)}</div>
                  <div className="mt-3 text-xs uppercase tracking-wider text-muted-foreground">{t("approvalNeeded")}</div>
                  <p className="mt-1 text-sm">{o.approval}</p>
                </>
              )}
            </div>
          ))}
        </div>
        <div className="mt-4 text-xs text-muted-foreground">{t("apiFeed")}</div>
        <div className="mt-1">{data && <CopyRow value={origin + data.api_path} testId="auto-api-url" />}</div>
      </Card>

      <Card className="mt-4 p-5" data-testid="auto-gaps-card">
        <div className="font-semibold">{t("gapsTitle")}</div>
        <div className="mt-2">{gaps.data && <GapList gaps={gaps.data} canResolve />}</div>
      </Card>

      <Card className="mt-4 p-5" data-testid="auto-inbox-card">
        <div className="font-semibold">{t("inbox")}</div>
        <div className="mt-3 divide-y divide-border">
          {(data?.inbox ?? []).map((i) => (
            <div key={i.id} className="flex flex-wrap items-start gap-3 py-3" data-testid={`auto-inbox-row-${i.id}`}>
              <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", STATUS_STYLE[i.status])} data-testid={`auto-inbox-status-${i.id}`}>{t(`st_${i.status}` as TKey)}</span>
              {i.gap !== null && i.gap !== undefined && (
                <span className="shrink-0 rounded-full bg-destructive/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-destructive" data-testid={`auto-inbox-gap-${i.id}`}>{t("gapBadge")} {i.gap > 0 ? "+" : ""}{fcfa(i.gap)}</span>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm">
                  {i.amount ? <><span className="font-semibold">{i.network} · {t(i.transaction_type as TKey)}</span> <span className="font-mono">{fcfa(i.amount)}</span></> : <span className="text-muted-foreground">{i.reason}</span>}
                </div>
                <div className="truncate font-mono text-xs text-muted-foreground">{i.sender ? `${i.sender}: ` : ""}{i.text}</div>
              </div>
              <span className="shrink-0 font-mono text-xs text-muted-foreground">{t(i.source === "sms" ? "src_sms" : "src_api")} · {fmtDateTime(i.received_at, lang)}</span>
            </div>
          ))}
          {data && data.inbox.length === 0 && <p className="py-3 text-sm text-muted-foreground" data-testid="auto-inbox-empty">{t("inboxEmpty")}</p>}
        </div>
      </Card>
    </>
  );
}
