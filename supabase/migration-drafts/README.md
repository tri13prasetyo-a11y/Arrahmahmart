# Supabase migration drafts

These files are reviewed drafts only. They have **not** been applied to the production database.

## Intended order

1. 01-public-views-and-rls.sql — safe public catalogue projections and operation-specific RLS. It restricts public table reads to the anonymous customer role; authenticated access is reserved for admin policies.
2. 02-order-state-and-restoration.sql — idempotent cancellation, stock/voucher restoration, points ledger flags, and text order-ID RPC signatures.
3. 03-authoritative-checkout.sql — database-calculated prices, stock, vouchers and points; atomic checkout; idempotent request IDs.
4. 04-function-execution-allowlist.sql — explicit execute grants for the RPCs used by the current application, including revocation of legacy UUID overloads.
5. 05-headlines-rls.sql — separate public read from admin-only write access for headlines. Review this policy proposal before applying.

## Before applying

- Take a verified backup and confirm restore availability.
- Review each draft against the live database schema, triggers and function overloads.
- Review the known legacy orders with empty/invalid bundle snapshots and any cancelled orders whose stock restoration history is unknown.
- Resolve the orphan tebus-murah record whose product no longer exists.
- Confirm that the public_bundles projection does not expose HPP or admin-only fields.
- Apply in a maintenance window with a rollback plan.
- Re-run the security advisor and the transaction verification checklist.

Do not run these files as one unreviewed batch. Do not apply the drafts from the browser SQL editor without understanding their effects.
