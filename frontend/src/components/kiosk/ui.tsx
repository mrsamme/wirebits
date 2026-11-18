import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useI18n } from "@/lib/i18n";
import type { FloatType, Network, Provider } from "@/lib/types";

export interface Opt {
  value: string;
  label: string;
}

export function SimpleSelect({
  value, onChange, options, testId, className, placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Opt[];
  testId: string;
  className?: string;
  placeholder?: string;
}) {
  const labels = Object.fromEntries(options.map((o) => [o.value, o.label]));
  return (
    <Select value={value} onValueChange={(v: string) => onChange(v)}>
      <SelectTrigger data-testid={testId} className={cn("w-full", className)}>
        <SelectValue placeholder={placeholder}>{(v) => labels[v as string] ?? placeholder}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value} data-testid={`${testId}-option-${o.value.toLowerCase().replace(/[^a-z0-9]/g, "-")}`}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

const NET_STYLE: Record<Network, string> = {
  MTN: "bg-momo text-black",
  Orange: "bg-orange-money text-white",
  Other: "bg-slate-600 text-white",
};

export function NetworkBadge({ network }: { network: Network }) {
  return (
    <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold uppercase tracking-wider", NET_STYLE[network])}>
      {network === "Orange" ? "OM" : network === "MTN" ? "MTN" : "—"}
    </span>
  );
}

const PROV_STYLE: Record<Provider, string> = {
  None: "",
  ENEO: "bg-eneo text-white",
  Camwater: "bg-camwater text-white",
  "Canal+": "bg-slate-800 text-white ring-1 ring-slate-500",
};

export function ProviderBadge({ provider }: { provider: Provider }) {
  if (provider === "None") return null;
  return (
    <span className={cn("inline-flex h-5 items-center rounded px-1.5 text-[10px] font-bold tracking-wider", PROV_STYLE[provider])}>
      {provider}
    </span>
  );
}

export const FLOAT_ACCENT: Record<FloatType, { bar: string; text: string; dot: string }> = {
  Physical_Cash: { bar: "bg-cash", text: "text-cash", dot: "bg-cash" },
  MTN_MoMo_Float: { bar: "bg-momo", text: "text-momo-ink", dot: "bg-momo" },
  Orange_Money_Float: { bar: "bg-orange-money", text: "text-orange-money", dot: "bg-orange-money" },
};

export function LanguageToggle({ className }: { className?: string }) {
  const { lang, setLang } = useI18n();
  return (
    <button
      type="button"
      data-testid="fr-en-toggle-btn"
      onClick={() => setLang(lang === "fr" ? "en" : "fr")}
      className={cn(
        "inline-flex h-8 items-center rounded-md border border-border bg-muted/60 p-0.5 font-mono text-xs font-semibold transition-colors duration-150 hover:border-primary/60",
        className,
      )}
      aria-label="Toggle language"
    >
      <span className={cn("rounded px-2 py-1 transition-colors duration-150", lang === "fr" && "bg-primary text-primary-foreground")}>FR</span>
      <span className={cn("rounded px-2 py-1 transition-colors duration-150", lang === "en" && "bg-primary text-primary-foreground")}>EN</span>
    </button>
  );
}

export function Money({ value, className, testId }: { value: number; className?: string; testId?: string }) {
  const s = Math.round(value).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, "\u00a0");
  return (
    <span data-testid={testId} className={cn("font-mono font-bold tracking-tight tabular-nums", className)}>
      {s}
      <span className="ml-1 text-[0.6em] font-semibold text-muted-foreground">FCFA</span>
    </span>
  );
}

export function PageHeader({ title, sub, children }: { title: string; sub?: string; children?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold sm:text-3xl" data-testid="page-title">{title}</h1>
        {sub && <p className="mt-1 text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}
