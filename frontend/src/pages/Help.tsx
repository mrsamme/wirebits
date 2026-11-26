import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, LifeBuoy, MessageCircle, Send } from "lucide-react";
import { toast } from "sonner";
import PublicLayout from "@/components/kiosk/PublicLayout";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { apiGet, apiPost } from "@/lib/api";
import { errorDetail, fmtDateTime } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { ReplyIn, SupportIn, SupportTicket } from "@/lib/types";
import { cn } from "@/lib/utils";

const WHATSAPP = "14694902095";

const FAQ = {
  en: [
    ["How do transactions get into Wirebits automatically?", "Open Auto import, copy your private link, and paste it into a free SMS forwarder app on the kiosk's Android phone (filter: MobileMoney / MTN MoMo and OrangeMoney). Every confirmation SMS is then read and recorded. Use \"Try an SMS\" to check a message."],
    ["What do I type myself?", "Only the cash you count. Withdrawals and deposits update the cash on hand automatically, and each operator SMS corrects the MoMo and Orange float. The manual form is a backup for an SMS that never arrived."],
    ["Why is a commission 0?", "MTN, Orange and the bill providers set and pay commissions. Wirebits only records the commission the operator reports in its SMS; if the SMS does not mention one, it stays 0."],
    ["What is an \"SMS gap\"?", "The operator's new balance in an SMS did not match Wirebits — usually an operation that was not recorded. The float is corrected, and you can explain the gap with a short note that your owner sees."],
    ["How do I close the day?", "Go to Closing, follow the five steps and count your notes and coins. Wirebits compares counted cash with expected cash and shows balanced, surplus or shortage. Share it on WhatsApp or print it."],
    ["How do attendants sign in?", "The owner adds attendants with a PIN in My kiosks. Attendants use \"Attendant login\" with the kiosk code and their PIN. They can record operations and close the day, but cannot change settings."],
    ["How do I link my kiosks as an owner?", "In My kiosks, create a kiosk account or enter the invite code the kiosk gives you. You then see balances, closings, rankings and evening summaries for all linked kiosks."],
    ["What does Pro include and how do I pay?", "Pro (1 500 FCFA / month) removes the 50 manual transactions limit and unlocks CSV export and full reports. Go to Plan to upgrade."],
    ["How do I download my data or delete my account?", "Click \"Delete account\" under Log out. The window first offers \"Download all my data\" (transactions, closings, SMS gaps). Deleting is permanent; kiosks you manage keep their own data."],
  ],
  fr: [
    ["Comment les opérations arrivent-elles automatiquement ?", "Ouvrez Import auto, copiez votre lien privé et collez-le dans une appli gratuite de transfert de SMS sur le téléphone Android du kiosque (filtre : MobileMoney / MTN MoMo et OrangeMoney). Chaque SMS de confirmation est alors lu et enregistré. Utilisez « Tester un SMS » pour vérifier un message."],
    ["Que dois-je saisir moi-même ?", "Seulement les espèces que vous comptez. Retraits et dépôts mettent la caisse à jour automatiquement, et chaque SMS opérateur corrige le float MoMo et Orange. Le formulaire manuel sert de secours pour un SMS jamais arrivé."],
    ["Pourquoi une commission est-elle à 0 ?", "MTN, Orange et les fournisseurs de factures fixent et versent les commissions. Wirebits enregistre seulement la commission indiquée dans le SMS ; si le SMS n'en mentionne pas, elle reste à 0."],
    ["Qu'est-ce qu'un « écart SMS » ?", "Le nouveau solde indiqué par l'opérateur ne correspondait pas à Wirebits — souvent une opération non enregistrée. Le float est corrigé et vous pouvez expliquer l'écart par une courte note visible par votre propriétaire."],
    ["Comment clôturer la journée ?", "Allez dans Clôture, suivez les cinq étapes et comptez billets et pièces. Wirebits compare les espèces comptées à la caisse attendue : équilibré, excédent ou manquant. Partagez sur WhatsApp ou imprimez."],
    ["Comment les employés se connectent-ils ?", "Le propriétaire ajoute les employés avec un PIN dans Mes kiosques. Ils utilisent « Connexion employé » avec le code du kiosque et leur PIN. Ils enregistrent les opérations et clôturent, sans modifier les réglages."],
    ["Comment lier mes kiosques en tant que propriétaire ?", "Dans Mes kiosques, créez un compte kiosque ou saisissez le code d'invitation du kiosque. Vous voyez alors soldes, clôtures, classements et résumés du soir de tous vos kiosques."],
    ["Que comprend Pro et comment payer ?", "Pro (1 500 FCFA / mois) supprime la limite de 50 opérations manuelles et débloque l'export CSV et les rapports complets. Allez dans Abonnement pour passer à Pro."],
    ["Comment télécharger mes données ou supprimer mon compte ?", "Cliquez sur « Supprimer le compte » sous Déconnexion. La fenêtre propose d'abord « Télécharger toutes mes données » (opérations, clôtures, écarts SMS). La suppression est définitive ; vos kiosques gardent leurs données."],
  ],
};

