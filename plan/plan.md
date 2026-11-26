# Fix live-site login and add password reset

Wirebits users sign in with their email and password. On the live site (osseci.com), the owner/admin account securbits@gmail.com gets "Invalid email or password". This fix finds out why, restores access, and adds a self-service "Forgot password?" option for everyone.

## Who it's for
- The app owner (securbits@gmail.com), who needs to get back into the live site and the Admin page.
- Every kiosk operator and owner who forgets a password and needs to get back in without contacting support.

## Core features and experience
1. **Find out why the live login fails.** The live database is checked to see whether securbits@gmail.com exists there and what state it is in. The most likely cause: the owner account and the password Wirebits2026! were only ever created on the preview test site, so the live site has no such account, or has one with a different password. The live site never receives preview accounts.
2. **Restore access for securbits@gmail.com.**
   - If the account exists on the live site: use "Forgot password?" (below) to set a new password.
   - If it doesn't exist: sign up on the live site with securbits@gmail.com. Admin access follows the email automatically, so the Admin page appears straight away.
3. **"Forgot password?" on the login page:**
   - The user enters their email.
   - Wirebits emails a reset link, valid for 1 hour and usable once.
   - The link opens a "Choose a new password" page: new password plus confirmation, at least 8 characters.
   - After saving, the user is signed in, and every other device that was signed in to that account is signed out.
   - The screen always says "If an account exists for this email, we've sent a link", so nobody can use the form to find out which emails are registered.
   - Requests are limited to a few per email per hour to block spamming.
4. **"Change password" in the app** for a signed-in user: current password plus new password.
5. **Attendants (PIN login):** not covered by email reset. If an attendant forgets their PIN, the owner sets a new one in My kiosks, as today.

## User flow
1. Login page → "Forgot password?" → enter email → "Check your email".
2. Open the email → tap "Reset my password" → enter a new password twice → save → land on the dashboard.
3. Optionally, later: menu → "Change password".

## UI/UX feel
- Same calm, soft-coloured style as the current login screen, in French and English.
- Short, reassuring messages. Clear errors for an expired or already-used link, with a button to send a new one.
- The reset email uses the same Wirebits look as the evening summary emails.

## Implementation phases
- **Phase 1 (built now):** find the cause of the live login failure; "Forgot password?" by email link; reset page; "Change password" in the app; sign out other devices after a reset. Then redeploy so osseci.com gets it.
- **Phase 2:** confirm-your-email at sign-up, and a "new sign-in to your account" email alert.
- **Phase 3:** optional two-step sign-in, where a code is emailed after the password, for owners and the admin.

## Assumptions
- The problem is on the live site, so the cause is checked against the live data, not guessed from the preview.
- Preview accounts and passwords never carry over to the live site.
- No password is set or changed directly on anyone's live account. Access is restored through the user's own reset email, or by signing up if the account is missing.
- Reset emails go through the same built-in email service already sending the evening summaries. No new account or key is needed.
- Reset links expire after 1 hour and work once. Asking for a new link cancels any earlier one.
- The current email + password login stays. Nobody has to sign up again, and existing passwords keep working.
- Admin access stays tied to the email securbits@gmail.com.
