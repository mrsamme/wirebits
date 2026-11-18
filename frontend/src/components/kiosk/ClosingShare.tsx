import { MessageCircle, Printer } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import { fcfa, fmtDate, signedFcfa } from "@/lib/format";
import type { EodClosing } from "@/lib/types";
import { cn } from "@/lib/utils";

const DENOMS: { key: string; value: number; coin: boolean }[] = [
  ...[10000, 5000, 2000, 1000, 500].map((v) => ({ key: `note_${v}`, value: v, coin: false })),
  ...[500, 100, 50, 25, 10].map((v) => ({ key: `coin_${v}`, value: v, coin: true })),
];

function useClosingText(c: EodClosing) {
  const { t, lang } = useI18n();
  const me = useMe();
  const lines = [
    `*Wirebits — ${t("closingReport")}*`,
    `${me.data?.business_name ?? ""} · ${fmtDate(c.closing_date, lang)}`,
    "",
    `${t("opening")}: ${fcfa(c.opening_cash)}`,
    `${t("cashIn")}: +${fcfa(c.cash_deposits_in)}`,
    `${t("cashOut")}: −${fcfa(c.cash_withdrawals_out)}`,
    `${t("expected")}: ${fcfa(c.expected_closing_cash)}`,
    `${t("counted")}: ${fcfa(c.actual_counted_cash)}`,
    `*${t("discrepancy")}: ${signedFcfa(c.discrepancy_shortage)} (${t(c.status)})*`,
  ];
  if (c.notes) lines.push("", `${t("notes")}: ${c.notes}`);
  return lines.join("\n").replace(/\u00a0/g, " ");
}

export function ShareButtons({ closing, onPrint, compact = false }: { closing: EodClosing; onPrint: (c: EodClosing) => void; compact?: boolean }) {
  const { t } = useI18n();
  const text = useClosingText(closing);
  const id = closing.closing_date;
  return (
    <div className="flex flex-wrap gap-2">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(text)}`}
        target="_blank"
        rel="noopener noreferrer"
        data-testid={`eod-share-whatsapp-${id}`}
        className={cn(buttonVariants({ variant: "outline", size: compact ? "icon-sm" : "default" }), "border-[#25D366]/50 text-[#25D366] hover:bg-[#25D366]/10")}
        aria-label={t("shareWhatsapp")}
      >
        <MessageCircle className="size-4" />{!compact && t("shareWhatsapp")}
      </a>
      <Button variant="outline" size={compact ? "icon-sm" : "default"} onClick={() => onPrint(closing)} data-testid={`eod-print-${id}`} aria-label={t("print")}>
        <Printer className="size-4" />{!compact && t("print")}
      </Button>
    </div>
  );
}

export function PrintReceipt({ closing }: { closing: EodClosing | null }) {
  const { t, lang } = useI18n();
  const me = useMe();
  if (!closing) return null;
  const rows: [string, string][] = [
    [t("opening"), fcfa(closing.opening_cash)],
    [t("cashIn"), `+${fcfa(closing.cash_deposits_in)}`],
    [t("cashOut"), `−${fcfa(closing.cash_withdrawals_out)}`],
    [t("expected"), fcfa(closing.expected_closing_cash)],
    [t("counted"), fcfa(closing.actual_counted_cash)],
  ];
  const bd = DENOMS.filter((d) => closing.cash_breakdown?.[d.key]);
  return (
    <div className="hidden bg-white p-6 font-mono text-[12px] text-black print:block" data-testid="eod-print-receipt">
      <div className="mx-auto max-w-[80mm]">
        <div className="text-center">
          <div className="text-base font-bold">WIREBITS</div>
          <div className="font-bold">{me.data?.business_name}</div>
          <div>{me.data?.city_region} · {me.data?.phone_number}</div>
          <div className="mt-2 border-y border-dashed border-black py-1 font-bold uppercase">{t("closingReport")}</div>
          <div className="mt-1">{fmtDate(closing.closing_date, lang)}</div>
        </div>
        <table className="mt-3 w-full">
          <tbody>
            {rows.map(([k, v]) => <tr key={k}><td className="py-0.5">{k}</td><td className="text-right">{v}</td></tr>)}
            <tr className="border-t border-dashed border-black font-bold">
              <td className="pt-1">{t("discrepancy")} ({t(closing.status)})</td>
              <td className="pt-1 text-right">{signedFcfa(closing.discrepancy_shortage)}</td>
            </tr>
          </tbody>
        </table>
        {bd.length > 0 && (
          <table className="mt-3 w-full border-t border-dashed border-black">
            <tbody>
              {bd.map((d) => (
                <tr key={d.key}>
                  <td>{d.value.toLocaleString("fr-FR")}{d.coin ? " (p)" : ""} × {closing.cash_breakdown[d.key]}</td>
                  <td className="text-right">{fcfa(d.value * closing.cash_breakdown[d.key])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {closing.notes && <p className="mt-3 border-t border-dashed border-black pt-2">{t("notes")}: {closing.notes}</p>}
        <div className="mt-6 grid grid-cols-2 gap-6 text-center text-[10px]">
          <div className="border-t border-black pt-1">{t("operator")}: {me.data?.operator_name}</div>
          <div className="border-t border-black pt-1">Signature</div>
        </div>
      </div>
    </div>
  );
}
