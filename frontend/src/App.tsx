import { Routes, Route, Navigate } from "react-router-dom";
import AppShell from "@/components/kiosk/AppShell";
import Auth from "@/pages/Auth";
import Dashboard from "@/pages/Dashboard";
import Ledger from "@/pages/Ledger";
import BillPay from "@/pages/BillPay";
import FloatManager from "@/pages/FloatManager";
import ClosingWizard from "@/pages/ClosingWizard";
import Subscription from "@/pages/Subscription";
import Reports from "@/pages/Reports";
import Kiosks from "@/pages/Kiosks";
import StaffLogin from "@/pages/StaffLogin";
import AutoImport from "@/pages/AutoImport";
import Admin from "@/pages/Admin";
import About from "@/pages/About";
import Help from "@/pages/Help";
import { ForgotPassword, ResetPassword, VerifyEmail } from "@/pages/PasswordReset";

// One <Route> per page in src/pages; BrowserRouter already wraps this in main.tsx.
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Auth mode="login" />} />
      <Route path="/signup" element={<Auth mode="signup" />} />
      <Route path="/staff-login" element={<StaffLogin />} />
      <Route path="/about" element={<About />} />
      <Route path="/help" element={<Help />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/ledger" element={<Ledger />} />
        <Route path="/bills" element={<BillPay />} />
        <Route path="/float" element={<FloatManager />} />
        <Route path="/closing" element={<ClosingWizard />} />
        <Route path="/subscription" element={<Subscription />} />
        <Route path="/reports" element={<Reports />} />
        <Route path="/kiosks" element={<Kiosks />} />
        <Route path="/auto-import" element={<AutoImport />} />
        <Route path="/admin" element={<Admin />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
