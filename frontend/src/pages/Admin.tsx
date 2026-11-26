import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Inbox, Search, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageHeader } from "@/components/kiosk/ui";
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from "@/lib/api";
import { errorDetail, fmtDateTime } from "@/lib/format";
import { useMe } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";
import type { ReplyTemplate, ReplyTemplateIn, AdminAccount, AdminStats, ReplyIn, SupportTicket, TicketStatusIn } from "@/lib/types";
import { Bubble } from "@/pages/Help";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

/** Pick the template version matching the language the user wrote in; French when no English text exists. */
function templateText(tp: ReplyTemplate, ticketLang: "fr" | "en") {
  return ticketLang === "en" && tp.body_en.trim() ? tp.body_en : tp.body;
}

function AdminReply({ id, ticketLang }: { id: string; ticketLang: "fr" | "en" }) {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const templates = useQuery({ queryKey: ["admin", "templates"], queryFn: () => apiGet<ReplyTemplate[]>("/admin/templates") });
  const send = useMutation({
    mutationFn: (b: ReplyIn) => apiPost<SupportTicket>(`/admin/support/${id}/reply`, b),
    onSuccess: () => { setMsg(""); toast.success(fr ? "Réponse envoyée" : "Reply sent"); qc.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <>
    {(templates.data?.length ?? 0) > 0 && (
      <div className="mt-2 flex flex-wrap gap-1.5" data-testid={`admin-templates-${id}`}>
        {templates.data?.map((tp) => (
          <button key={tp.id} type="button" onClick={() => setMsg(templateText(tp, ticketLang))} title={templateText(tp, ticketLang)}
            className="rounded-full border border-border bg-muted/40 px-2.5 py-0.5 text-xs transition-colors duration-150 hover:border-primary/50 hover:text-primary"
            data-testid={`admin-template-chip-${id}-${tp.id}`}>{tp.title}</button>
        ))}
      </div>
    )}
    <form className="mt-2 flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (msg.trim().length >= 2) send.mutate({ message: msg }); }}>
      <Textarea rows={2} value={msg} maxLength={2000} placeholder={fr ? "Répondre dans Wirebits…" : "Reply in Wirebits…"} onChange={(e) => setMsg(e.target.value)} data-testid={`admin-reply-input-${id}`} />
      <Button type="submit" size="sm" disabled={msg.trim().length < 2 || send.isPending} data-testid={`admin-reply-btn-${id}`}>{fr ? "Répondre" : "Reply"}</Button>
    </form>
    </>
  );
}

function TemplateRow({ tp }: { tp: ReplyTemplate }) {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState<ReplyTemplateIn>({ title: tp.title, body: tp.body, body_en: tp.body_en });
  const save = useMutation({
    mutationFn: (b: ReplyTemplateIn) => apiPut<ReplyTemplate>(`/admin/templates/${tp.id}`, b),
    onSuccess: () => { setEdit(false); qc.invalidateQueries({ queryKey: ["admin", "templates"] }); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const del = useMutation({
    mutationFn: () => apiDelete<{ ok: boolean }>(`/admin/templates/${tp.id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin", "templates"] }),
    onError: (e) => toast.error(errorDetail(e)),
  });
  if (edit) {
    return (
      <li className="space-y-2 py-3" data-testid={`admin-template-row-${tp.id}`}>
        <Input maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid={`admin-template-edit-title-${tp.id}`} />
        <Textarea rows={2} maxLength={2000} placeholder="Français" value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid={`admin-template-edit-fr-${tp.id}`} />
        <Textarea rows={2} maxLength={2000} placeholder="English" value={f.body_en} onChange={(e) => setF({ ...f, body_en: e.target.value })} data-testid={`admin-template-edit-en-${tp.id}`} />
        <div className="flex gap-2">
          <Button size="sm" disabled={f.title.trim().length < 2 || f.body.trim().length < 5 || save.isPending} onClick={() => save.mutate(f)} data-testid={`admin-template-save-${tp.id}`}>{fr ? "Enregistrer" : "Save"}</Button>
          <Button size="sm" variant="ghost" onClick={() => { setEdit(false); setF({ title: tp.title, body: tp.body, body_en: tp.body_en }); }}>{fr ? "Annuler" : "Cancel"}</Button>
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-start gap-3 py-2" data-testid={`admin-template-row-${tp.id}`}>
      <div className="min-w-0 flex-1">
        <div className="text-sm font-semibold">{tp.title}</div>
        <p className="line-clamp-2 text-xs text-muted-foreground"><b className="font-mono">FR</b> {tp.body}</p>
        <p className="line-clamp-2 text-xs text-muted-foreground" data-testid={`admin-template-en-${tp.id}`}>
          <b className="font-mono">EN</b> {tp.body_en || <span className="italic text-amber-700">{fr ? "pas de version anglaise — le français sera utilisé" : "no English version — French will be used"}</span>}
        </p>
      </div>
      <Button size="sm" variant="ghost" onClick={() => setEdit(true)} data-testid={`admin-template-edit-${tp.id}`}>{fr ? "Modifier" : "Edit"}</Button>
      <Button size="sm" variant="ghost" disabled={del.isPending} onClick={() => del.mutate()} data-testid={`admin-template-delete-${tp.id}`}>{fr ? "Supprimer" : "Delete"}</Button>
    </li>
  );
}

function TemplatesCard() {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const qc = useQueryClient();
  const empty: ReplyTemplateIn = { title: "", body: "", body_en: "" };
  const [f, setF] = useState<ReplyTemplateIn>(empty);
  const list = useQuery({ queryKey: ["admin", "templates"], queryFn: () => apiGet<ReplyTemplate[]>("/admin/templates") });
  const add = useMutation({
    mutationFn: (b: ReplyTemplateIn) => apiPost<ReplyTemplate>("/admin/templates", b),
    onSuccess: () => { setF(empty); qc.invalidateQueries({ queryKey: ["admin", "templates"] }); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <Card className="mt-4 p-5" data-testid="admin-templates-card">
      <div className="font-semibold">{fr ? "Réponses toutes prêtes" : "Ready-made replies"}</div>
      <p className="text-sm text-muted-foreground">{fr ? "Touchez une réponse sous un message : la version française ou anglaise est choisie selon la langue de l'utilisateur." : "Tap a reply under a message: the French or English version is picked from the language the user wrote in."}</p>
      <ul className="mt-3 divide-y divide-border">{list.data?.map((tp) => <TemplateRow key={tp.id} tp={tp} />)}</ul>
      <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate(f); }}>
        <Input placeholder={fr ? "Titre" : "Title"} maxLength={60} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} data-testid="admin-template-title-input" />
        <div className="grid gap-2 sm:grid-cols-2">
          <Textarea rows={2} placeholder={fr ? "Texte en français" : "French text"} maxLength={2000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} data-testid="admin-template-body-input" />
          <Textarea rows={2} placeholder={fr ? "Texte en anglais (facultatif)" : "English text (optional)"} maxLength={2000} value={f.body_en} onChange={(e) => setF({ ...f, body_en: e.target.value })} data-testid="admin-template-body-en-input" />
        </div>
        <Button type="submit" className="justify-self-start" disabled={f.title.trim().length < 2 || f.body.trim().length < 5 || add.isPending} data-testid="admin-template-add-btn">{fr ? "Ajouter" : "Add"}</Button>
      </form>
    </Card>
  );
}

function Stat({ label, value, sub, testId, accent }: { label: string; value: number | string; sub?: string; testId: string; accent?: boolean }) {
  return (
    <Card className={cn("p-4", accent && "border-cash/40 bg-cash/5")}>
      <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 font-mono text-3xl font-bold" data-testid={testId}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

export default function Admin() {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const me = useMe();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const enabled = Boolean(me.data?.is_admin);
  const stats = useQuery({ queryKey: ["admin", "stats"], queryFn: () => apiGet<AdminStats>("/admin/stats"), enabled, refetchInterval: 30_000 });
  const accounts = useQuery({
    queryKey: ["admin", "accounts", q],
    queryFn: () => apiGet<AdminAccount[]>(`/admin/accounts${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ""}`),
    enabled, refetchInterval: 30_000,
  });
  const tickets = useQuery({ queryKey: ["admin", "support"], queryFn: () => apiGet<SupportTicket[]>("/admin/support"), enabled });
  const setStatus = useMutation({
    mutationFn: ({ id, body }: { id: string; body: TicketStatusIn }) => apiPatch<SupportTicket>(`/admin/support/${id}`, body),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin"] }); },
    onError: (e) => toast.error(errorDetail(e)),
  });

  if (me.data && !me.data.is_admin) return <Navigate to="/" replace />;
  const s = stats.data;
  const max = Math.max(1, ...(s?.signups_by_day.map((d) => d.count) ?? [1]));

  return (
    <>
      <PageHeader title={fr ? "Administration" : "Admin"} sub={fr ? "Utilisation de Wirebits par tous les comptes — visible par vous seul" : "Wirebits usage across all accounts — visible only to you"} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label={fr ? "En ligne maintenant" : "Online now"} value={s?.online_now ?? "…"} sub={fr ? "actifs ces 5 dernières min" : "active in the last 5 min"} testId="admin-online-now" accent />
        <Stat label={fr ? "Actifs aujourd'hui" : "Active today"} value={s?.active_today ?? "…"} sub={`${s?.active_7d ?? "…"} ${fr ? "sur 7 jours" : "in 7 days"}`} testId="admin-active-today" />
        <Stat label={fr ? "Comptes" : "Accounts"} value={s?.total_accounts ?? "…"} sub={s ? `${s.owners} ${fr ? "propriétaires" : "owners"} · ${s.kiosks} ${fr ? "kiosques" : "kiosks"}` : ""} testId="admin-total-accounts" />
        <Stat label={fr ? "Inscriptions" : "Sign-ups"} value={s?.signups_today ?? "…"} sub={s ? `${fr ? "aujourd'hui" : "today"} · ${s.signups_7d} / 7j · ${s.signups_30d} / 30j` : ""} testId="admin-signups-today" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-5" data-testid="admin-signups-chart">
          <div className="flex items-center gap-2 font-semibold"><UserPlus className="size-4 text-primary" />{fr ? "Inscriptions — 14 derniers jours" : "Sign-ups — last 14 days"}</div>
          <div className="mt-4 flex h-32 items-end gap-1.5">
            {s?.signups_by_day.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`${d.date}: ${d.count}`}>
                <span className="font-mono text-[10px] text-muted-foreground">{d.count || ""}</span>
                <div className="w-full rounded-t bg-primary/70 transition-[height] duration-300" style={{ height: `${(d.count / max) * 100}%`, minHeight: d.count ? 4 : 1 }} />
                <span className="font-mono text-[9px] text-muted-foreground">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 font-semibold"><Activity className="size-4 text-primary" />{fr ? "Formules" : "Plans"}</div>
          <div className="mt-4 flex items-end gap-6">
            <div><div className="font-mono text-2xl font-bold" data-testid="admin-free-count">{s?.free ?? "…"}</div><div className="text-xs text-muted-foreground">{fr ? "Gratuit" : "Free"}</div></div>
            <div><div className="font-mono text-2xl font-bold text-cash" data-testid="admin-pro-count">{s?.pro ?? "…"}</div><div className="text-xs text-muted-foreground">Pro</div></div>
            <div><div className="font-mono text-2xl font-bold text-amber-600" data-testid="admin-open-tickets">{s?.open_tickets ?? "…"}</div><div className="text-xs text-muted-foreground">{fr ? "Messages ouverts" : "Open messages"}</div></div>
          </div>
        </Card>
      </div>

      <Card className="mt-4 p-5" data-testid="admin-support-card">
        <div className="flex items-center gap-2 font-semibold"><Inbox className="size-4 text-primary" />{fr ? "Messages de support" : "Support messages"}</div>
        <p className="text-sm text-muted-foreground">{fr ? "Répondez ici : l'utilisateur lit la réponse dans Wirebits (Aide & support) et reçoit un e-mail. Répondre marque le message comme traité." : "Reply here: the user reads it in Wirebits (Help & support) and gets an email. Replying marks the message as answered."}</p>
        <div className="mt-3 divide-y divide-border">
          {tickets.data?.map((tk) => (
            <div key={tk.id} className="flex flex-wrap items-start gap-3 py-3" data-testid={`admin-ticket-${tk.id}`}>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="outline" className={tk.status === "open" ? "border-amber-400 text-amber-700" : "border-cash text-cash"}>{tk.status === "open" ? (fr ? "Ouvert" : "Open") : (fr ? "Traité" : "Answered")}</Badge>
                  <span className="rounded bg-muted px-1.5 font-mono text-[10px] font-bold uppercase" data-testid={`admin-ticket-lang-${tk.id}`}>{tk.lang}</span>
                  <span className="font-semibold">{tk.subject}</span>
                  <span className="text-xs text-muted-foreground">{tk.sender} · {tk.business_name} · {fmtDateTime(tk.created_at, lang)}</span>
                </div>
                <div className="mt-2 space-y-2">
                  <Bubble mine={false} name={tk.sender} text={tk.message} at={tk.created_at} />
                  {tk.replies.map((r, i) => <Bubble key={i} mine={r.author === "support"} name={r.name} text={r.message} at={r.created_at} />)}
                </div>
                <AdminReply id={tk.id} ticketLang={tk.lang} />
              </div>
              <div className="flex shrink-0 gap-2">
                <a href={`mailto:${tk.email}?subject=${encodeURIComponent(`Re: ${tk.subject}`)}`} className="text-sm font-semibold text-primary hover:underline" data-testid={`admin-ticket-reply-${tk.id}`}>{tk.email}</a>
                <Button size="sm" variant="outline" disabled={setStatus.isPending} onClick={() => setStatus.mutate({ id: tk.id, body: { status: tk.status === "open" ? "closed" : "open" } })} data-testid={`admin-ticket-toggle-${tk.id}`}>
                  {tk.status === "open" ? (fr ? "Marquer traité" : "Mark answered") : (fr ? "Rouvrir" : "Reopen")}
                </Button>
              </div>
            </div>
          ))}
          {tickets.data?.length === 0 && <p className="py-3 text-sm text-muted-foreground" data-testid="admin-no-tickets">{fr ? "Aucun message." : "No messages yet."}</p>}
        </div>
      </Card>

      <TemplatesCard />

      <Card className="mt-4 p-5" data-testid="admin-accounts-card">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 font-semibold"><Users className="size-4 text-primary" />{fr ? "Tous les comptes" : "All accounts"} {accounts.data && <span className="font-mono text-sm text-muted-foreground">({accounts.data.length})</span>}</div>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input className="pl-9" placeholder={fr ? "Nom, e-mail, ville, téléphone" : "Name, email, city, phone"} value={q} onChange={(e) => setQ(e.target.value)} data-testid="admin-accounts-search" />
          </div>
        </div>
        <Table className="mt-3">
          <TableHeader>
            <TableRow>
              <TableHead>{fr ? "Compte" : "Account"}</TableHead>
              <TableHead>{fr ? "Type" : "Type"}</TableHead>
              <TableHead>{fr ? "Formule" : "Plan"}</TableHead>
              <TableHead className="text-right">{fr ? "Opérations" : "Transactions"}</TableHead>
              <TableHead>{fr ? "Inscrit" : "Joined"}</TableHead>
              <TableHead>{fr ? "Dernière activité" : "Last active"}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {accounts.data?.map((a) => (
              <TableRow key={a.id} data-testid={`admin-account-row-${a.id}`}>
                <TableCell>
                  <div className="font-medium">{a.business_name}</div>
                  <div className="text-xs text-muted-foreground">{a.operator_name} · {a.email} · {a.phone_number} · {a.city_region}</div>
                </TableCell>
                <TableCell className="text-sm">{a.role === "owner" ? (fr ? "Propriétaire" : "Owner") : a.linked_to_owner ? (fr ? "Kiosque lié" : "Linked kiosk") : (fr ? "Kiosque" : "Kiosk")}</TableCell>
                <TableCell><Badge variant="outline" className={a.subscription_status === "pro" ? "border-cash text-cash" : ""}>{a.subscription_status === "pro" ? "Pro" : (fr ? "Gratuit" : "Free")}</Badge></TableCell>
                <TableCell className="text-right font-mono">{a.tx_count}</TableCell>
                <TableCell className="text-xs text-muted-foreground">{fmtDateTime(a.created_at, lang)}</TableCell>
                <TableCell className="text-xs" data-testid={`admin-account-seen-${a.id}`}>
                  {a.online ? <span className="flex items-center gap-1.5 font-semibold text-cash"><span className="size-2 animate-pulse rounded-full bg-cash" />{fr ? "En ligne" : "Online"}</span>
                    : a.last_seen_at ? fmtDateTime(a.last_seen_at, lang) : <span className="text-muted-foreground">{fr ? "Jamais" : "Never"}</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
