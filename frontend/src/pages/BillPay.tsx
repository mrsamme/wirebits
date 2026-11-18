import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Droplets, Lightbulb, Tv } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { apiGet } from "@/lib/api";
import { useCreateTransaction, useRates } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { fcfa, fmtDateTime, quoteLocal, toInt } from "@/lib/format";
import type { Network, Provider, Transaction, TransactionList } from "@/lib/types";
import { cn } from "@/lib/utils";
import { NetworkPicker } from "@/components/kiosk/TransactionForm";
import { Money, NetworkBadge, PageHeader, ProviderBadge } from "@/components/kiosk/ui";

type BillProvider = Exclude<Provider, "None">;

const PROVIDERS: { id: BillProvider; name: string; desc: string; icon: typeof Tv; color: string; plans: string[]; accountKey: TKey; placeholder: string }[] = [
  { id: "ENEO", name: "ENEO", desc: "Électricité", icon: Lightbulb, color: "border-eneo bg-eneo/15", plans: ["Prepaid", "Postpaid"], accountKey: "meterNumber", placeholder: "0123456789" },
  { id: "Camwater", name: "Camwater", desc: "Eau", icon: Droplets, color: "border-camwater bg-camwater/15", plans: ["Postpaid"], accountKey: "contractNumber", placeholder: "CW123456" },
  { id: "Canal+", name: "Canal+", desc: "Télévision", icon: Tv, color: "border-foreground/30 bg-foreground/5", plans: ["Access", "Evasion", "Tout Canal+"], accountKey: "cardId", placeholder: "12345678901234" },
];

