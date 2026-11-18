import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError, apiGet, apiPost } from "./api";
import { errorDetail } from "./format";
import { useI18n } from "./i18n";
import type { Profile, RateSettings, Transaction, TransactionCreate } from "./types";

export function useMe() {
  return useQuery({
    queryKey: ["me"],
    queryFn: () => apiGet<Profile>("/auth/me"),
    retry: false,
    staleTime: 60_000,
  });
}

export function useRates() {
  return useQuery({ queryKey: ["rates"], queryFn: () => apiGet<RateSettings>("/rates"), staleTime: 60_000 });
}

export const DATA_KEYS = ["dashboard", "transactions", "floats", "eod", "movements", "reports"];

export function invalidateData(qc: ReturnType<typeof useQueryClient>) {
  DATA_KEYS.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));
}

export function useCreateTransaction(onDone?: (tx: Transaction) => void) {
  const qc = useQueryClient();
  const { t } = useI18n();
  return useMutation({
    mutationFn: (body: TransactionCreate) => apiPost<Transaction>("/transactions", body),
    onSuccess: (tx) => {
      invalidateData(qc);
      toast.success(t(tx.transaction_type === "Bill_Pay" ? "billSaved" : "saved"), { description: tx.reference_code });
      onDone?.(tx);
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 403) toast.error(t("freeLimit"));
      else toast.error(errorDetail(err));
    },
  });
}