function TicketThread({ tk }: { tk: SupportTicket }) {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const qc = useQueryClient();
  const [open, setOpen] = useState(tk.user_unread);
  const [msg, setMsg] = useState("");
  const send = useMutation({
    mutationFn: (b: ReplyIn) => apiPost<SupportTicket>(`/support/${tk.id}/reply`, b),
    onSuccess: () => { setMsg(""); qc.invalidateQueries({ queryKey: ["support", "mine"] }); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <li className="rounded-lg border border-border" data-testid={`support-ticket-${tk.id}`}>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" data-testid={`support-ticket-toggle-${tk.id}`}>
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", tk.status === "open" ? "bg-amber-100 text-amber-800" : "bg-cash/15 text-cash")}>
          {tk.status === "open" ? (fr ? "En cours" : "Open") : (fr ? "Répondu" : "Answered")}
        </span>
        <span className="truncate font-medium">{tk.subject}</span>
        {tk.user_unread && <span className="size-2 shrink-0 rounded-full bg-destructive" data-testid={`support-ticket-unread-${tk.id}`} />}
        <span className="ml-auto shrink-0 text-xs text-muted-foreground">{fmtDateTime(tk.created_at, lang)}</span>
      </button>
      {open && (
        <div className="space-y-2 border-t border-border px-3 py-3">
          <Bubble mine name={tk.sender} text={tk.message} at={tk.created_at} />
          {tk.replies.map((r, i) => <Bubble key={i} mine={r.author === "user"} name={r.name} text={r.message} at={r.created_at} />)}
          <form className="flex gap-2 pt-1" onSubmit={(e) => { e.preventDefault(); if (msg.trim().length >= 2) send.mutate({ message: msg }); }}>
            <Input value={msg} maxLength={2000} placeholder={fr ? "Répondre…" : "Reply…"} onChange={(e) => setMsg(e.target.value)} data-testid={`support-reply-input-${tk.id}`} />
            <Button type="submit" size="sm" disabled={msg.trim().length < 2 || send.isPending} data-testid={`support-reply-btn-${tk.id}`}><Send className="size-4" /></Button>
          </form>
        </div>
      )}
    </li>
  );
}

export function Bubble({ mine, name, text, at }: { mine: boolean; name: string; text: string; at: string }) {
  const { lang } = useI18n();
  return (
    <div className={cn("max-w-[90%] rounded-lg px-3 py-2 text-sm", mine ? "ml-auto bg-primary/10" : "bg-muted")}>
      <div className="text-[11px] font-semibold text-muted-foreground">{name} · {fmtDateTime(at, lang)}</div>
      <p className="mt-0.5 whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function ContactForm() {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const qc = useQueryClient();
  const [form, setForm] = useState<Omit<SupportIn, "lang">>({ subject: "", message: "" });
  const mine = useQuery({ queryKey: ["support", "mine"], queryFn: () => apiGet<SupportTicket[]>("/support"), refetchInterval: 30_000 });
  const hasUnread = Boolean(mine.data?.some((tk) => tk.user_unread));
  useEffect(() => {
    if (hasUnread) apiPost("/support/read").then(() => qc.invalidateQueries({ queryKey: ["support", "unread"] }));
  }, [hasUnread, qc]);
  const send = useMutation({
    mutationFn: (b: Omit<SupportIn, "lang">) => apiPost<SupportTicket>("/support", { ...b, lang } satisfies SupportIn),
    onSuccess: () => {
      setForm({ subject: "", message: "" });
      toast.success(fr ? "Message envoyé — nous répondrons par e-mail" : "Message sent — we'll reply by email");
      qc.invalidateQueries({ queryKey: ["support", "mine"] });
    },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const ok = form.subject.trim().length >= 3 && form.message.trim().length >= 10;
  return (
    <>
      <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) send.mutate(form); }} data-testid="support-form">
        <div className="space-y-1.5">
          <Label htmlFor="sup-subject">{fr ? "Sujet" : "Subject"}</Label>
          <Input id="sup-subject" maxLength={120} value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} data-testid="support-subject-input" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="sup-msg">{fr ? "Votre message" : "Your message"}</Label>
          <Textarea id="sup-msg" rows={5} maxLength={2000} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} data-testid="support-message-input" />
          <p className="text-xs text-muted-foreground">{fr ? "Nous répondons à l'adresse e-mail de votre compte." : "We reply to your account's email address."}</p>
        </div>
        <Button type="submit" disabled={!ok || send.isPending} data-testid="support-send-btn"><Send className="size-4" />{fr ? "Envoyer" : "Send"}</Button>
      </form>
      {mine.data && mine.data.length > 0 && (
        <div className="mt-5 border-t border-border pt-4" data-testid="support-my-tickets">
          <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{fr ? "Mes messages" : "My messages"}</div>
          <ul className="mt-2 space-y-3">
            {mine.data.map((tk) => <TicketThread key={tk.id} tk={tk} />)}
          </ul>
        </div>
      )}
    </>
  );
}

