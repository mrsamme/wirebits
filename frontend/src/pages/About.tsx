import { Link } from "react-router-dom";
import { BarChart3, Bell, CalendarCheck, MessageSquareText, ShieldCheck, Store, Users, Wallet } from "lucide-react";
import PublicLayout from "@/components/kiosk/PublicLayout";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

type Block = { icon: typeof Wallet; title: string; body: string };

const CONTENT = {
  en: {
    kicker: "About Wirebits",
    title: "The bookkeeping notebook for mobile money kiosks — on your phone.",
    lead: "Wirebits shows kiosk operators and owners in Cameroon everything that happens at their kiosk: every MTN Mobile Money and Orange Money operation, every bill payment, the cash in the drawer, and the result of each day. It is a record and insight tool — it never moves money and never decides commissions.",
    whatTitle: "What Wirebits does",
    what: [
      { icon: MessageSquareText, title: "Records every transaction automatically", body: "The kiosk phone forwards the MTN MoMo and Orange Money confirmation SMS to Wirebits. Each deposit, withdrawal and airtime sale is read and written into the journal — amount, customer number, transaction ID and the commission the operator reports. A direct operator API connection is ready for when MTN and Orange grant access. A manual form remains as a backup." },
      { icon: Wallet, title: "Keeps cash and e-float up to date", body: "The only thing you type is the cash you count. Withdrawals lower the cash on hand, deposits raise it, and each operator SMS corrects the MoMo and Orange float to the operator's own balance." },
      { icon: CalendarCheck, title: "Closes the day in five steps", body: "Opening cash, the day's movements, expected cash, a banknote and coin counter, and the result: balanced, surplus or shortage. The closing can be shared on WhatsApp or printed for the owner." },
      { icon: Bell, title: "Warns before problems grow", body: "Low-balance warnings for cash, MTN and Orange, an immediate email when a day closes short, and a flag when an operator SMS shows a balance that does not match — so a missed operation is explained the same day." },
      { icon: BarChart3, title: "Turns activity into insight", body: "Daily and weekly commission charts by network, a monthly report with shortages and best days, and exports of all your data." },
      { icon: Store, title: "One view for owners of several kiosks", body: "Owners link their kiosks and see balances, closings, rankings by profit and shortages, attendant performance, an evening summary email and a Monday digest." },
      { icon: Users, title: "Knows who did what", body: "Attendants sign in with a short PIN, so every transaction and closing shows who recorded it." },
    ] as Block[],
    rulesTitle: "What Wirebits does not do",
    rules: [
      "It does not send, receive or hold money. All operations happen at MTN, Orange and the bill providers.",
      "It does not set commissions or fees. Those are fixed and paid by MTN, Orange, ENEO, Camwater and Canal+; Wirebits only shows the figures they report.",
      "It never shares one account's data with another. Each kiosk sees only its own books; owners see only kiosks linked to them.",
    ],
    plansTitle: "Plans",
    plans: "Free: up to 50 manual transactions per month. Pro (1 500 FCFA / month): unlimited, CSV export and full reports. Automatically imported operator transactions are always recorded.",
    privacyTitle: "Your data",
    privacy: "Passwords are encrypted, sessions are protected, and you can download all your data or delete your account at any time from the app.",
    cta: "Create a free account",
    help: "Questions? Visit the help page",
  },
  fr: {
    kicker: "À propos de Wirebits",
    title: "Le cahier de comptes des kiosques mobile money — dans votre téléphone.",
    lead: "Wirebits montre aux opérateurs et propriétaires de kiosques au Cameroun tout ce qui se passe au kiosque : chaque opération MTN Mobile Money et Orange Money, chaque paiement de facture, les espèces en caisse et le résultat de chaque journée. C'est un outil d'enregistrement et d'analyse — il ne déplace jamais d'argent et ne fixe jamais les commissions.",
    whatTitle: "Ce que fait Wirebits",
    what: [
      { icon: MessageSquareText, title: "Enregistre chaque opération automatiquement", body: "Le téléphone du kiosque transfère les SMS de confirmation MTN MoMo et Orange Money à Wirebits. Chaque dépôt, retrait et vente de crédit est lu et inscrit au journal — montant, numéro client, ID de transaction et commission indiquée par l'opérateur. La connexion directe aux API des opérateurs est prête pour quand MTN et Orange donneront l'accès. Un formulaire manuel reste disponible en secours." },
      { icon: Wallet, title: "Tient les espèces et le float à jour", body: "La seule chose que vous saisissez, ce sont les espèces comptées. Les retraits diminuent la caisse, les dépôts l'augmentent, et chaque SMS opérateur corrige le float MoMo et Orange au solde de l'opérateur." },
      { icon: CalendarCheck, title: "Clôture la journée en cinq étapes", body: "Fonds de caisse, mouvements du jour, caisse attendue, compteur de billets et pièces, et résultat : équilibré, excédent ou manquant. La clôture se partage sur WhatsApp ou s'imprime pour le propriétaire." },
      { icon: Bell, title: "Prévient avant que les problèmes grossissent", body: "Alertes de solde bas pour espèces, MTN et Orange, e-mail immédiat quand une journée se clôture avec un manquant, et signalement quand un SMS opérateur montre un solde différent — pour expliquer une opération manquée le jour même." },
      { icon: BarChart3, title: "Transforme l'activité en analyses", body: "Graphiques des commissions par réseau, rapport mensuel avec manquants et meilleurs jours, et export de toutes vos données." },
      { icon: Store, title: "Une seule vue pour les propriétaires de plusieurs kiosques", body: "Les propriétaires lient leurs kiosques et voient soldes, clôtures, classements par bénéfice et manquants, performance des employés, un e-mail du soir et un bilan le lundi." },
      { icon: Users, title: "Sait qui a fait quoi", body: "Les employés se connectent avec un code PIN court : chaque opération et clôture indique qui l'a enregistrée." },
    ] as Block[],
    rulesTitle: "Ce que Wirebits ne fait pas",
    rules: [
      "Il n'envoie, ne reçoit et ne garde aucun argent. Toutes les opérations se font chez MTN, Orange et les fournisseurs de factures.",
      "Il ne fixe ni commissions ni frais. Ils sont fixés et versés par MTN, Orange, ENEO, Camwater et Canal+ ; Wirebits affiche seulement les montants qu'ils communiquent.",
      "Il ne partage jamais les données d'un compte avec un autre. Chaque kiosque ne voit que ses comptes ; un propriétaire ne voit que ses kiosques liés.",
    ],
    plansTitle: "Formules",
    plans: "Gratuit : jusqu'à 50 opérations manuelles par mois. Pro (1 500 FCFA / mois) : illimité, export CSV et rapports complets. Les opérations importées automatiquement sont toujours enregistrées.",
    privacyTitle: "Vos données",
    privacy: "Les mots de passe sont chiffrés, les sessions protégées, et vous pouvez télécharger toutes vos données ou supprimer votre compte à tout moment depuis l'application.",
    cta: "Créer un compte gratuit",
    help: "Des questions ? Consultez la page d'aide",
  },
};

