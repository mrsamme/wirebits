import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Download, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiDelete } from "@/lib/api";
import { errorDetail } from "@/lib/format";
import { useI18n } from "@/lib/i18n";
import { queryClient } from "@/lib/queryClient";

export default function DeleteAccount({ testPrefix }: { testPrefix: string }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const del = useMutation({
    mutationFn: () => apiDelete<{ ok: boolean }>("/account", { password, confirm: "DELETE" }),
    onSuccess: () => {
      localStorage.removeItem("wb_acting_id");
      localStorage.removeItem("wb_acting_name");
      queryClient.clear();
      window.location.assign("/login");
    },
    onError: (e) => toast.error(errorDetail(e)),
  });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid={`${testPrefix}-delete-account-btn`}
        className="flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-muted-foreground transition-colors duration-150 hover:bg-destructive/10 hover:text-destructive"
      >
        <Trash2 className="size-3.5" /> {t("deleteAccount")}
      </button>
      <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setPassword(""); setConfirm(""); } }}>
        <DialogContent data-testid="delete-account-dialog">
          <DialogHeader>
            <DialogTitle>{t("deleteTitle")}</DialogTitle>
            <DialogDescription>{t("deleteWarn")}</DialogDescription>
          </DialogHeader>
          <div className="rounded-lg border border-border bg-muted/40 p-3" data-testid="delete-account-export-box">
            <a href="/api/account/export" download className={buttonVariants({ variant: "outline", size: "sm" })} data-testid="delete-account-export-btn">
              <Download className="size-4" />{t("exportFirst")}
            </a>
            <p className="mt-1.5 text-xs text-muted-foreground">{t("exportFirstSub")}</p>
          </div>
          <form id="delete-account-form" className="space-y-3" onSubmit={(e) => { e.preventDefault(); del.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="del-pw">{t("password")}</Label>
              <Input id="del-pw" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="delete-account-password-input" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="del-confirm">{t("deleteTypeLabel")}</Label>
              <Input id="del-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="DELETE" className="font-mono" data-testid="delete-account-confirm-input" />
            </div>
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} data-testid="delete-account-cancel-btn">{t("cancel")}</Button>
            <Button type="submit" form="delete-account-form" variant="destructive" disabled={!password || confirm !== "DELETE" || del.isPending} data-testid="delete-account-confirm-btn">
              {t("deleteConfirmBtn")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
