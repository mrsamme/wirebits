import { createContext, useContext } from "react";
import type { TxType } from "@/lib/types";

export const QuickCtx = createContext<(type: TxType) => void>(() => {});

export function useQuickLog() {
  return useContext(QuickCtx);
}
