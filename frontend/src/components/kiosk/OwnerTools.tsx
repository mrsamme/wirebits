import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, Mail, MessageCircle, Send, Trash2, Trophy, UserCheck, Users } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiDelete, apiGet, apiPost, apiPut } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDate, shiftMonth, signedFcfa } from "@/lib/format";
import GapList from "./GapList";
import type { OwnerGap, AttendantIn, DailyEmailIn, DailyEmailSettings, EmailSent, KioskComparison, KioskSummary, StaffList, StaffPerformance } from "@/lib/types";
import { cn } from "@/lib/utils";

export function EveningSummary({ kiosks }: { kiosks: KioskSummary[] }) {
  const { t, lang } = useI18n();
  const me = useMe();
  const day = new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { weekday: "long", day: "2-digit", month: "long", timeZone: "Africa/Douala" }).format(new Date());
  const lines = [`*Wirebits — ${t("eveningSummary")}*`, `${me.data?.business_name ?? ""} · ${day}`, ""];
  let com = 0;
  for (const k of kiosks) {
    com += k.today_commission;
    const lc = k.last_closing;
    const closing = k.closed_today && lc ? `${t("closedToday")} · ${t("discrepancy")} ${signedFcfa(lc.discrepancy_shortage)} (${t(lc.status)})` : t("notClosed");
    lines.push(`*${k.business_name}*`, `${t("todayCommission")}: +${fcfa(k.today_commission)} · ${k.today_tx_count} op.`, `${t("totalCapital")}: ${fcfa(k.total_working_capital)}`, closing);
    if (k.low_floats.length) lines.push(`⚠ ${t("lowFloat")}: ${k.low_floats.map((f) => t(f)).join(", ")}`);
    lines.push("");
  }
  lines.push(`*${t("todayCommission")} (${kiosks.length}): +${fcfa(com)}*`);
  const text = lines.join("\n").replace(/\u00a0/g, " ");
  return (
    <Card className="p-5" data-testid="evening-summary-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="font-semibold">{t("eveningSummary")}</div>
          <p className="text-sm text-muted-foreground">{t("eveningSub")}</p>
        </div>
        <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer" data-testid="evening-summary-whatsapp-btn"
          className={cn(buttonVariants({ variant: "outline" }), "border-[#25D366]/50 text-[#1E9E50] hover:bg-[#25D366]/10")}>
          <MessageCircle className="size-4" />{t("shareWhatsapp")}
        </a>
      </div>
      <pre className="mt-4 max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-muted/60 p-3 font-mono text-xs text-muted-foreground" data-testid="evening-summary-text">{text}</pre>
    </Card>
  );
}

