import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Copy, KeyRound, Link2, Plus, Store, Unlink } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { errorDetail, fcfa, fmtDate, signedFcfa } from "@/lib/format";
import { setActingKiosk } from "@/lib/session";
import type { InviteCode, KioskSummary, LinkIn, Profile, SignupIn } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FLOAT_ACCENT, Money, PageHeader } from "@/components/kiosk/ui";
import { DailyEmailCard, OwnerGapsCard, EveningSummary, KioskRanking, StaffButton, StaffPerformanceCard } from "@/components/kiosk/OwnerTools";

const EMPTY: SignupIn = { email: "", password: "", business_name: "", operator_name: "", phone_number: "", city_region: "" };

function KioskCard({ k, onUnlink }: { k: KioskSummary; onUnlink: (id: string) => void }) {
  const { t, lang } = useI18n();
  const lc = k.last_closing;
  return (
    <Card className="flex flex-col gap-4 p-5" data-testid={`kiosk-card-${k.kiosk_id}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-heading text-lg font-semibold">{k.business_name}</div>
          <div className="truncate text-xs text-muted-foreground">{k.operator_name} · {k.city_region}</div>
        </div>
        <Badge variant="outline" className="shrink-0 font-mono uppercase">{k.subscription_status === "pro" ? t("pro") : t("free")}</Badge>
      </div>
      <div>
        <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{t("totalCapital")}</div>
        <Money value={k.total_working_capital} className="text-2xl" testId={`kiosk-capital-${k.kiosk_id}`} />
      </div>
      <div className="space-y-1.5">
        {k.floats.map((f) => (
          <div key={f.float_type} className={cn("flex items-center justify-between rounded-lg border px-3 py-1.5", k.low_floats.includes(f.float_type) ? "border-destructive/50 bg-destructive/5" : "border-border")}>
            <div className="flex items-center gap-2 text-xs text-muted-foreground"><span className={cn("size-2 rounded-full", FLOAT_ACCENT[f.float_type].dot)} />{t(f.float_type)}</div>
            <div className="font-mono text-sm font-semibold">{fcfa(f.current_balance)}</div>
          </div>
        ))}
      </div>
      {k.low_floats.length > 0 && (
        <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive" data-testid={`kiosk-low-${k.kiosk_id}`}>
          <AlertTriangle className="size-3.5" />{t("lowFloat")}: {k.low_floats.map((f) => t(f)).join(", ")}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div><div className="text-xs text-muted-foreground">{t("todayCommission")}</div><div className="font-mono font-semibold text-cash">+{fcfa(k.today_commission)}</div></div>
        <div><div className="text-xs text-muted-foreground">{t("todayTx")}</div><div className="font-mono font-semibold">{k.today_tx_count}</div></div>
      </div>
      <div className="rounded-lg bg-muted/50 px-3 py-2 text-xs">
        <span className={cn("font-semibold", k.closed_today ? "text-cash" : "text-muted-foreground")}>{k.closed_today ? t("closedToday") : t("notClosed")}</span>
        {lc && <span className="text-muted-foreground"> · {t("lastClosing")}: {fmtDate(lc.closing_date, lang)} <span className={lc.discrepancy_shortage < 0 ? "text-destructive" : "text-cash"}>{signedFcfa(lc.discrepancy_shortage)}</span></span>}
      </div>
      <div className="mt-auto flex gap-2">
        <Button className="flex-1" onClick={() => setActingKiosk({ id: k.kiosk_id, name: k.business_name })} data-testid={`kiosk-open-btn-${k.kiosk_id}`}>
          <Store className="size-4" />{t("open")}
        </Button>
        <StaffButton kiosk={k} />
        <Button variant="outline" size="icon" aria-label={t("unlink")} onClick={() => onUnlink(k.kiosk_id)} data-testid={`kiosk-unlink-btn-${k.kiosk_id}`}>
          <Unlink className="size-4" />
        </Button>
      </div>
    </Card>
  );
}

export default function Kiosks() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const me = useMe();
  const kiosks = useQuery({ queryKey: ["owner", "kiosks"], queryFn: () => apiGet<KioskSummary[]>("/owner/kiosks") });
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<SignupIn>(EMPTY);
  const refresh = () => qc.invalidateQueries({ queryKey: ["owner"] });

  const link = useMutation({
    mutationFn: (body: LinkIn) => apiPost("/owner/link", body),
    onSuccess: () => { setCode(""); refresh(); toast.success(t("linked")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const create = useMutation({
    mutationFn: (body: SignupIn) => apiPost("/owner/kiosks", body),
    onSuccess: () => { setCreating(false); setForm(EMPTY); refresh(); toast.success(t("kioskCreated")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const unlink = useMutation({
    mutationFn: (id: string) => apiDelete(`/owner/kiosks/${id}`),
    onSuccess: () => { refresh(); toast.success(t("unlinked")); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const genCode = useMutation({
    mutationFn: () => apiPost<InviteCode>("/owner/invite-code"),
    onSuccess: (c) => qc.setQueryData<Profile>(["me"], (p) => (p ? { ...p, invite_code: c.code } : p)),
    onError: (e) => toast.error(errorDetail(e)),
  });

  const list = kiosks.isError ? [] : kiosks.data ?? [];
  const total = list.reduce((s, k) => s + k.total_working_capital, 0);
  const totalCom = list.reduce((s, k) => s + k.today_commission, 0);
  const myCode = me.data?.invite_code;
  const set = (k: keyof SignupIn) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <>
      <PageHeader title={t("kiosksTitle")} sub={t("kiosksSub")}>
        <Button onClick={() => setCreating(true)} data-testid="create-kiosk-btn"><Plus className="size-4" />{t("createKiosk")}</Button>
      </PageHeader>

      {list.length > 0 && (
        <Card className="mb-5 grid gap-4 p-5 sm:grid-cols-3" data-testid="kiosks-summary">
          <div><div className="text-xs uppercase tracking-wider text-muted-foreground">{t("allKiosks")}</div><div className="font-mono text-2xl font-bold">{list.length}</div></div>
          <div><div className="text-xs uppercase tracking-wider text-muted-foreground">{t("totalCapital")}</div><Money value={total} className="text-2xl" testId="kiosks-total-capital" /></div>
          <div><div className="text-xs uppercase tracking-wider text-muted-foreground">{t("todayCommission")}</div><div className="font-mono text-2xl font-bold text-cash">+{fcfa(totalCom)}</div></div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="kiosks-grid">
        {list.map((k) => <KioskCard key={k.kiosk_id} k={k} onUnlink={(id) => unlink.mutate(id)} />)}
        {kiosks.data && list.length === 0 && (
          <Card className="p-8 text-center text-sm text-muted-foreground md:col-span-2 xl:col-span-3" data-testid="kiosks-empty">{t("noKiosks")}</Card>
        )}
      </div>

      {list.length > 0 && (
        <div className="mt-6 grid gap-4 2xl:grid-cols-[1.3fr_1fr]">
          <KioskRanking />
          <EveningSummary kiosks={list} />
        </div>
      )}

      {list.length > 0 && (
        <div className="mt-4 grid gap-4 2xl:grid-cols-[1.3fr_1fr]">
          <StaffPerformanceCard />
          <DailyEmailCard />
        </div>
      )}

      {list.length > 0 && <div className="mt-4"><OwnerGapsCard /></div>}

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Card className="p-5">
          <div className="flex items-center gap-2 font-semibold"><Link2 className="size-4 text-primary" />{t("linkWithCode")}</div>
          <p className="mt-1 text-sm text-muted-foreground">{t("linkHint")}</p>
          <form className="mt-4 flex gap-2" onSubmit={(e) => { e.preventDefault(); link.mutate({ code }); }}>
            <Input data-testid="link-code-input" className="font-mono uppercase" placeholder={t("inviteCodePh")} value={code} onChange={(e) => setCode(e.target.value)} />
            <Button type="submit" disabled={code.trim().length < 4 || link.isPending} data-testid="link-code-submit-btn">{t("link")}</Button>
          </form>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 font-semibold"><KeyRound className="size-4 text-primary" />{t("myCode")}</div>
          <p className="mt-1 text-sm text-muted-foreground">{t("myCodeHint")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {myCode && (
              <>
                <span className="rounded-lg border border-dashed border-primary/50 bg-primary/5 px-4 py-2 font-mono text-lg font-bold tracking-widest" data-testid="my-invite-code">{myCode}</span>
                <Button variant="outline" size="icon" aria-label={t("copied")} data-testid="copy-invite-code-btn"
                  onClick={() => { navigator.clipboard?.writeText(myCode); toast.success(t("copied")); }}><Copy className="size-4" /></Button>
              </>
            )}
            <Button variant={myCode ? "ghost" : "default"} onClick={() => genCode.mutate()} disabled={genCode.isPending} data-testid="generate-invite-code-btn">
              {myCode ? t("newCode") : t("generateCode")}
            </Button>
          </div>
        </Card>
      </div>

      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent className="sm:max-w-lg" data-testid="create-kiosk-dialog">
          <DialogHeader>
            <DialogTitle>{t("createKiosk")}</DialogTitle>
            <DialogDescription>{t("createKioskSub")}</DialogDescription>
          </DialogHeader>
          <form id="create-kiosk-form" className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); create.mutate(form); }}>
            <div className="space-y-1.5 sm:col-span-2"><Label>{t("businessName")}</Label><Input data-testid="ck-business-input" value={form.business_name} onChange={set("business_name")} required /></div>
            <div className="space-y-1.5"><Label>{t("operatorName")}</Label><Input data-testid="ck-operator-input" value={form.operator_name} onChange={set("operator_name")} required /></div>
            <div className="space-y-1.5"><Label>{t("phone")}</Label><Input data-testid="ck-phone-input" value={form.phone_number} onChange={set("phone_number")} required /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>{t("cityRegion")}</Label><Input data-testid="ck-city-input" value={form.city_region} onChange={set("city_region")} required /></div>
            <div className="space-y-1.5"><Label>{t("email")}</Label><Input data-testid="ck-email-input" type="email" value={form.email} onChange={set("email")} required /></div>
            <div className="space-y-1.5"><Label>{t("password")}</Label><Input data-testid="ck-password-input" type="password" minLength={8} value={form.password} onChange={set("password")} required /></div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreating(false)} data-testid="ck-cancel-btn">{t("cancel")}</Button>
            <Button type="submit" form="create-kiosk-form" disabled={create.isPending} data-testid="ck-submit-btn">{t("createAccount")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
