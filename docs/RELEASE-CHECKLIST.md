# Release checklist

## Before merging

- [ ] GitHub Actions passes: app structure, all JavaScript syntax, finance tests, security contract, Deno Edge Function type-check and PostgreSQL parser for migrations 01–09.
- [ ] Vercel Preview returns HTTP 200 and has no runtime errors.
- [ ] Preview remains read-only; admin preview uses synthetic data only.
- [ ] No service-role/secret key appears in browser source or client bundle.
- [ ] Review the role matrix: owner, manager and staff each have separate accounts and permissions.
- [ ] Review OTP/MFA UI and ensure failed verification never falls back to phone-number-only access.
- [ ] Review all nine SQL drafts against the live schema, current policies, grants, triggers and row counts.
- [ ] Verify a restorable backup and rollback plan before production DDL.
- [ ] Review known legacy orders, empty bundle snapshots, cancelled orders without restoration flags and orphan promotion rows.

## Before production deployment

- [ ] Apply migrations 01–09 in order in a controlled maintenance window; migration 09 must run last to remove legacy permissive policy overlaps.
- [ ] Deploy the manage-staff Edge Function with verify_jwt enabled and server-side service-role secret configured.
- [ ] Configure Supabase Phone Auth with Twilio/Twilio Verify WhatsApp delivery, Auth redirect allow-list and rate limits.
- [ ] Configure custom SMTP for staff invitations and account recovery.
- [ ] Configure Auth password policy and leaked-password protection.
- [ ] Enroll the owner TOTP factor and verify an AAL2 session before inviting staff.
- [ ] Test owner, manager, staff and unauthenticated users with positive and negative database permission tests.
- [ ] Confirm anon cannot read customers, orders, admin_users, audit logs, HPP, finance snapshots or private settings columns.
- [ ] Confirm knowing a phone number alone cannot retrieve customer profile, points or order history.
- [ ] Confirm customer A cannot access customer B's profile/orders after OTP verification.
- [ ] Run controlled checkout, duplicate retry, stock, voucher, points and cancellation tests in a test environment or with approved test data.
- [ ] Re-run Supabase security advisors and verify no broad FOR ALL USING (true) policies or unintended SECURITY DEFINER grants remain.
- [ ] Confirm rollback deployment and database rollback plan.
- [ ] Obtain owner approval before merging/promoting to production.
