# Release checklist

## Before merging

- [ ] GitHub Actions validation passes.
- [ ] All JS files pass `node --check`.
- [ ] Preview renders without console errors.
- [ ] Preview reads public catalogue views and remains write-blocked.
- [ ] No service-role/secret key appears in source or client bundle.
- [ ] Admin role check and customer phone flow are regression-tested.
- [ ] Database migration reviewed against the live schema and current row counts.
- [ ] Backup/restore path confirmed before production DDL.
- [ ] Transaction RPC tests cover stock, voucher quota, points, duplicate submissions and cancellation.

## Before production deployment

- [ ] Apply reviewed migration to Supabase production.
- [ ] Run Supabase security/performance/health checks.
- [ ] Confirm anonymous users cannot read/write private customer/order tables directly.
- [ ] Confirm public catalogue views expose only approved columns.
- [ ] Confirm admin functions reject non-admin authenticated users and anonymous users.
- [ ] Run a controlled end-to-end test using a designated test product or test environment; never mutate real customer balances without approval.
- [ ] Confirm rollback deployment and database rollback plan.
- [ ] Obtain owner approval before merging/promoting to production.
