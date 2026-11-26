import { useState } from "react";
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  ArrowDownToLine, ArrowUpFromLine, BarChart3, CalendarCheck, CreditCard, LayoutDashboard, LogOut, Menu, Receipt, Store, Wallet, Undo2, ScrollText,
  Zap,
  ShieldCheck,
  LifeBuoy,
  Info,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { useMe } from "@/lib/hooks";
import { useI18n, type TKey } from "@/lib/i18n";
import { actingKiosk, endSession, setActingKiosk } from "@/lib/session";
import { ApiError, apiGet } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import type { TxType, UnreadCount } from "@/lib/types";
import { cn } from "@/lib/utils";
import TransactionForm from "./TransactionForm";
import { QuickCtx } from "./quick";
import WirebitsMark from "./WirebitsMark";
import { LanguageToggle } from "./ui";
import DeleteAccount from "./DeleteAccount";
import ChangePassword from "./ChangePassword";

const NAV: { to: string; key: TKey; icon: typeof Wallet; id: string }[] = [
  { to: "/", key: "navDashboard", icon: LayoutDashboard, id: "dashboard" },
  { to: "/ledger", key: "navLedger", icon: ScrollText, id: "ledger" },
  { to: "/bills", key: "navBills", icon: Receipt, id: "bills" },
  { to: "/float", key: "navFloat", icon: Wallet, id: "float" },
  { to: "/auto-import", key: "navAuto", icon: Zap, id: "auto-import" },
  { to: "/closing", key: "navClosing", icon: CalendarCheck, id: "closing" },
  { to: "/reports", key: "navReport", icon: BarChart3, id: "reports" },
  { to: "/subscription", key: "navPlan", icon: CreditCard, id: "subscription" },
  { to: "/kiosks", key: "navKiosks", icon: Store, id: "kiosks" },
  { to: "/admin", key: "navAdmin", icon: ShieldCheck, id: "admin" },
  { to: "/help", key: "navHelp", icon: LifeBuoy, id: "help" },
  { to: "/about", key: "navAbout", icon: Info, id: "about" },
];
// Owners viewing a linked kiosk can only read and record transactions.
const ACTING_HIDDEN = new Set(["subscription", "settings", "kiosks", "admin"]);

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5" data-testid="brand-logo-link">
      <WirebitsMark />
      <span className="leading-none">
        <span className="block font-heading text-lg font-bold">Wirebits</span>
        <span className="block text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">Mobile Money</span>
      </span>
    </Link>
  );
}

