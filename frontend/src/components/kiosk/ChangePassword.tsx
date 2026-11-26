import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiPost } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import type { ChangePasswordIn } from "@/lib/types";

export default function ChangePassword({ testPrefix }: { testPrefix: string }) {
  const { lang } = useI18n();
  const fr = lang === "fr";
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const close = (o: boolean) => { setOpen(o); if (!o) setF({ current: "", next: "", confirm: "" }); };
  const save = useMutation({
    mutationFn: (b: ChangePasswordIn) => apiPost<{ ok: boolean }>("/account/password", b),
    onSuccess: () => { toast.success(fr ? "Mot de passe modifié — les autres appareils sont déconnectés" : "Password changed — other devices are signed out"); close(false); },
    onError: (e) => toast.error(errorDetail(e)),
  });
  const ok = f.current.length > 0 && f.next.length >= 8 && f.next === f.confirm;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid={`${testPrefix}-change-password-btn`}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground">
        <KeyRound className="size-3.5" /> {fr ? "Changer le mot de passe" : "Change password"}
      </button>
      <Dialog open={open} onOpenChange={close}>
        <DialogContent data-testid="change-password-dialog">
          <DialogHeader>
            <DialogTitle>{fr ? "Changer le mot de passe" : "Change password"}</DialogTitle>
            <DialogDescription>{fr ? "Les autres appareils connectés à ce compte seront déconnectés." : "Other devices signed in to this account will be signed out."}</DialogDescription>
          </DialogHeader>
          <form id="change-password-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (ok) save.mutate({ current_password: f.current, new_password: f.next }); }}>
            <div className="space-y-1.5">
              <Label htmlFor="cp-cur">{fr ? "Mot de passe actuel" : "Current password"}</Label>
              <Input id="cp-cur" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} data-testid="change-password-current-input" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-new">{fr ? "Nouveau mot de passe (8 caractères min.)" : "New password (at least 8 characters)"}</Label>
              <Input id="cp-new" type="password" autoComplete="new-password" value={f.next} onChange={(e) => setF({ ...f, next: e.target.value })} data-testid="change-password-new-input" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cp-conf">{fr ? "Confirmez" : "Confirm"}</Label>
              <Input id="cp-conf" type="password" autoComplete="new-password" value={f.confirm} onChange={(e) => setF({ ...f, confirm: e.target.value })} data-testid="change-password-confirm-input" />
              {f.confirm && f.next !== f.confirm && <p className="text-xs text-destructive">{fr ? "Les mots de passe ne correspondent pas." : "Passwords don't match."}</p>}
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => close(false)} data-testid="change-password-cancel-btn">{fr ? "Annuler" : "Cancel"}</Button>
            <Button type="submit" form="change-password-form" disabled={!ok || save.isPending} data-testid="change-password-save-btn">{fr ? "Enregistrer" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