export function KioskRanking() {
  const { t } = useI18n();
  const { data, isError } = useQuery({ queryKey: ["owner", "comparison"], queryFn: () => apiGet<KioskComparison>("/owner/comparison") });
  const rows = isError ? [] : data?.kiosks ?? [];
  if (rows.length === 0) return null;
  return (
    <Card className="p-5" data-testid="kiosk-ranking-card">
      <div className="flex items-center gap-2 font-semibold"><Trophy className="size-4 text-momo-ink" />{t("ranking")}</div>
      <p className="text-sm text-muted-foreground">{t("rankingSub")}</p>
      <Table className="mt-3">
        <TableHeader>
          <TableRow>
            <TableHead>{t("rank")}</TableHead><TableHead>{t("kiosk")}</TableHead>
            <TableHead className="text-right">{t("netProfit")}</TableHead><TableHead className="text-right">{t("commissions")}</TableHead>
            <TableHead className="text-right">{t("shortages")}</TableHead><TableHead className="text-right">{t("count")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={r.kiosk_id} data-testid={`ranking-row-${i + 1}`}>
              <TableCell><span className={cn("grid size-7 place-items-center rounded-full font-mono text-xs font-bold", i === 0 ? "bg-momo text-black" : "bg-muted")}>{i + 1}</span></TableCell>
              <TableCell><div className="font-medium">{r.business_name}</div><div className="text-xs text-muted-foreground">{r.city_region}</div></TableCell>
              <TableCell className="text-right font-mono font-bold text-cash">{fcfa(r.net_profit)}</TableCell>
              <TableCell className="text-right font-mono">{fcfa(r.commission)}</TableCell>
              <TableCell className={cn("text-right font-mono", r.shortage_total > 0 && "text-destructive")}>
                {r.shortage_total > 0 ? `−${fcfa(r.shortage_total)}` : "—"}
                {r.shortage_days > 0 && <div className="text-[10px]">{r.shortage_days} {t("shortageDays").toLowerCase()}</div>}
              </TableCell>
              <TableCell className="text-right font-mono">{r.tx_count}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}

export function StaffButton({ kiosk }: { kiosk: KioskSummary }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<AttendantIn>({ name: "", pin: "" });
  const key = ["owner", "staff", kiosk.kiosk_id];
  const staff = useQuery({ queryKey: key, queryFn: () => apiGet<StaffList>(`/owner/kiosks/${kiosk.kiosk_id}/staff`), enabled: open });
  const add = useMutation({
    mutationFn: (body: AttendantIn) => apiPost<StaffList>(`/owner/kiosks/${kiosk.kiosk_id}/staff`, body),
    onSuccess: (s) => { qc.setQueryData(key, s); setForm({ name: "", pin: "" }); toast.success(t("staffAdded")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const remove = useMutation({
    mutationFn: (id: string) => apiDelete<StaffList>(`/owner/kiosks/${kiosk.kiosk_id}/staff/${id}`),
    onSuccess: (s) => { qc.setQueryData(key, s); toast.success(t("staffRemoved")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <>
      <Button variant="outline" size="icon" aria-label={t("manageStaff")} onClick={() => setOpen(true)} data-testid={`kiosk-staff-btn-${kiosk.kiosk_id}`}>
        <Users className="size-4" />
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md" data-testid="staff-dialog">
          <DialogHeader>
            <DialogTitle>{t("manageStaff")} · {kiosk.business_name}</DialogTitle>
            <DialogDescription>{t("staffSub")}</DialogDescription>
          </DialogHeader>
          <div className="flex items-center justify-between rounded-lg border border-dashed border-primary/50 bg-primary/5 px-4 py-3">
            <span className="text-sm text-muted-foreground">{t("kioskCode")}</span>
            <span className="font-mono text-lg font-bold tracking-widest" data-testid="staff-kiosk-code">{staff.data?.staff_code ?? "…"}</span>
          </div>
          <div className="divide-y divide-border" data-testid="staff-list">
            {(staff.data?.staff ?? []).map((a) => (
              <div key={a.id} className="flex items-center justify-between py-2.5" data-testid={`staff-row-${a.id}`}>
                <span className="font-medium">{a.name}</span>
                <Button variant="ghost" size="icon-sm" aria-label="Remove" onClick={() => remove.mutate(a.id)} data-testid={`staff-remove-btn-${a.id}`}><Trash2 className="size-4 text-destructive" /></Button>
              </div>
            ))}
            {staff.data && staff.data.staff.length === 0 && <p className="py-3 text-sm text-muted-foreground">{t("noStaff")}</p>}
          </div>
          <form className="grid grid-cols-[1fr_110px] gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(form); }}>
            <div className="space-y-1"><Label>{t("staffName")}</Label><Input data-testid="staff-name-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></div>
            <div className="space-y-1"><Label>{t("pin")}</Label><Input data-testid="staff-pin-new-input" inputMode="numeric" className="font-mono" placeholder="4-6" value={form.pin}
              onChange={(e) => setForm({ ...form, pin: e.target.value.replace(/\D/g, "").slice(0, 6) })} required minLength={4} /></div>
            <Button type="submit" className="col-span-2" disabled={add.isPending} data-testid="staff-add-btn">{t("addStaff")}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function StaffPerformanceCard() {
  const { t, lang } = useI18n();
  const [month, setMonth] = useState<string | null>(null);
  const { data, isError } = useQuery({
    queryKey: ["owner", "staff-performance", month ?? "current"],
    queryFn: () => apiGet<StaffPerformance>(`/owner/staff-performance${month ? `?month=${month}` : ""}`),
  });
  const latest = useQuery({ queryKey: ["owner", "staff-performance", "current"], queryFn: () => apiGet<StaffPerformance>("/owner/staff-performance") });
  const rows = isError ? [] : data?.staff ?? [];
  const shown = data?.month ?? month;
  const isLatest = !month || (latest.data !== undefined && month >= latest.data.month);
  const [cy, cm] = (shown ?? "2000-01").split("-").map(Number);
  const title = shown ? new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", { month: "long", year: "numeric" }).format(new Date(cy, cm - 1, 15)) : "—";
  const go = (d: number) => {
    if (!shown) return;
    const next = shiftMonth(shown, d);
    setMonth(latest.data && next >= latest.data.month ? null : next);
  };
  return (
    <Card className="p-5" data-testid="staff-performance-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-center gap-2 font-semibold"><UserCheck className="size-4 text-primary" />{t("staffPerf")}</div>
        <div className="flex items-center gap-1 rounded-lg border border-border px-1">
          <Button variant="ghost" size="icon-sm" aria-label={t("prevMonth")} disabled={!shown} onClick={() => go(-1)} data-testid="staff-perf-prev-month-btn"><ChevronLeft className="size-4" /></Button>
          <span className="min-w-32 text-center text-sm font-semibold capitalize" data-testid="staff-perf-month-label">{title}</span>
          <Button variant="ghost" size="icon-sm" aria-label={t("nextMonth")} disabled={!shown || isLatest} onClick={() => go(1)} data-testid="staff-perf-next-month-btn"><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <p className="text-sm text-muted-foreground">{t("staffPerfSub")}</p>
      {data && rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground" data-testid="staff-performance-empty">{t("noStaffPerf")}</p>
      ) : (
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>{t("attendant")}</TableHead>
              <TableHead className="text-right">{t("count")}</TableHead><TableHead className="text-right">{t("commissions")}</TableHead>
              <TableHead className="text-right">{t("closingsCount")}</TableHead><TableHead className="text-right">{t("shortages")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.staff_id} data-testid={`staff-perf-row-${r.staff_id}`}>
                <TableCell>
                  <div className="font-medium">{r.name}{!r.active && <span className="ml-1 text-xs text-muted-foreground">({t("removedStaff")})</span>}</div>
                  <div className="text-xs text-muted-foreground">{r.business_name}</div>
                </TableCell>
                <TableCell className="text-right font-mono" data-testid={`staff-perf-ops-${r.staff_id}`}>{r.tx_count}</TableCell>
                <TableCell className="text-right font-mono font-semibold text-cash" data-testid={`staff-perf-com-${r.staff_id}`}>+{fcfa(r.commission)}</TableCell>
                <TableCell className="text-right font-mono">{r.closings}</TableCell>
                <TableCell className={cn("text-right font-mono", r.shortage_total > 0 && "text-destructive")} data-testid={`staff-perf-short-${r.staff_id}`}>
                  {r.shortage_total > 0 ? `−${fcfa(r.shortage_total)}` : "—"}
                  {r.shortage_days > 0 && <div className="text-[10px]">{r.shortage_days} {t("shortageDays").toLowerCase()}</div>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Card>
  );
}

const TIMES = Array.from({ length: 32 }, (_, i) => {
  const m = 16 * 60 + i * 15;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
});

export function DailyEmailCard() {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const key = ["owner", "daily-email"];
  const { data } = useQuery({ queryKey: key, queryFn: () => apiGet<DailyEmailSettings>("/owner/daily-email") });
  const [draft, setDraft] = useState<{ enabled: boolean; time: string } | null>(null);
  const cur = draft ?? (data ? { enabled: data.enabled, time: data.time } : null);
  const save = useMutation({
    mutationFn: (body: DailyEmailIn) => apiPut<DailyEmailSettings>("/owner/daily-email", body),
    onSuccess: (s) => { qc.setQueryData(key, s); setDraft(null); toast.success(t("settingsSaved")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const send = useMutation({
    mutationFn: () => apiPost<EmailSent>("/owner/daily-email/send-now"),
    onSuccess: (r) => toast.success(`${t("emailSent")} ${r.sent_to}`),
    onError: (e) => toast.error(errorDetail(e)),
  });
  if (!data || !cur) return null;
  return (
    <Card className="p-5" data-testid="daily-email-card">
      <div className="flex items-center gap-2 font-semibold"><Mail className="size-4 text-primary" />{t("dailyEmail")}</div>
      <p className="text-sm text-muted-foreground">{t("dailyEmailSub")}</p>
      <p className="mt-1 text-xs text-muted-foreground" data-testid="daily-email-extras">{t("dailyEmailExtras")}</p>
      <label className="mt-4 flex cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox checked={cur.enabled} onCheckedChange={(c) => setDraft({ ...cur, enabled: Boolean(c) })} data-testid="daily-email-enabled-checkbox" />
        {t("dailyEmailOn")}
      </label>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>{t("sendAt")}</Label>
          <Select value={cur.time} onValueChange={(v) => setDraft({ ...cur, time: v })}>
            <SelectTrigger className="w-full font-mono" data-testid="daily-email-time-select"><SelectValue /></SelectTrigger>
            <SelectContent>{TIMES.map((x) => <SelectItem key={x} value={x} className="font-mono" data-testid={`daily-email-time-${x.replace(":", "")}`}>{x}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>{t("sendTo")}</Label>
          <div className="truncate rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm" data-testid="daily-email-recipient">{data.email}</div>
        </div>
      </div>
      {data.last_sent_date && <p className="mt-2 text-xs text-muted-foreground" data-testid="daily-email-last-sent">{t("lastSent")}: {fmtDate(data.last_sent_date, lang)}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={() => save.mutate({ ...cur, lang })} disabled={save.isPending || (!draft && data.lang === lang)} data-testid="daily-email-save-btn">{t("saveSettings")}</Button>
        <Button variant="outline" onClick={() => send.mutate()} disabled={send.isPending} data-testid="daily-email-send-now-btn"><Send className="size-4" />{t("sendNow")}</Button>
      </div>
    </Card>
  );
}

export function OwnerGapsCard() {
  const { t } = useI18n();
  const { data } = useQuery({ queryKey: ["sms-gaps", "owner"], queryFn: () => apiGet<OwnerGap[]>("/owner/sms-gaps") });
  return (
    <Card className="p-5" data-testid="owner-gaps-card">
      <div className="font-semibold">{t("gapsTitle")}</div>
      <p className="text-sm text-muted-foreground">{t("gapsOwnerSub")}</p>
      <div className="mt-2">{data && <GapList gaps={data} canResolve={false} />}</div>
    </Card>
  );
}
