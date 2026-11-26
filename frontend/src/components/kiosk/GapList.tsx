import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, MessageSquareWarning } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiPost } from "@/lib/api";
import { errorDetail, fcfa, fmtDateTime } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { GapResolveIn, OwnerGap, SmsGap } from "@/lib/types";
import { cn } from "@/lib/utils";

function GapRow({ g, canResolve, kiosk }: { g: SmsGap; canResolve: boolean; kiosk?: string }) {
  const { t, lang } = useI18n();
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState(g.note);
  const save = useMutation({
    mutationFn: (body: GapResolveIn) => apiPost<SmsGap>(`/sms-gaps/${g.id}/resolve`, body),
    onSuccess: () => {
      setEditing(false);
      toast.success(t("noteSaved"));
      qc.invalidateQueries({ queryKey: ["sms-gaps"] });
      qc.invalidateQueries({ queryKey: ["eod", "preview"] });
    },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <li className="py-2.5" data-testid={`gap-row-${g.id}`}>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", g.resolved ? "bg-cash/15 text-cash" : "bg-destructive/15 text-destructive")} data-testid={`gap-status-${g.id}`}>
          {g.resolved ? t("explained") : t("toExplain")}
        </span>
        {kiosk && <span className="font-semibold">{kiosk}</span>}
        <span className="font-mono text-xs">{g.network} · {g.reference_code}</span>
        <b className="font-mono text-destructive">{g.diff > 0 ? "+" : ""}{fcfa(g.diff)}</b>
        <span className="text-xs text-muted-foreground">({t("gapLine").replace("{e}", fcfa(g.expected)).replace("{r}", fcfa(g.reported))}) · {fmtDateTime(g.created_at, lang)}</span>
        {canResolve && !editing && (
          <Button variant="ghost" size="sm" className="ml-auto h-7" onClick={() => setEditing(true)} data-testid={`gap-explain-btn-${g.id}`}>
            <MessageSquareWarning className="size-3.5" />{t("explain")}
          </Button>
        )}
      </div>
      {g.resolved && !editing && (
        <p className="mt-1 flex items-start gap-1 text-sm" data-testid={`gap-note-${g.id}`}>
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-cash" />
          <span>“{g.note}”{g.resolved_by && <span className="text-xs text-muted-foreground"> — {g.resolved_by}</span>}</span>
        </p>
      )}
      {editing && (
        <form className="mt-2 flex gap-2" onSubmit={(e) => { e.preventDefault(); save.mutate({ note }); }}>
          <Input value={note} maxLength={300} placeholder={t("explainPh")} onChange={(e) => setNote(e.target.value)} data-testid={`gap-note-input-${g.id}`} autoFocus />
          <Button type="submit" size="sm" disabled={note.trim().length < 3 || save.isPending} data-testid={`gap-save-btn-${g.id}`}>{t("saveNote")}</Button>
        </form>
      )}
    </li>
  );
}

export default function GapList({ gaps, canResolve }: { gaps: (SmsGap | OwnerGap)[]; canResolve: boolean }) {
  const { t } = useI18n();
  if (gaps.length === 0) return <p className="py-2 text-sm text-muted-foreground" data-testid="gaps-empty">{t("gapsNone")}</p>;
  return (
    <ul className="divide-y divide-border">
      {gaps.map((g) => <GapRow key={g.id} g={g} canResolve={canResolve} kiosk={"business_name" in g ? g.business_name : undefined} />)}
    </ul>
  );
}
