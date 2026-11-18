import { ApiError } from "./api";
import type { Network, RateRule, TxType, Provider } from "./types";

export function fcfa(n: number): string {
  const s = Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, "\u00a0");
  return `${s}\u00a0FCFA`;
}

export function signedFcfa(n: number): string {
  return `${n > 0 ? "+" : n < 0 ? "−" : ""}${fcfa(Math.abs(n))}`;
}

export function fmtDateTime(iso: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Douala",
  }).format(new Date(iso));
}

export function fmtDate(isoDay: string, lang: string): string {
  return new Intl.DateTimeFormat(lang === "fr" ? "fr-FR" : "en-GB", {
    weekday: "short", day: "2-digit", month: "short", year: "numeric",
  }).format(new Date(`${isoDay}T12:00:00`));
}

export function quoteLocal(rules: RateRule[] | undefined, type: TxType, network: Network, provider: Provider, amount: number) {
  const r = rules?.find((x) => x.transaction_type === type && (type === "Bill_Pay" ? x.provider === provider : x.network === network));
  if (!r || !amount) return { fee: 0, commission: 0 };
  return {
    fee: Math.round((amount * r.fee_pct) / 100 + r.fee_flat),
    commission: Math.round((amount * r.commission_pct) / 100 + r.commission_flat),
  };
}

export function errorDetail(err: unknown): string {
  if (err instanceof ApiError) {
    const body = err.body as { detail?: unknown } | null;
    const d = body?.detail;
    if (typeof d === "string") return d;
    if (Array.isArray(d) && d.length) {
      const first = d[0] as { msg?: string; loc?: unknown[] };
      const field = Array.isArray(first.loc) ? String(first.loc[first.loc.length - 1]) : "";
      return `${field ? field + ": " : ""}${first.msg ?? "Invalid input"}`;
    }
    return `Request failed (${err.status})`;
  }
  return "Network error — check your connection";
}

export function toInt(v: string): number {
  const n = parseInt(v.replace(/[^\d]/g, ""), 10);
  return Number.isFinite(n) ? n : 0;
}

export function shiftMonth(m: string, delta: number): string {
  const [y, mo] = m.split("-").map(Number);
  const d = new Date(Date.UTC(y, mo - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
