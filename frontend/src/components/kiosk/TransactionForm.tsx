import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useCreateTransaction, useRates } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { quoteLocal, toInt, fcfa } from "@/lib/format";
import type { Network, Transaction, TxType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SimpleSelect } from "./ui";

const NETWORKS: Network[] = ["MTN", "Orange", "Other"];
const TYPES: TxType[] = ["Deposit", "Withdrawal", "Airtime", "Data"];

export function NetworkPicker({ value, onChange, testPrefix, options = NETWORKS }: {
  value: Network; onChange: (n: Network) => void; testPrefix: string; options?: Network[];
}) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {options.map((n) => (
        <button
          key={n}
          type="button"
          data-testid={`${testPrefix}-network-${n.toLowerCase()}`}
          onClick={() => onChange(n)}
          className={cn(
            "h-10 rounded-md border text-sm font-semibold transition-[background-color,border-color,color] duration-150",
            value === n
              ? n === "MTN" ? "border-momo bg-momo text-black" : n === "Orange" ? "border-orange-money bg-orange-money text-white" : "border-primary bg-primary text-primary-foreground"
              : "border-border bg-muted/40 text-muted-foreground hover:border-foreground/30 hover:text-foreground",
          )}
        >
          {n === "Orange" ? "Orange Money" : n === "MTN" ? "MTN MoMo" : "Other"}
        </button>
      ))}
    </div>
  );
}

export default function TransactionForm({ initialType = "Deposit", onDone, testPrefix = "tx-form" }: {
  initialType?: TxType; onDone?: (tx: Transaction) => void; testPrefix?: string;
}) {
  const { t } = useI18n();
  const { data: rates } = useRates();
  const rules = rates?.rules;
  const [network, setNetwork] = useState<Network>("MTN");
  const [type, setType] = useState<TxType>(initialType === "Bill_Pay" ? "Deposit" : initialType);
  const [amount, setAmount] = useState("");
  const [fee, setFee] = useState<string | null>(null);
  const [com, setCom] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [ref, setRef] = useState("");
  const [note, setNote] = useState("");

  const amt = toInt(amount);
  const q = useMemo(() => quoteLocal(rules, type, network, "None", amt), [rules, type, network, amt]);
  const feeVal = fee === null ? q.fee : toInt(fee);
  const comVal = com === null ? q.commission : toInt(com);

  const reset = () => {
    setAmount(""); setFee(null); setCom(null); setPhone(""); setRef(""); setNote("");
  };
  const mut = useCreateTransaction((tx) => { reset(); onDone?.(tx); });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!amt) return;
    mut.mutate({
      network, transaction_type: type, provider: "None", amount: amt, fee_charged: feeVal, commission_earned: comVal,
      customer_phone: phone, reference_code: ref, account_number: "", bill_plan: "", note,
    });
  };

  const cashSign = type === "Withdrawal" ? "−" : "+";
  const floatSign = type === "Withdrawal" ? "+" : "−";

  return (
    <form onSubmit={submit} className="space-y-4" data-testid={`${testPrefix}`}>
      <div className="space-y-1.5">
        <Label>{t("network")}</Label>
        <NetworkPicker value={network} onChange={(n) => { setNetwork(n); setFee(null); setCom(null); }} testPrefix={testPrefix} />
      </div>
      <div className="space-y-1.5">
        <Label>{t("type")}</Label>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {TYPES.map((ty) => (
            <button
              key={ty}
              type="button"
              data-testid={`${testPrefix}-type-${ty.toLowerCase()}`}
              onClick={() => { setType(ty); setFee(null); setCom(null); }}
              className={cn(
                "h-9 rounded-md border px-2 text-xs font-semibold transition-[background-color,border-color] duration-150",
                type === ty ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground hover:border-foreground/30",
              )}
            >
              {t(ty)}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${testPrefix}-amount`}>{t("amount")}</Label>
        <Input
          id={`${testPrefix}-amount`}
          data-testid={`${testPrefix}-amount-input`}
          inputMode="numeric"
          placeholder="25 000"
          value={amount ? toInt(amount).toLocaleString("fr-FR") : ""}
          onChange={(e) => setAmount(e.target.value)}
          className="h-12 font-mono text-xl font-bold"
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="flex items-center justify-between">{t("fee")}{fee === null && <span className="text-[10px] text-primary">{t("autoCalc")}</span>}</Label>
          <Input data-testid={`${testPrefix}-fee-input`} inputMode="numeric" className="font-mono" value={String(feeVal)} onChange={(e) => setFee(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label className="flex items-center justify-between">{t("commission")}{com === null && <span className="text-[10px] text-primary">{t("autoCalc")}</span>}</Label>
          <Input data-testid={`${testPrefix}-commission-input`} inputMode="numeric" className="font-mono text-cash" value={String(comVal)} onChange={(e) => setCom(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label>{t("customerPhone")}</Label>
          <Input data-testid={`${testPrefix}-phone-input`} inputMode="tel" placeholder="+237 6XX XX XX XX" value={phone} onChange={(e) => setPhone(e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label>{t("reference")}</Label>
          <Input data-testid={`${testPrefix}-reference-input`} placeholder={t("refHint")} value={ref} onChange={(e) => setRef(e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label>{t("note")}</Label>
        <Input data-testid={`${testPrefix}-note-input`} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {amt > 0 && (
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs" data-testid={`${testPrefix}-impact`}>
          <div>
            <div className="text-muted-foreground">{t("cashEffect")}</div>
            <div className={type === "Withdrawal" ? "text-destructive" : "text-cash"}>{cashSign}{fcfa(amt)}</div>
          </div>
          {network !== "Other" && (
            <div>
              <div className="text-muted-foreground">{t("floatEffect")} {network}</div>
              <div className={type === "Withdrawal" ? "text-cash" : "text-destructive"}>{floatSign}{fcfa(amt)}</div>
            </div>
          )}
        </div>
      )}
      <Button type="submit" size="lg" className="h-12 w-full text-base font-semibold" disabled={mut.isPending || !amt} data-testid={`${testPrefix}-submit-btn`}>
        {mut.isPending ? "…" : t("save")}
      </Button>
    </form>
  );
}

export function useTypeOptions() {
  const { t } = useI18n();
  return [...TYPES, "Bill_Pay" as TxType].map((ty) => ({ value: ty, label: t(ty) }));
}

export { SimpleSelect };