export default function About() {
  const { lang } = useI18n();
  const c = CONTENT[lang];
  return (
    <PublicLayout>
      <section className="max-w-3xl" data-testid="about-hero">
        <div className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">{c.kicker}</div>
        <h1 className="mt-3 font-heading text-3xl font-bold leading-tight sm:text-4xl">{c.title}</h1>
        <p className="mt-4 text-base leading-relaxed text-muted-foreground">{c.lead}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link to="/signup" className={buttonVariants()} data-testid="about-signup-btn">{c.cta}</Link>
          <Link to="/help" className={buttonVariants({ variant: "outline" })} data-testid="about-help-btn">{c.help}</Link>
        </div>
      </section>

      <h2 className="mt-14 font-heading text-xl font-bold">{c.whatTitle}</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2" data-testid="about-features">
        {c.what.map((b, i) => (
          <Card key={i} className={i === 0 ? "p-5 md:col-span-2" : "p-5"}>
            <div className="flex items-center gap-2 font-semibold"><b.icon className="size-4 text-primary" />{b.title}</div>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{b.body}</p>
          </Card>
        ))}
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <Card className="p-5" data-testid="about-rules">
          <div className="flex items-center gap-2 font-semibold"><ShieldCheck className="size-4 text-primary" />{c.rulesTitle}</div>
          <ul className="mt-3 space-y-2 text-sm leading-relaxed text-muted-foreground">{c.rules.map((r, i) => <li key={i}>• {r}</li>)}</ul>
        </Card>
        <div className="space-y-4">
          <Card className="p-5"><div className="font-semibold">{c.plansTitle}</div><p className="mt-2 text-sm text-muted-foreground">{c.plans}</p></Card>
          <Card className="p-5"><div className="font-semibold">{c.privacyTitle}</div><p className="mt-2 text-sm text-muted-foreground">{c.privacy}</p></Card>
        </div>
      </div>
    </PublicLayout>
  );
}