export default function Help() {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const me = useMe();
  const [open, setOpen] = useState<number | null>(0);
  return (
    <PublicLayout>
      <div className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">{fr ? "Aide & support" : "Help & support"}</div>
      <h1 className="mt-3 font-heading text-3xl font-bold">{fr ? "Comment pouvons-nous aider ?" : "How can we help?"}</h1>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="divide-y divide-border rounded-xl border border-border bg-card" data-testid="help-faq">
          {FAQ[lang].map(([q, a], i) => (
            <div key={i}>
              <button type="button" onClick={() => setOpen(open === i ? null : i)} className="flex w-full items-center gap-3 px-5 py-4 text-left font-medium" data-testid={`faq-q-${i}`}>
                <span className="flex-1">{q}</span>
                <ChevronDown className={cn("size-4 shrink-0 transition-transform duration-200", open === i && "rotate-180")} />
              </button>
              {open === i && <p className="px-5 pb-4 text-sm leading-relaxed text-muted-foreground" data-testid={`faq-a-${i}`}>{a}</p>}
            </div>
          ))}
        </div>

        <div className="space-y-4">
          <Card className="p-5" data-testid="help-contact-card">
            <div className="flex items-center gap-2 font-semibold"><LifeBuoy className="size-4 text-primary" />{fr ? "Contacter le support" : "Contact support"}</div>
            {me.data ? (
              <ContactForm />
            ) : (
              <p className="mt-2 text-sm text-muted-foreground">
                {fr ? "Connectez-vous pour nous écrire depuis l'application." : "Log in to send us a message from the app."}{" "}
                <Link to="/login" className="font-semibold text-primary hover:underline" data-testid="help-login-link">{fr ? "Connexion" : "Log in"}</Link>
              </p>
            )}
          </Card>
          <Card className="p-5" data-testid="help-whatsapp-card">
            <div className="font-semibold">WhatsApp</div>
            <p className="mt-1 text-sm text-muted-foreground">{fr ? "Pour une question rapide." : "For a quick question."}</p>
            <a href={`https://wa.me/${WHATSAPP}`} target="_blank" rel="noreferrer" className={cn(buttonVariants({ variant: "outline" }), "mt-3")} data-testid="help-whatsapp-btn">
              <MessageCircle className="size-4" />+1 469 490 2095
            </a>
          </Card>
        </div>
      </div>
    </PublicLayout>
  );
}
