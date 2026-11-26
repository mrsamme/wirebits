// Hand-written mirrors of backend/models/schemas.py — keep in sync.
export type Network = "MTN" | "Orange" | "Other";
export type TxType = "Deposit" | "Withdrawal" | "Airtime" | "Data" | "Bill_Pay";
export type Provider = "None" | "ENEO" | "Camwater" | "Canal+";
export type FloatType = "Physical_Cash" | "MTN_MoMo_Float" | "Orange_Money_Float";
export type Plan = "free" | "pro";

export interface Profile {
  id: string;
  email: string;
  business_name: string;
  operator_name: string;
  phone_number: string;
  city_region: string;
  subscription_status: Plan;
  pro_until: string | null;
  float_alerts: Record<string, number>;
  invite_code: string | null;
  staff_code: string | null;
  staff_name: string | null;
  is_admin: boolean;
  created_at: string;
}

export interface FloatAlertsIn {
  Physical_Cash: number;
  MTN_MoMo_Float: number;
  Orange_Money_Float: number;
}

export interface DayStat {
  date: string;
  commission: number;
  fees: number;
  tx_count: number;
  volume: number;
  discrepancy: number | null;
}

export interface MonthlyReport {
  month: string;
  tx_count: number;
  volume: number;
  commission: number;
  bill_fees: number;
  shortage_total: number;
  surplus_total: number;
  net_profit: number;
  closings: number;
  shortage_days: number;
  by_network: Record<string, number>;
  by_type: Record<string, number>;
  days: DayStat[];
  best_days: DayStat[];
}

export interface SignupIn {
  email: string;
  password: string;
  business_name: string;
  operator_name: string;
  phone_number: string;
  city_region: string;
}

export interface LoginIn {
  email: string;
  password: string;
  lang: "fr" | "en";
}

export interface TransactionCreate {
  network: Network;
  transaction_type: TxType;
  provider: Provider;
  amount: number;
  fee_charged: number | null;
  commission_earned: number | null;
  customer_phone: string;
  reference_code: string;
  account_number: string;
  bill_plan: string;
  note: string;
}

export interface Transaction {
  id: string;
  profile_id: string;
  network: Network;
  transaction_type: TxType;
  provider: Provider;
  amount: number;
  fee_charged: number;
  commission_earned: number;
  customer_phone: string;
  reference_code: string;
  account_number: string;
  bill_plan: string;
  note: string;
  recorded_by: string;
  recorded_by_staff_id: string | null;
  source: "manual" | "sms" | "api";
  created_at: string;
}

export interface TxTotals {
  count: number;
  amount: number;
  fees: number;
  commission: number;
}

export interface TransactionList {
  items: Transaction[];
  totals: TxTotals;
}

export interface RateRule {
  transaction_type: TxType;
  network: Network | "Any";
  provider: Provider;
  fee_pct: number;
  fee_flat: number;
  commission_pct: number;
  commission_flat: number;
}

export interface RateSettings {
  rules: RateRule[];
  customized: boolean;
}

export interface RatesUpdate {
  rules: RateRule[];
}

export interface WeeklyPoint {
  date: string;
  MTN: number;
  Orange: number;
  Other: number;
}

export interface WeeklyEarnings {
  days: WeeklyPoint[];
  totals: Record<string, number>;
  top_network: string | null;
}

export interface FloatBalance {
  id: string;
  profile_id: string;
  float_type: FloatType;
  current_balance: number;
  last_updated: string;
}

export interface FloatAdjust {
  current_balance: number;
  note: string;
}

export interface RebalanceIn {
  from_type: FloatType;
  to_type: FloatType;
  amount: number;
  note: string;
}

export interface FloatMovement {
  id: string;
  profile_id: string;
  kind: "adjust" | "rebalance" | "sync";
  from_type: FloatType | null;
  to_type: FloatType | null;
  amount: number;
  note: string;
  created_at: string;
}

export interface EodPreview {
  closing_date: string;
  opening_cash: number;
  opening_source: "last_closing" | "none";
  cash_deposits_in: number;
  cash_withdrawals_out: number;
  tx_count: number;
  commission_total: number;
  current_drawer_cash: number;
  already_closed: boolean;
  sms_gaps: SmsGap[];
}

export interface EodCreate {
  opening_cash: number;
  actual_counted_cash: number;
  notes: string;
  sync_drawer: boolean;
  cash_breakdown: Record<string, number>;
}

export interface EodClosing {
  id: string;
  profile_id: string;
  closing_date: string;
  opening_cash: number;
  cash_deposits_in: number;
  cash_withdrawals_out: number;
  expected_closing_cash: number;
  actual_counted_cash: number;
  discrepancy_shortage: number;
  status: "balanced" | "surplus" | "shortage";
  notes: string;
  cash_breakdown: Record<string, number>;
  closed_by: string;
  closed_by_staff_id: string | null;
  sms_gap_count: number;
  created_at: string;
}

export interface Dashboard {
  floats: FloatBalance[];
  total_working_capital: number;
  today_commission: number;
  today_tx_count: number;
  today_volume: number;
  recent: Transaction[];
  month_tx_count: number;
  month_limit: number | null;
  subscription_status: Plan;
  float_alerts: Record<string, number>;
  low_floats: FloatType[];
}

export interface CheckoutIn {
  network: "MTN" | "Orange";
  phone: string;
}

export interface Payment {
  id: string;
  profile_id: string;
  amount: number;
  network: "MTN" | "Orange";
  phone: string;
  reference: string;
  status: "pending" | "successful" | "failed";
  provider: "simulated" | "campay" | "notchpay";
  provider_ref: string;
  ussd_code: string;
  created_at: string;
}

