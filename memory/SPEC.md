# Wirebits — SPEC (formerly KioskFlow Africa)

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

## Per-vendor rates (Settings)
- `rate_settings` {profile_id, rules[]}. GET/PUT/DELETE /api/rates (auth). 15 rules: Deposit/Withdrawal/Airtime/Data × MTN/Orange/Other + Bill_Pay × ENEO/Camwater/Canal+ (network "Any"). Missing keys fall back to defaults; pct 0–20, flat 0–100000 (422 otherwise). DELETE resets to defaults. Transactions quote with the vendor's rules.

## EOD cash counter
- Step 4 has note (10000/5000/2000/1000/500) and coin (500/100/50/25/10) counters; total auto-fills the counted field (typing the total manually clears the counter). Sent as `cash_breakdown` {note_10000: n, coin_500: n…}, stored on the closing, shown in the summary.

## Weekly chart
- GET /api/dashboard/weekly → 7 local days of commission per network + totals + top_network; stacked bar chart on dashboard.

## Low float alerts
- profile.float_alerts {Physical_Cash, MTN_MoMo_Float, Orange_Money_Float} (0 = off). PUT /api/floats/alerts. /api/dashboard returns float_alerts + low_floats (balance < level) → red banner on dashboard, red ring/badge on Float page. Demo seed: Orange alert 300 000 (balance 298 000 → alert shown).

## Closing sharing
- On the closing summary and each history row: "Send on WhatsApp" (wa.me/?text= prefilled summary, vendor picks contact) and "Print receipt" (80mm receipt via window.print, print-only layout).

## Monthly report (/reports)
- GET /api/reports/monthly?month=YYYY-MM (default current local month; 422 on bad format). net_profit = commissions + bill service fees − shortages + surpluses; daily commission chart, top-3 best days, by network/by type, closings & shortage days. Month arrows (next disabled at current month).

## Multi-kiosk owners (/kiosks "My kiosks")
- owner_links {owner_id, kiosk_id}. Link by invite code (kiosk: POST /api/owner/invite-code → profile.invite_code "WB-XXXXXX"; owner: POST /api/owner/link {code}; own code 400, unknown 404) or create a kiosk account (POST /api/owner/kiosks, SignupIn). GET /api/owner/kiosks → KioskSummary list; DELETE /api/owner/kiosks/{id} unlinks.
- Acting: frontend stores wb_acting_id in localStorage; api.ts sends X-Kiosk-Id. lib/auth.current_profile verifies the link, then returns the kiosk; while acting only GET + POST /api/transactions allowed (others 403). session_profile (auth/me, profile, subscription, owner routes) always = logged-in account. Banner "You are viewing X · Back to my kiosk"; Plan/Settings/My kiosks hidden while acting.

## Payments (lib/payments.py, routers/subscription.py)
- Mode: PAYMENT_PROVIDER env (campay|notchpay|simulated) if its keys exist, else CamPay if CAMPAY_APP_USERNAME+PASSWORD, else Notch Pay if NOTCHPAY_PUBLIC_KEY, else simulated. Currently NO KEYS → simulated.
- Real flow: POST /api/subscription/checkout → pending payment (USSD push); frontend polls GET /api/subscription/payments/{id} every 4s; Pro activated once (idempotent pending→successful). Webhooks /api/webhooks/campay (JWT signature, CAMPAY_WEBHOOK_KEY) and /api/webhooks/notchpay (HMAC x-notch-signature, NOTCHPAY_WEBHOOK_HASH); status always re-read from provider. CAMPAY_BASE_URL defaults to demo.

