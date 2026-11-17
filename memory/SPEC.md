# KioskFlow Africa — SPEC

Multi-tenant bookkeeping app for MTN MoMo / Orange Money / bill-pay kiosk agents in Cameroon. FR/EN UI (default FR, toggle in header, stored in localStorage `kf_lang`). All money in FCFA (integers, XAF). Timezone for "today": Africa/Douala (APP_TZ in backend/.env).

## Auth
Email + password (pbkdf2), JWT in httpOnly cookie `kf_session` (secure, lax, 7 days). `/api/auth/signup|login|logout|me`. Every data route depends on `lib/auth.current_profile`; all queries filter by `profile_id` → tenants isolated.

## Collections
- users {id, email(unique), password_hash}
- profiles {id(=user id), email, business_name, operator_name, phone_number, city_region, subscription_status free|pro, pro_until}
- transactions {id, profile_id, network MTN|Orange|Other, transaction_type Deposit|Withdrawal|Airtime|Data|Bill_Pay, provider None|ENEO|Camwater|Canal+, amount, fee_charged, commission_earned, customer_phone, reference_code (auto KF-XXXX if blank), account_number (meter/card), bill_plan, note, created_at}
- floats {profile_id, float_type Physical_Cash|MTN_MoMo_Float|Orange_Money_Float, current_balance, last_updated} (3 created on signup at 0)
- float_movements (adjust / rebalance log), eod_closings (unique profile_id+closing_date), payments (simulated Pro payments)

## Business rules
- Rates in backend/lib/rates.py (GET /api/rates, frontend mirrors formula): Deposit 0.5% comm; Withdrawal fee 2%, comm 1%; Airtime/Data 3% comm; ENEO & Camwater fee 100 + comm 100 flat; Canal+ 2% comm. Fee/commission editable per transaction.
- Float effects: Deposit/Airtime/Data → cash +amount, network float −amount; Withdrawal → cash −amount, float +amount; Bill_Pay → cash +(amount+fee), float −amount. Network "Other" doesn't touch e-float. Rejected 400 if any balance would go negative.
- Free plan: 50 tx per calendar month (403 FREE_LIMIT_REACHED), CSV export 403 PRO_REQUIRED. Pro: 1500 FCFA/30 days via SIMULATED MoMo checkout POST /api/subscription/checkout (no real money). /subscription/cancel reverts to free.
- EOD: opening = last closing's counted cash (editable); cash_in = sum of positive cash deltas today; cash_out = withdrawals; expected = opening+in−out; discrepancy = counted−expected (negative=shortage red, positive=surplus green). One closing per day (409). Optionally sets Physical_Cash to counted.

## Pages
/login /signup /, /ledger, /bills, /float, /closing, /subscription

## Seed (python backend/seed.py, idempotent)
demo@kioskflow.cm / Demo1234! — "Kiosque Akwa Express", free plan, 24 transactions over the past ~4 days, floats cash 412 500 / MTN 685 000 / Orange 298 000 (total 1 395 500), yesterday's closing (shortage −500).
