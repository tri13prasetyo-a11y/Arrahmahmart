# ArrahmahMart security operations

## Security model

The application uses defense in depth. UI visibility is a convenience only; PostgreSQL RLS, column privileges and guarded RPCs are the authorization boundary.

### Staff roles

| Capability | Owner | Manager | Staff |
|---|---:|---:|---:|
| Read/edit product catalogue | Yes | Yes | Yes |
| Change product HPP | Yes | No | No |
| Delete products | Yes | Yes | No |
| Create/edit vouchers, bundles and tebus offers | Yes | Yes | Yes |
| Delete promotions | Yes | Yes | No |
| View/manage orders and payment status | Yes | Yes | No |
| View customer contact/profile and points | Yes | Yes | No |
| Manually adjust/reset customer points | Yes | No | No |
| Manage product requests | Yes | Yes | Yes |
| Edit public store content | Yes | Yes | No |
| View finance reports and exports | Yes | No | No |
| Edit store/security settings | Yes | No | No |
| Invite, change or deactivate staff | Yes | No | No |
| Delete transactions | Yes | No | No |
| View admin audit trail | Yes | No | No |

Every privileged read or write listed above requires a verified TOTP MFA session (AAL2). Catalogue reads are available without MFA so staff can inspect the product list before enrolling, but mutations are denied until MFA is active.

### Staff account lifecycle

- The existing admin account is migrated to the owner role.
- New staff accounts are invited by email through the manage-staff Edge Function.
- A staff member sets their own password (minimum 12 characters) from the invitation link before admin access is granted.
- No shared admin password is distributed.
- The owner can assign manager/staff, or deactivate an account.
- Deactivation sets admin_users.is_active=false; RLS and RPC permission checks deny the next database request even if the old JWT remains in the browser.
- The last active owner cannot be demoted or deactivated through the staff UI.
- Direct browser writes to admin_users are revoked. The service-role key exists only in the Edge Function runtime.

## Customer privacy

- Guest checkout remains available; it does not grant access to profile, points or order history.
- Customer profile and order history require Supabase Phone Auth OTP.
- Customers can explicitly sign out on shared devices; sign-out clears local customer points/history state.
- The application requests WhatsApp OTP (channel: whatsapp) and verifies the token before accepting the Supabase Auth phone claim.
- The verified phone is read from the Auth session; localStorage values are never accepted as proof of identity.
- The public phone-parameter lookup RPCs are revoked in migration 07.
- The customer RPCs return only the caller's own profile and safe order fields. HPP, net profit and raw item JSON are excluded.
- Redeeming points requires a confirmed phone Auth session whose number matches the checkout number.
- Direct anonymous reads of customers and orders are revoked and RLS policies deny them.

### Required WhatsApp OTP setup

The app code is ready for Supabase Phone Auth, but delivery is not active until the owner configures a supported WhatsApp OTP provider:

1. In Supabase Dashboard, open Authentication > Providers > Phone.
2. Enable Phone Auth and configure a supported WhatsApp delivery provider (for example, Twilio Verify with WhatsApp enabled).
3. Set the WhatsApp sender/service credentials in the Supabase Auth provider configuration, not in browser code.
4. Set the Auth Site URL to the production application URL.
5. Add the production URL and approved Vercel Preview URL patterns to the Auth redirect allow-list.
6. Test send, verify, expired OTP, wrong OTP, resend rate limits and a second customer's isolation before enabling migration 07 in production.

If the provider is not configured, the UI must show a delivery error and keep customer history/points locked. Never fall back to phone-number-only access.

## Admin MFA

- Every admin role must enroll a TOTP factor using the Keamanan Akun tab.
- The app uses Supabase Auth MFA enrollment, challenge and verification.
- Sensitive RLS policies and RPCs require auth.jwt()->>'aal' = 'aal2'.
- The app does not expose an MFA disable action.
- If the owner loses their authenticator, recover the account through a verified owner recovery procedure in Supabase Auth; do not disable the database MFA gate as a workaround.

## Staff management Edge Function

Source: supabase/functions/manage-staff/index.ts

Configuration:
- verify_jwt = true is set in supabase/config.toml.
- SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are read only from the Edge Function environment.
- Set APP_BASE_URL to the production app URL.
- Set ALLOWED_ORIGINS to comma-separated production and approved preview origins.
- Do not put service-role or secret keys in Vercel client environment variables, GitHub source, HTML, or browser JavaScript.
- Configure custom SMTP in Supabase Auth so invitation emails can be delivered reliably.

The Edge Function verifies the caller with Auth, checks AAL2, confirms the caller is an active owner, validates all inputs, protects the last owner and writes an audit event. It must be deployed only after migration 06 has been applied and verified.

## Database protection

- RLS is enabled on every exposed table.
- Public catalogue views use SECURITY INVOKER and allow-listed columns. Migration 08 explicitly revokes legacy column-level grants before restoring only safe product, bundle, store-setting and promotion columns.
- Anonymous users can read only public catalogue/content projections and submit product requests.
- Anonymous users cannot read customer, order, admin-user, audit or finance data.
- Order writes happen only through guarded transaction RPCs.
- HPP, order total HPP, net profit and raw order-item snapshots are hidden from operational staff using column-level grants.
- Owner finance data is returned only through MFA-gated RPCs.
- Audit logs record actor, operation, table, record ID and changed field names. They do not store before/after customer PII or secret values.
- Legacy SECURITY DEFINER RPCs are revoked unless explicitly required by the application.

## Auth hardening in Supabase Dashboard

These settings require an owner to configure and verify them in the dashboard:
- Enable leaked-password protection.
- Set a strong password policy (minimum 12 characters; prefer 14+).
- Configure custom SMTP for staff invitations and recovery emails.
- Configure WhatsApp Phone Auth and rate limits.
- Enable CAPTCHA (Turnstile or hCaptcha) for public OTP/sign-in flows if supported by the configured Auth provider.
- Review Auth redirect URLs and remove unused origins.
- Keep MFA enabled for every staff account.
- Review Auth logs for OTP abuse and repeated failed sign-ins.

## Release order and verification

Apply the SQL drafts in this order only after backup and test-environment verification. Migration 09 is mandatory and must run last because PostgreSQL combines permissive policies with OR:

1. 01-public-views-and-rls.sql
2. 02-order-state-and-restoration.sql
3. 03-authoritative-checkout.sql
4. 04-function-execution-allowlist.sql
5. 05-headlines-rls.sql
6. 06-staff-rbac-audit.sql
7. 07-verified-customer-access.sql
8. 08-finance-column-protection.sql
9. 09-final-policy-allowlist.sql
9. 09-final-policy-allowlist.sql

Then deploy manage-staff, set its environment secrets, deploy the updated frontend, configure Auth Phone/WhatsApp and SMTP, enroll the owner MFA, and invite a test staff account.

Required negative tests:
- anon cannot read customers, orders, admin_users, admin_audit_logs, product HPP or order finance fields;
- knowing a customer's phone number alone cannot retrieve profile, points or orders;
- a customer with verified phone A cannot read phone B's data;
- staff cannot read orders/customers/finance or delete products/promotions;
- manager cannot read finance/HPP, edit store settings, adjust points, manage staff or delete orders;
- AAL1 admin sessions cannot perform sensitive reads/writes even when a UI button is forced;
- a deactivated staff account loses access on the next database request;
- the last active owner cannot be deactivated;
- owner with AAL2 can perform permitted actions;
- audit logs record staff actions without storing sensitive values.

Do not promote the Preview or merge the pull request until all positive and negative tests pass.
