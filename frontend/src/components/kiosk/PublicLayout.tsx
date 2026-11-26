import { Link, NavLink } from "react-router-dom";
import { useI18n } from "@/lib/i18n";
import { useMe } from "@/lib/hooks";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import WirebitsMark from "./WirebitsMark";
import { LanguageToggle } from "./ui";

export default function PublicLayout({ children }: { children: React.ReactNode }) {
  const { lang } = useI18n();
  const me = useMe();
  const fr = lang === "fr";
  const link = ({ isActive }: { isActive: boolean }) =>
    cn("rounded-lg px-3 py-1.5 text-sm font-medium transition-colors duration-150", isActive ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground");
  return (
    <div className="min-h-screen bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-5 py-3">
          <Link to="/about" className="flex items-center gap-2.5" data-testid="public-brand-link">
            <WirebitsMark />
            <span className="font-heading text-lg font-bold">Wirebits</span>
          </Link>
          <nav className="ml-4 hidden gap-1 sm:flex">
            <NavLink to="/about" className={link} data-testid="public-about-link">{fr ? "À propos" : "About"}</NavLink>
            <NavLink to="/help" className={link} data-testid="public-help-link">{fr ? "Aide" : "Help"}</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <LanguageToggle />
            <Link to={me.data ? "/" : "/login"} className={buttonVariants({ size: "sm" })} data-testid="public-open-app-btn">
              {me.data ? (fr ? "Ouvrir l'app" : "Open app") : (fr ? "Connexion" : "Log in")}
            </Link>
          </div>
        </div>
        <nav className="flex gap-1 px-5 pb-2 sm:hidden">
          <NavLink to="/about" className={link}>{fr ? "À propos" : "About"}</NavLink>
          <NavLink to="/help" className={link}>{fr ? "Aide" : "Help"}</NavLink>
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10">{children}</main>
      <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">© {new Date().getFullYear()} Wirebits · Douala · Yaoundé</footer>
    </div>
  );
}
