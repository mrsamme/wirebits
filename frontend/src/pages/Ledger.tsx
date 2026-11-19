import { useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Download, Lock, Search } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button, buttonVariants } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiGet } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { fcfa, fmtDateTime } from "@/lib/format";
import type { TransactionList } from "@/lib/types";
import { cn } from "@/lib/utils";
import TransactionForm, { useTypeOptions } from "@/components/kiosk/TransactionForm";
import { Money, NetworkBadge, PageHeader, ProviderBadge, SimpleSelect } from "@/components/kiosk/ui";

interface Filters {
  q: string; network: string; transaction_type: string; provider: string; date_from: string; date_to: string;
}
const NONE: Filters = { q: "", network: "all", transaction_type: "all", provider: "all", date_from: "", date_to: "" };

export default function Ledger() {
  const { t, lang } = useI18n();
  const me = useMe();
  const [f, setF] = useState<Filters>(NONE);
  const typeOpts = useTypeOptions();

  const qs = useMemo(() => {
    const p = new URLSearchParams();
    if (f.q.trim()) p.set("q", f.q.trim());
    (["network", "transaction_type", "provider"] as const).forEach((k) => f[k] !== "all" && p.set(k, f[k]));
    if (f.date_from) p.set("date_from", f.date_from);
    if (f.date_to) p.set("date_to", f.date_to);
    return p.toString();
  }, [f]);

  const { data, isError } = useQuery({
    queryKey: ["transactions", qs],
    queryFn: () => apiGet<TransactionList>(`/transactions${qs ? `?${qs}` : ""}`),
    placeholderData: keepPreviousData,
  });
  const list = isError ? undefined : data;
  const isPro = me.data?.subscription_status === "pro";

  return (
    <>
      <PageHeader title={t("ledgerTitle")} sub={t("ledgerSub")}>
        {isPro ? (
          <a href={`/api/transactions/export${qs ? `?${qs}` : ""}`} className={buttonVariants({ variant: "outline" })} data-testid="export-csv-btn">
            <Download className="size-4" /> {t("exportCsv")}
          </a>
        ) : (
          <Button variant="outline" data-testid="export-csv-btn" onClick={() => toast.info(t("exportPro"), { action: { label: t("upgrade"), onClick: () => window.location.assign("/subscription") } })}>
            <Lock className="size-4" /> {t("exportCsv")}
          </Button>
        )}
      </PageHeader>

      <div className="grid gap-5 xl:grid-cols-[380px_1fr]">
        <Card className="h-fit p-5 xl:sticky xl:top-20">
          <h2 className="mb-4 text-lg font-semibold">{t("newTx")}</h2>
          <TransactionForm testPrefix="ledger-tx" />
        </Card>

        <div className="min-w-0 space-y-4">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-2 2xl:grid-cols-6">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input data-testid="ledger-search-input" className="pl-9" placeholder={t("search")} value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} />
              </div>
              <SimpleSelect testId="ledger-filter-network" value={f.network} onChange={(v) => setF({ ...f, network: v })}
                options={[{ value: "all", label: `${t("network")}: ${t("all")}` }, { value: "MTN", label: "MTN" }, { value: "Orange", label: "Orange" }, { value: "Other", label: "Other" }]} />
              <SimpleSelect testId="ledger-filter-type" value={f.transaction_type} onChange={(v) => setF({ ...f, transaction_type: v })}
                options={[{ value: "all", label: `${t("type")}: ${t("all")}` }, ...typeOpts]} />
              <SimpleSelect testId="ledger-filter-provider" value={f.provider} onChange={(v) => setF({ ...f, provider: v })}
                options={[{ value: "all", label: `${t("provider")}: ${t("all")}` }, { value: "ENEO", label: "ENEO" }, { value: "Camwater", label: "Camwater" }, { value: "Canal+", label: "Canal+" }]} />
              <Button variant="ghost" data-testid="ledger-reset-btn" onClick={() => setF(NONE)}>{t("reset")}</Button>
              <label className="flex items-center gap-2 text-xs text-muted-foreground 2xl:col-span-3">
                {t("from")}<Input type="date" data-testid="ledger-date-from" value={f.date_from} onChange={(e) => setF({ ...f, date_from: e.target.value })} />
              </label>
              <label className="flex items-center gap-2 text-xs text-muted-foreground 2xl:col-span-3">
                {t("to")}<Input type="date" data-testid="ledger-date-to" value={f.date_to} onChange={(e) => setF({ ...f, date_to: e.target.value })} />
              </label>
            </div>
          </Card>

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="ledger-totals">
            {[
              { k: "count" as const, v: <span className="font-mono text-xl font-bold" data-testid="ledger-total-count">{list?.totals.count ?? 0}</span> },
              { k: "volume" as const, v: <Money value={list?.totals.amount ?? 0} className="text-lg" testId="ledger-total-amount" /> },
              { k: "fees" as const, v: <Money value={list?.totals.fees ?? 0} className="text-lg" testId="ledger-total-fees" /> },
              { k: "commissions" as const, v: <Money value={list?.totals.commission ?? 0} className="text-lg text-cash" testId="ledger-total-commission" /> },
            ].map((x) => (
              <Card key={x.k} className="p-4">
                <div className="text-xs uppercase tracking-wider text-muted-foreground">{t(x.k)}</div>
                <div className="mt-1">{x.v}</div>
              </Card>
            ))}
          </div>

          <Card className="p-0">
            <Table data-testid="ledger-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{t("date")}</TableHead>
                  <TableHead>{t("type")}</TableHead>
                  <TableHead>{t("customer")}</TableHead>
                  <TableHead>{t("reference")}</TableHead>
                  <TableHead className="text-right">{t("amount")}</TableHead>
                  <TableHead className="text-right">{t("fee")}</TableHead>
                  <TableHead className="text-right">{t("commission")}</TableHead>
                  <TableHead>{t("recordedBy")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(list?.items ?? []).map((tx) => (
                  <TableRow key={tx.id} data-testid={`ledger-row-${tx.id}`}>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">{fmtDateTime(tx.created_at, lang)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5 whitespace-nowrap text-sm">
                        <NetworkBadge network={tx.network} /> {t(tx.transaction_type)} <ProviderBadge provider={tx.provider} />
                        {tx.source !== "manual" && <span className="rounded bg-primary/15 px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase text-primary" data-testid={`ledger-source-${tx.id}`}>{t(tx.source === "sms" ? "src_sms" : "src_api")}</span>}
                      </div>
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {tx.customer_phone || "—"}
                      {tx.account_number && <div className="text-muted-foreground">{tx.account_number}</div>}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{tx.reference_code}</TableCell>
                    <TableCell className={cn("whitespace-nowrap text-right font-mono font-semibold", tx.transaction_type === "Withdrawal" && "text-orange-money")}>{fcfa(tx.amount)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right font-mono text-xs">{fcfa(tx.fee_charged)}</TableCell>
                    <TableCell className="whitespace-nowrap text-right font-mono text-xs text-cash">+{fcfa(tx.commission_earned)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs text-muted-foreground" data-testid={`ledger-recorded-by-${tx.id}`}>{tx.recorded_by || "—"}</TableCell>
                  </TableRow>
                ))}
                {list && list.items.length === 0 && (
                  <TableRow><TableCell colSpan={8} className="py-10 text-center text-sm text-muted-foreground" data-testid="ledger-empty">{t("noResults")}</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </Card>
        </div>
      </div>
    </>
  );
}