function NavItems({ onNavigate }: { onNavigate?: () => void }) {
  const { t } = useI18n();
  const acting = actingKiosk();
  const me = useMe();
  const limited = acting || me.data?.staff_name;
  const unread = useQuery({ queryKey: ["support", "unread"], queryFn: () => apiGet<UnreadCount>("/support/unread"), enabled: Boolean(me.data), refetchInterval: 60_000 });
  return (
    <nav className="flex flex-col gap-1">
      {NAV.filter((n) => (!limited || !ACTING_HIDDEN.has(n.id)) && (n.id !== "admin" || me.data?.is_admin)).map((n) => (
        <NavLink
          key={n.to}
          to={n.to}
          end={n.to === "/"}
          onClick={onNavigate}
          data-testid={`nav-${n.id}-link`}
          className={({ isActive }) =>
            cn(
              "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-[background-color,color] duration-150",
              isActive ? "bg-primary/15 text-foreground shadow-[inset_3px_0_0_var(--primary)]" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )
          }
        >
          <n.icon className="size-4" />
          {t(n.key)}
          {n.id === "help" && (unread.data?.count ?? 0) > 0 && (
            <span className="ml-auto rounded-full bg-destructive px-1.5 font-mono text-[10px] font-bold text-white" data-testid="nav-help-unread-badge">{unread.data?.count}</span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

export default function AppShell() {
  const { t } = useI18n();
  const me = useMe();
  const loc = useLocation();
  const navigate = useNavigate();
  const [quick, setQuick] = useState<TxType | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const acting = actingKiosk();

  if (me.error instanceof ApiError && me.error.status === 401) {
    return <Navigate to="/login" replace state={{ from: loc.pathname }} />;
  }
  const profile = me.data;
  const plan = profile?.subscription_status ?? "free";

  const openQuick = (ty: TxType) => {
    if (ty === "Bill_Pay") navigate("/bills");
    else setQuick(ty);
  };

  return (
    <QuickCtx.Provider value={openQuick}>
      <div className="min-h-dvh bg-background print:min-h-0 print:bg-white">
        {/* desktop sidebar */}
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-sidebar-border bg-sidebar p-5 lg:flex print:hidden">
          <Logo />
          <div className="mt-8 flex-1"><NavItems /></div>
          <div className="space-y-3 border-t border-sidebar-border pt-4">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold" data-testid="sidebar-business-name">{profile?.business_name ?? "—"}</div>
              <div className="truncate text-xs text-muted-foreground">{profile?.staff_name ? `${t("attendant")}: ${profile.staff_name}` : profile?.operator_name} · {profile?.city_region}</div>
            </div>
            <button
              type="button"
              onClick={() => endSession()}
              data-testid="logout-btn"
              className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive"
            >
              <LogOut className="size-4" /> {t("logout")}
            </button>
            {!profile?.staff_name && <><ChangePassword testPrefix="sidebar" /><DeleteAccount testPrefix="sidebar" /></>}
          </div>
        </aside>

        {/* header */}
        <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-xl lg:pl-64 print:hidden">
          <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
            <button type="button" className="lg:hidden" onClick={() => setMenuOpen(true)} data-testid="mobile-menu-btn" aria-label="Menu">
              <Menu className="size-5" />
            </button>
            <div className="lg:hidden"><Logo /></div>
            <div className="ml-auto flex items-center gap-2">
              {profile?.staff_name && (
                <span className="rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-foreground" data-testid="header-staff-badge">{t("attendant")}: {profile.staff_name}</span>
              )}
              <Link to="/subscription" data-testid="header-plan-badge">
                <Badge variant={plan === "pro" ? "default" : "outline"} className={cn("font-mono uppercase", plan === "pro" && "bg-momo text-black")}>
                  {plan === "pro" ? t("pro") : t("free")}
                </Badge>
              </Link>
              <LanguageToggle />
            </div>
          </div>
        </header>

        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <SheetContent side="left" className="w-72 p-5">
            <SheetHeader className="p-0"><SheetTitle><Logo /></SheetTitle></SheetHeader>
            <div className="mt-6"><NavItems onNavigate={() => setMenuOpen(false)} /></div>
            <div className="mt-auto border-t border-border pt-4">
              <div className="text-sm font-semibold">{profile?.business_name}</div>
              <button type="button" onClick={() => endSession()} data-testid="mobile-logout-btn" className="mt-3 flex items-center gap-2 text-sm text-destructive">
                <LogOut className="size-4" /> {t("logout")}
              </button>
              {!profile?.staff_name && <><ChangePassword testPrefix="mobile" /><DeleteAccount testPrefix="mobile" /></>}
            </div>
          </SheetContent>
        </Sheet>

        {acting && (
          <div className="sticky top-14 z-10 border-b border-primary/30 bg-primary/10 px-4 py-2 backdrop-blur lg:pl-[calc(16rem+1.5rem)] print:hidden" data-testid="acting-banner">
            <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-2 text-sm">
              <Store className="size-4 text-primary" />
              <span>{t("actingAs")} <strong data-testid="acting-kiosk-name">{acting.name}</strong></span>
              <span className="text-xs text-muted-foreground">· {t("actingHint")}</span>
              <button type="button" onClick={() => setActingKiosk(null, "/kiosks")} data-testid="acting-back-btn"
                className="ml-auto inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition-opacity duration-150 hover:opacity-90">
                <Undo2 className="size-3.5" />{t("backToMine")}
              </button>
            </div>
          </div>
        )}

        <main key={loc.pathname} className="animate-rise px-4 pb-28 pt-6 sm:px-6 lg:pl-[calc(16rem+2rem)] lg:pr-8 lg:pb-12 print:animate-none print:p-0">
          <div className="mx-auto max-w-7xl"><Outlet /></div>
        </main>

        {/* mobile quick-action bar */}
        <div className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-3 gap-2 border-t border-border bg-background/90 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xl lg:hidden print:hidden">
          <button type="button" data-testid="mobile-quick-deposit-btn" onClick={() => openQuick("Deposit")} className="flex flex-col items-center gap-0.5 rounded-lg bg-cash/15 py-2 text-[11px] font-semibold text-cash">
            <ArrowDownToLine className="size-4" />{t("Deposit")}
          </button>
          <button type="button" data-testid="mobile-quick-cashout-btn" onClick={() => openQuick("Withdrawal")} className="flex flex-col items-center gap-0.5 rounded-lg bg-orange-money/15 py-2 text-[11px] font-semibold text-orange-money">
            <ArrowUpFromLine className="size-4" />{t("Withdrawal")}
          </button>
          <button type="button" data-testid="mobile-quick-bill-btn" onClick={() => openQuick("Bill_Pay")} className="flex flex-col items-center gap-0.5 rounded-lg bg-eneo/15 py-2 text-[11px] font-semibold text-eneo">
            <Receipt className="size-4" />{t("navBills")}
          </button>
        </div>

        <Dialog open={quick !== null} onOpenChange={(o) => !o && setQuick(null)}>
          <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg" data-testid="quick-tx-modal">
            <DialogHeader>
              <DialogTitle>{quick === "Withdrawal" ? t("logCashOut") : t("logDeposit")}</DialogTitle>
              <DialogDescription>{t("newTx")}</DialogDescription>
            </DialogHeader>
            {quick && <TransactionForm key={quick} initialType={quick} testPrefix="quick-tx" onDone={() => setQuick(null)} />}
          </DialogContent>
        </Dialog>
      </div>
    </QuickCtx.Provider>
  );
}
