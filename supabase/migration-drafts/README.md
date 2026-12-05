# Supabase migration drafts

These files are reviewed drafts only. They have **not** been applied to the production database.

## Intended order

1. 01-public-views-and-rls.sql — safe public catalogue projections and operation-specific RLS.
2. 02-order-state-and-restoration.sql — idempotent cancellation, stock/voucher restoration, points ledger flags and text order-ID RPC signatures.
3. 03-authoritative-checkout.sql — database-calculated prices, stock, vouchers and points; atomic checkout; idempotent request IDs; trusted HPP snapshot version.
4. 04-function-execution-allowlist.sql — explicit execute grants for required RPCs and revocation of legacy UUID overloads.
5. 05-headlines-rls.sql — separate public read from admin-only write access for headlines.
6. 06-staff-rbac-audit.sql — owner/manager/staff roles, MFA-gated database permissions, private authorization helpers and append-only audit metadata.
7. 07-verified-customer-access.sql — revoke phone-number-only customer lookup and require a verified Auth phone session for profile/order history.
8. 08-finance-column-protection.sql — revoke legacy column-level grants, restore safe public catalogue columns, remove direct staff access to HPP/net profit/raw order snapshots, and provide owner-only MFA RPCs.
9. 09-final-policy-allowlist.sql — drop every pre-existing policy on the protected tables, then create one final explicit policy set. This must run last so legacy permissive policies cannot overlap.
9. 09-final-policy-allowlist.sql — drop all overlapping legacy policies on application tables and install the final role-specific RLS allow-list.

## Required external setup

- Configure Supabase Phone Auth with an approved WhatsApp OTP provider before applying migration 07.
- Configure custom SMTP and Auth redirect URLs before using the manage-staff Edge Function.
- Deploy supabase/functions/manage-staff only after migration 06 is applied and verified.
- Set APP_BASE_URL and ALLOWED_ORIGINS in the Edge Function environment. Keep SUPABASE_SERVICE_ROLE_KEY server-side only.
- Enroll the existing owner in TOTP MFA before using any sensitive read/write feature.

## Before applying

- Take a verified backup and confirm restore availability.
- Review every draft against the live database schema, triggers and function overloads.
- Review legacy orders with empty/invalid bundle snapshots and cancelled orders whose stock restoration history is unknown.
- Resolve the orphan tebus-murah row whose product no longer exists.
- Confirm public_bundles and items_public never expose HPP or private fields.
- Apply in a maintenance window with a rollback plan.
- Re-run Supabase security advisors and positive/negative permission tests.

Do not run these files as one unreviewed batch. Do not apply the drafts from the browser SQL editor without understanding their effects.