## Attendants (PIN login, /staff-login)
- attendants {id, kiosk_id, name, pin_hash, active}. Only the linked owner manages them: GET/POST /api/owner/kiosks/{id}/staff, DELETE …/staff/{staff_id} (soft remove; that attendant's session gets 401). PINs 4–6 digits, unique per kiosk (409). Kiosk gets profile.staff_code "K-XXXXXX" (created on first staff call).
- POST /api/auth/staff-login {kiosk_code, pin} → 1-day cookie with staff claim; 5 wrong PINs per code → 429 for 10 min. Attendants are blocked from /api/owner/*, /api/subscription/*, and writes to /api/rates, /api/floats/alerts, /api/profile (403). /auth/me returns staff_name.
- Every transaction stores recorded_by (operator name, attendant name, or "<name> (owner)"); shown in ledger, recent feed and CSV.

## Owner tools on /kiosks
- Kiosk ranking: GET /api/owner/comparison?month= (net profit desc, uses reports.compute_month). Evening summary: client-built WhatsApp text of all kiosks (today's commission, capital, closing status, low balances) with wa.me button — no scheduled job.

## Look
- Light, soft palette (no dark mode). Logo: signal-waves "W" (components/kiosk/WirebitsMark.tsx, public/favicon.svg); PWA manifest + apple-touch/192/512 icons.

## Pages
/login /signup /, /ledger, /bills, /float, /closing, /reports, /subscription, /settings, /kiosks

## Seed (python backend/seed.py, idempotent)
demo@kioskflow.cm / Demo1234! — "Kiosque Akwa Express", free plan, 24 transactions over the past ~4 days, floats cash 412 500 / MTN 685 000 / Orange 298 000 (total 1 395 500), yesterday's closing (shortage −500).

## Attendant performance (/kiosks)
- transactions.recorded_by_staff_id and eod_closings.closed_by / closed_by_staff_id are set from the session (request.state.staff_id). GET /api/owner/staff-performance?month= → per attendant of linked kiosks: tx_count, volume, commission, closings, shortage_total, shortage_days (removed attendants shown only if they have activity). Owner only (attendants 403).

## Evening email (Emergent managed Resend, lib/email.py)
- profile.daily_email {enabled, time "HH:MM" 15-min steps Douala, lang fr|en, last_sent_date, last_manual_at}. GET/PUT /api/owner/daily-email; POST /api/owner/daily-email/send-now (to the owner's own email, 1/min → 429).
- Cron .emergent/crons.yml `owner-daily-email` every 15 min → POST /api/cron/daily-email (Bearer WEBHOOK_CRON_SECRET, 401 otherwise; idempotent by X-Webhook-Id in cron_runs; work in background). Sends to each enabled owner with linked kiosks once per local day after their chosen time (atomic claim on last_sent_date, reverted on failure).
- Env: EMERGENT_EMAIL_KEY, EMAIL_FROM_NAME=Wirebits, WEBHOOK_CRON_SECRET.
- Attendant table has month arrows (GET /api/owner/staff-performance?month=YYYY-MM; next disabled at current month).

## Shortage alerts & weekly digest
- POST /api/eod with discrepancy < 0 → background send_shortage_alert emails EVERY linked owner immediately (any amount; expected, counted, closed_by, notes). Always on.
- Weekly digest: cron `owner-weekly-digest` "0 8 * * 1" Africa/Douala → POST /api/cron/weekly-digest (same Bearer/idempotency contract). Sent to owners with the evening email enabled, covering last Monday–Sunday: kiosk ranking (net profit, commissions, shortages) + attendant ranking. Once per week via daily_email.last_weekly claim.
- Helpers in routers/owner.py: staff_stats(owner, first, nxt), kiosk_stats(owner, first, nxt).

## Automatic import (/auto-import) — routers/ingest.py, lib/sms_parser.py
- Two ways in, both keyed by a per-kiosk secret profile.ingest_token (token = only credential, maps to exactly one kiosk):
  1. SMS forwarding: POST /api/ingest/sms/{token} (JSON or form; text|message|body…, from|sender…). Android SMS-forwarder app on the kiosk phone. Parser reads network, Deposit/Withdrawal/Airtime, amount, transaction id (fallback SMS-<hash>), customer phone, commission (else vendor rates).
  2. Operator API: normalized POST /api/ingest/api/{token} (ApiTxIn). Direct /api/webhooks/mtn-momo|orange-money return 503 until keys exist. Needed: MTN_MOMO_SUBSCRIPTION_KEY, MTN_MOMO_API_USER, MTN_MOMO_API_KEY, MTN_MOMO_TARGET_ENV + MTN Cameroon partner approval; ORANGE_CLIENT_ID, ORANGE_CLIENT_SECRET, ORANGE_MERCHANT_KEY + Orange Cameroon approval.
- Dedup by reference_code per kiosk; every message logged in sms_inbox (imported|duplicate|ignored). transactions.source = manual|sms|api (badge in ledger). Auto imports skip the free-plan limit and the no-negative-balance check (they already happened); same float effects as manual (withdrawal: cash −, float +; deposit: cash +, float −).
- GET /api/ingest (settings + inbox + operator status), POST /api/ingest/token rotate (attendants 403), POST /api/ingest/test-sms preview (nothing saved).
- Low-balance email (routers/alerts.py): after any transaction, a float crossing below its alert level emails linked owners once (re-armed when back above). Owner-less kiosks receive their own shortage/low alerts.
- Balance sync: parser reads "Nouveau solde / New balance". After an imported SMS, the network e-float is set to the operator balance; if Wirebits' balance differed, a float_movements kind="sync" row + an sms_gaps row {network, expected, reported, diff, reference_code, closing_date} are written and inbox item gets `gap`.
- Missed-SMS check uses this balance chain (not transaction-ID jumps: MTN/Orange IDs are network-wide, so gaps are normal). GET /api/eod/preview returns sms_gaps for today (red banner in the closing wizard); closings store sms_gap_count.

## Commission policy (supersedes earlier rate-settings sections)
- Wirebits only reports activity. Commissions/fees are set by MTN, Orange and bill providers (ENEO, Camwater, Canal+).
- Editable rates page and /api/rates removed. record_transaction: manual entries always store fee=0, commission=0 (client values ignored); SMS/API store only the operator-reported figures (missing → 0, no estimate).
- Manual form and bill form no longer show fee/commission inputs; bill total to collect = amount. Demo seed transactions are source="sms" (operator-reported).

## Account deletion
- DELETE /api/account {password, confirm:"DELETE"} (session_profile; attendants 403 via STAFF_BLOCKED_WRITES). Wrong password 401. Erases the account's users/profiles doc and its transactions, floats, float_movements, eod_closings, sms_inbox, sms_gaps, payments, attendants, and every owner_links row where it is owner or kiosk. Linked kiosks keep their data (only unlinked). Clears the session cookie.
- UI: "Delete account" link under Log out (sidebar + mobile menu) → dialog asking for password + typing DELETE. Hidden for attendants.

## Data export & gap notes
- GET /api/account/export (session_profile, free+Pro, attendants 403 via /api/account prefix) → zip: transactions.csv, closings.csv, sms_gaps.csv. Button "Download all my data first" inside the Delete account dialog.
- sms_gaps now carry resolved, note, resolved_by, resolved_at. GET /api/sms-gaps (kiosk), POST /api/sms-gaps/{id}/resolve {note 3–300} (scoped to own kiosk; 404 otherwise; re-explaining updates). GET /api/owner/sms-gaps → linked kiosks' gaps with business_name (read-only). UI: GapList in closing banner + Auto import (explain inline), OwnerGapsCard on My kiosks.

## Platform admin, support, public pages
- Admin = emails in env ADMIN_EMAILS (securbits@gmail.com). /auth/me returns is_admin. lib/auth.admin_profile guards /api/admin/*: GET stats (accounts, owners/kiosks, free/pro, sign-ups today/7d/30d + 14-day series, online_now = last_seen_at within 5 min, active today/7d, open tickets), GET accounts?q=, GET support, PATCH support/{id} {status}.
- profiles.last_seen_at updated in session_profile at most once per minute.
- Support: POST /api/support {subject 3–120, message 10–2000} (max 5/hour) stores support_tickets and emails every admin (reply-to = user email). GET /api/support = my tickets.
- Public pages (no login): /about (what Wirebits does / doesn't do, plans, data) and /help (FAQ, contact form when logged in, WhatsApp +1 469 490 2095). Linked from sidebar and login page. /admin page in app shell, nav only for admins.

## Password reset & change
- POST /api/auth/forgot {email, lang} → always {"ok":true} (no account enumeration). If the user exists and <3 requests in the last hour: older unused links are marked used/cancelled, a new random token is stored only as a sha256 hash in password_resets (1 h, single use), and the email link goes to https://{request host}/reset-password?token=… (APP_URL only as a fallback).
- POST /api/auth/reset {token, password ≥8} → 400 "RESET_LINK_INVALID" if expired/used; else sets the password, increments users.session_ver (signs out all other sessions) and signs this browser in.
- POST /api/account/password {current_password, new_password} (attendants 403) → same session_ver bump; this device stays signed in.
- JWT carries "ver"; session_profile rejects tokens whose ver ≠ users.session_ver (missing = 0, so old sessions kept working).
- Pages: /forgot-password, /reset-password (public); "Change password" under Log out.
- Production note (Nov 2026): securbits@gmail.com did NOT exist in the production DB (only preview seed). The owner must sign up on the live site; admin access follows ADMIN_EMAILS.

## Two-step sign-in (owners + admins)
- POST /api/auth/login returns Profile, or {two_factor:true, challenge_id, email_hint} when the account is an admin (ADMIN_EMAILS) or owns linked kiosks. No cookie is set until POST /api/auth/login/verify {challenge_id, code: 6 digits} succeeds (401 wrong code; 400 CODE_EXPIRED after 10 min / 5 wrong tries / reuse).
- POST /api/auth/login/resend (30 s gap, max 3 sends). login_challenges stores sha256(challenge_id:code) only; one pending challenge per user.
- Plain kiosks and attendants (PIN) sign in without a code. Password reset still signs in directly (email link = same factor).

## Support replies in-app
- support_tickets.replies[] {author support|user, name, message, created_at}, user_unread.
- POST /api/admin/support/{id}/reply (admin) → push reply, status closed, user_unread=true, email the user.
- POST /api/support/{id}/reply (ticket owner) → push, status open, email admins.
- GET /api/support/unread, POST /api/support/read. Help page shows each ticket as a thread; red badge on the Help nav when unread.

## Email confirmation, new-device alert, reply templates
- Signup (POST /api/auth/signup?lang=) creates users.email_verified=false, sends a 24 h one-time link (email_verifications, sha256 hash), returns {verification_sent, email} and NO session. Login → 403 EMAIL_NOT_VERIFIED until confirmed. POST /api/auth/verify-email {token} → verifies + signs in (400 VERIFY_LINK_INVALID). POST /api/auth/verify-email/resend {email, lang} → generic ok, 3/h. Accounts without the field (pre-existing) and owner-created kiosk accounts count as verified; a password reset also verifies.
- New-device alert (lib/security_mail.note_device): long-lived httpOnly cookie kf_device; users.known_devices keeps sha256 hashes (last 20). A sign-in (login, 2FA verify, reset, verify-email) from an unknown device emails the user (time, browser/OS, link to /forgot-password). The first device of an account is recorded silently.
- Reply templates: GET/POST/DELETE /api/admin/templates (admin). 4 French defaults are seeded once (app_flags). Chips under each ticket on /admin fill the reply box; a "Ready-made replies" card manages them.
- Bilingual templates: reply_templates have body (FR) + body_en (EN, optional). PUT /api/admin/templates/{id} edits. Defaults include English; a one-time upgrade (app_flags "templates_en_added") fills body_en on old seeded defaults. support_tickets.lang = language the user wrote from (SupportIn.lang from the UI); the chip fills body_en for "en" tickets when present, else French. Reply notification email also uses ticket.lang.