export default function BillPay() {
  const { t, lang } = useI18n();
  const { data: rates } = useRates();
  const rules = rates?.rules;
  const [provider, setProvider] = useState<BillProvider>("ENEO");
  const conf = PROVIDERS.find((p) => p.id === provider)!;
  const [plan, setPlan] = useState("Prepaid");
  const [account, setAccount] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [phone, setPhone] = useState("");
  const [amount, setAmount] = useState("");
  const [network, setNetwork] = useState<Network>("MTN");
  const [ref, setRef] = useState("");
  const [receipt, setReceipt] = useState<Transaction | null>(null);

  const amt = toInt(amount);
  const q = useMemo(() => quoteLocal(rules, "Bill_Pay", network, provider, amt), [rules, network, provider, amt]);

  const recent = useQuery({
    queryKey: ["transactions", "bills"],
    queryFn: () => apiGet<TransactionList>("/transactions?transaction_type=Bill_Pay&limit=8"),
  });

  const mut = useCreateTransaction((tx) => {
    setReceipt(tx);
    setAccount(""); setCustomerName(""); setPhone(""); setAmount(""); setRef("");
  });

  const pick = (p: BillProvider) => {
    setProvider(p);
    setPlan(PROVIDERS.find((x) => x.id === p)!.plans[0]);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    mut.mutate({
      network, transaction_type: "Bill_Pay", provider, amount: amt, fee_charged: q.fee, commission_earned: q.commission,
      customer_phone: phone, reference_code: ref, account_number: account, bill_plan: plan, note: customerName,
    });
  };

  return (
    <>
      <PageHeader title={t("billsTitle")} sub={t("billsSub")} />
      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="space-y-5">
          <div>
            <div className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("chooseProvider")}</div>
            <div className="grid grid-cols-3 gap-3">
              {PROVIDERS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  data-testid={`bill-provider-${p.id.toLowerCase().replace("+", "plus")}`}
                  onClick={() => pick(p.id)}
                  className={cn(
                    "flex flex-col items-start gap-2 rounded-xl border p-4 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
                    provider === p.id ? p.color : "border-border bg-card hover:border-foreground/30",
                  )}
                >
                  <p.icon className="size-6" />
                  <div className="font-heading text-lg font-bold">{p.name}</div>
                  <div className="text-xs text-muted-foreground">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {receipt ? (
            <Card className="animate-rise p-6" data-testid="bill-receipt">
              <div className="flex items-center gap-3">
                <CheckCircle2 className="size-8 text-cash" />
                <div>
                  <div className="text-lg font-semibold">{t("billSaved")}</div>
                  <div className="text-xs text-muted-foreground">{t("receipt")} · {fmtDateTime(receipt.created_at, lang)}</div>
                </div>
              </div>
              <dl className="mt-5 grid grid-cols-2 gap-3 font-mono text-sm">
                <dt className="text-muted-foreground">{t("provider")}</dt><dd>{receipt.provider} · {receipt.bill_plan}</dd>
                <dt className="text-muted-foreground">{t(conf.accountKey)}</dt><dd data-testid="receipt-account">{receipt.account_number}</dd>
                <dt className="text-muted-foreground">{t("reference")}</dt><dd data-testid="receipt-reference">{receipt.reference_code}</dd>
                <dt className="text-muted-foreground">{t("amount")}</dt><dd>{fcfa(receipt.amount)}</dd>
                <dt className="text-muted-foreground">{t("serviceFee")}</dt><dd>{fcfa(receipt.fee_charged)}</dd>
                <dt className="text-muted-foreground">{t("commission")}</dt><dd className="text-cash">+{fcfa(receipt.commission_earned)}</dd>
              </dl>
              <Button className="mt-6 w-full" onClick={() => setReceipt(null)} data-testid="bill-new-payment-btn">{t("newPayment")}</Button>
            </Card>
          ) : (
            <Card className="p-6">
              <form onSubmit={submit} className="space-y-4" data-testid="bill-pay-form">
                <div className="space-y-1.5">
                  <Label>{t("plan")}</Label>
                  <div className="flex flex-wrap gap-2">
                    {conf.plans.map((pl) => (
                      <button key={pl} type="button" onClick={() => setPlan(pl)} data-testid={`bill-plan-${pl.toLowerCase().replace(/[^a-z]/g, "-")}`}
                        className={cn("h-9 rounded-md border px-3 text-sm font-medium transition-colors duration-150", plan === pl ? "border-primary bg-primary/15" : "border-border text-muted-foreground hover:border-foreground/30")}>
                        {pl}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>{t(conf.accountKey)}</Label>
                    <Input data-testid="bill-account-input" className="h-11 font-mono text-base tracking-wider" placeholder={conf.placeholder} value={account} onChange={(e) => setAccount(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("customerName")}</Label>
                    <Input data-testid="bill-customer-name-input" className="h-11" value={customerName} onChange={(e) => setCustomerName(e.target.value)} />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("amount")}</Label>
                    <Input data-testid="bill-amount-input" inputMode="numeric" className="h-11 font-mono text-lg font-bold" placeholder="10 000"
                      value={amount ? amt.toLocaleString("fr-FR") : ""} onChange={(e) => setAmount(e.target.value)} required />
                  </div>
                  <div className="space-y-1.5">
                    <Label>{t("customerPhone")}</Label>
                    <Input data-testid="bill-phone-input" inputMode="tel" className="h-11" placeholder="+237 6XX XX XX XX" value={phone} onChange={(e) => setPhone(e.target.value)} />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>{t("paidFrom")}</Label>
                  <NetworkPicker value={network} onChange={setNetwork} testPrefix="bill" options={["MTN", "Orange"]} />
                </div>
                <div className="space-y-1.5">
                  <Label>{t("opRef")}</Label>
                  <Input data-testid="bill-reference-input" className="font-mono" placeholder={t("refHint")} value={ref} onChange={(e) => setRef(e.target.value)} />
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs" data-testid="bill-summary">
                  <div><div className="text-muted-foreground">{t("serviceFee")}</div><div className="font-mono font-semibold">{fcfa(q.fee)}</div></div>
                  <div><div className="text-muted-foreground">{t("commission")}</div><div className="font-mono font-semibold text-cash">+{fcfa(q.commission)}</div></div>
                  <div><div className="text-muted-foreground">{t("totalToCollect")}</div><div className="font-mono font-bold" data-testid="bill-total-collect">{fcfa(amt + q.fee)}</div></div>
                </div>
                <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={mut.isPending || !amt || !account} data-testid="bill-pay-submit-btn">
                  {mut.isPending ? "…" : t("payNow")}
                </Button>
              </form>
            </Card>
          )}
        </div>

        <Card className="h-fit p-5">
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">{t("recentBills")}</div>
          <div className="mt-2 divide-y divide-border" data-testid="recent-bills-list">
            {(recent.isError ? [] : recent.data?.items ?? []).map((tx) => (
              <div key={tx.id} className="py-3" data-testid={`bill-row-${tx.id}`}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5"><ProviderBadge provider={tx.provider} /><NetworkBadge network={tx.network} /><span className="text-xs text-muted-foreground">{tx.bill_plan}</span></div>
                  <Money value={tx.amount} className="text-sm" />
                </div>
                <div className="mt-1 font-mono text-xs text-muted-foreground">{tx.account_number} · {tx.reference_code}</div>
              </div>
            ))}
            {recent.data && recent.data.items.length === 0 && <p className="py-6 text-sm text-muted-foreground">{t("noBills")}</p>}
          </div>
        </Card>
      </div>
    </>
  );
}
