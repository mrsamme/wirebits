import { Routes, Route, Navigate } from "react-router-dom";
import AppShell from "@/components/kiosk/AppShell";
import Auth from "@/pages/Auth";
import Dashboard from "@/pages/Dashboard";
import Ledger from "@/pages/Ledger";
import BillPay from "@/pages/BillPay";
import FloatManager from "@/pages/FloatManager";
import ClosingWizard from "@/pages/ClosingWizard";
import Subscription from "@/pages/Subscription";
import Settings from "@/pages/Settings";
import Reports from "@/pages/Reports";
import Kiosks from "@/pages/Kiosks";
import StaffLogin from "@/pages/StaffLogin";
import AutoImport from "@/pages/AutoImport";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/signup" element={<Auth mode="signup" />} />
      <Route path="/staff-login" element={<StaffLogin />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/ledger" element={<Ledger />} />
        <Route path="/bills" element={<BillPay />} />
        <Route path="/float" element={<FloatManager />} />
        <Route path="/closing" element={<ClosingWizard />} />
        <Route path="/subscription" element={<Subscription />} />
        <Route path="/settings" element={<Settings />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/kiosks" element={<Kiosks />} />
        <Route path="/auto-import" element={<AutoImport />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