export interface PaymentConfig {
  mode: "simulated" | "campay" | "notchpay";
  test_mode: boolean;
}

export interface InviteCode {
  code: string;
}

export interface LinkIn {
  code: string;
}

export interface KioskSummary {
  kiosk_id: string;
  business_name: string;
  operator_name: string;
  city_region: string;
  phone_number: string;
  email: string;
  subscription_status: Plan;
  floats: FloatBalance[];
  total_working_capital: number;
  today_commission: number;
  today_tx_count: number;
  low_floats: FloatType[];
  last_closing: EodClosing | null;
  closed_today: boolean;
}

export interface CheckoutOut {
  profile: Profile;
  payment: Payment;
}

export interface StaffLoginIn {
  kiosk_code: string;
  pin: string;
}

export interface AttendantIn {
  name: string;
  pin: string;
}

export interface Attendant {
  id: string;
  kiosk_id: string;
  name: string;
  created_at: string;
}

export interface StaffList {
  staff_code: string;
  staff: Attendant[];
}

export interface KioskRank {
  kiosk_id: string;
  business_name: string;
  city_region: string;
  commission: number;
  bill_fees: number;
  shortage_total: number;
  surplus_total: number;
  net_profit: number;
  tx_count: number;
  shortage_days: number;
  closings: number;
}

export interface KioskComparison {
  month: string;
  kiosks: KioskRank[];
}

export interface StaffPerf {
  staff_id: string;
  name: string;
  kiosk_id: string;
  business_name: string;
  active: boolean;
  tx_count: number;
  volume: number;
  commission: number;
  closings: number;
  shortage_total: number;
  shortage_days: number;
}

export interface StaffPerformance {
  month: string;
  staff: StaffPerf[];
}

export interface DailyEmailIn {
  enabled: boolean;
  time: string;
  lang: "fr" | "en";
}

export interface DailyEmailSettings extends DailyEmailIn {
  email: string;
  last_sent_date: string | null;
}

export interface EmailSent {
  ok: boolean;
  sent_to: string;
}

export interface SmsIn {
  text: string;
  sender: string;
}

export interface ParsedSms {
  network: "MTN" | "Orange";
  transaction_type: "Deposit" | "Withdrawal" | "Airtime";
  amount: number;
  reference_code: string;
  customer_phone: string;
  commission_earned: number | null;
  new_balance: number | null;
}

export interface SmsPreview {
  ok: boolean;
  reason: string;
  parsed: ParsedSms | null;
}

export interface InboxItem {
  id: string;
  source: "sms" | "api";
  sender: string;
  text: string;
  status: "imported" | "duplicate" | "ignored" | "error";
  reason: string;
  transaction_id: string | null;
  amount: number | null;
  transaction_type: string | null;
  network: string | null;
  gap: number | null;
  received_at: string;
}

export interface OperatorStatus {
  network: "MTN" | "Orange";
  connected: boolean;
  missing_keys: string[];
  approval: string;
}

export interface IngestSettings {
  token: string;
  sms_path: string;
  api_path: string;
  operators: OperatorStatus[];
  inbox: InboxItem[];
  imported_today: number;
}

export interface SmsGap {
  id: string;
  network: "MTN" | "Orange";
  expected: number;
  reported: number;
  diff: number;
  reference_code: string;
  created_at: string;
  resolved: boolean;
  note: string;
  resolved_by: string;
  resolved_at: string | null;
}

export interface GapResolveIn {
  note: string;
}

export interface OwnerGap extends SmsGap {
  kiosk_id: string;
  business_name: string;
  closing_date: string;
}

export interface SupportIn {
  subject: string;
  message: string;
  lang: "fr" | "en";
}

export interface SupportTicket {
  id: string;
  profile_id: string;
  email: string;
  business_name: string;
  sender: string;
  subject: string;
  message: string;
  status: "open" | "closed";
  created_at: string;
  replies: SupportReply[];
  user_unread: boolean;
  lang: "fr" | "en";
}

export interface SupportReply {
  author: "support" | "user";
  name: string;
  message: string;
  created_at: string;
}

export interface ReplyIn {
  message: string;
}

export interface UnreadCount {
  count: number;
}

export interface TicketStatusIn {
  status: "open" | "closed";
}

export interface SignupDay {
  date: string;
  count: number;
}

export interface AdminStats {
  total_accounts: number;
  owners: number;
  kiosks: number;
  free: number;
  pro: number;
  signups_today: number;
  signups_7d: number;
  signups_30d: number;
  online_now: number;
  active_today: number;
  active_7d: number;
  open_tickets: number;
  signups_by_day: SignupDay[];
}

export interface AdminAccount {
  id: string;
  email: string;
  business_name: string;
  operator_name: string;
  phone_number: string;
  city_region: string;
  role: "owner" | "kiosk";
  linked_to_owner: boolean;
  subscription_status: string;
  created_at: string;
  last_seen_at: string | null;
  online: boolean;
  tx_count: number;
}

export interface ForgotIn {
  email: string;
  lang: "fr" | "en";
}

export interface ResetIn {
  token: string;
  password: string;
}

export interface ChangePasswordIn {
  current_password: string;
  new_password: string;
}

export interface TwoFactorChallenge {
  two_factor: true;
  challenge_id: string;
  email_hint: string;
}

export interface TwoFactorVerifyIn {
  challenge_id: string;
  code: string;
}

export interface TwoFactorResendIn {
  challenge_id: string;
}

export interface VerificationSent {
  verification_sent: true;
  email: string;
}

export interface VerifyEmailIn {
  token: string;
}

export interface ReplyTemplateIn {
  title: string;
  body: string;
  body_en: string;
}

export interface ReplyTemplate extends ReplyTemplateIn {
  id: string;
  created_at: string;
}
