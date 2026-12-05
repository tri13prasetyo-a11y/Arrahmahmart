# Development workflow

## Branch policy

1. Develop on `fix/arrahmahmart-stability`.
2. Commit focused changes with descriptive messages.
3. Let Vercel create a preview from the branch.
4. Verify the preview is read-only and the production domain is unchanged.
5. Open a pull request to `main` only when feature and database checks pass.
6. Promote to production only after the owner approves the release.

## Adding a feature

1. Identify the existing feature module before editing.
2. Reuse existing helpers and state; do not create a parallel cart, price or customer store.
3. If a new module is needed, add it to `assets/js/` with a numbered prefix and add its script tag in `index.html` in dependency order.
4. Add or update documentation in `docs/` when the feature changes a data contract or workflow.
5. Add database changes as reviewed Supabase migrations; do not patch production schema ad hoc.
6. Run the validation commands in the root README.
7. Test the relevant customer and admin flows in the preview. Preview must not write to production.

## Minimum manual regression checks

- Catalogue loads and search/category filters work.
- Product, bundle and tebus items use current database prices and available stock.
- Voucher eligibility and points calculations are consistent with the database transaction.
- Cart remains intact after refresh and clears only after a confirmed successful order.
- Order submission is idempotent and WhatsApp opens after a successful database commit.
- Customer can still use the existing WhatsApp-number flow for order history and points.
- Admin login checks both Supabase Auth and `is_admin()`.
- Admin status/payment changes use guarded RPCs, not direct browser updates to order rows.
- Product, voucher, bundle, tebus and store settings CRUD remain admin-only.
- Cancellation/deletion restore stock, voucher quota and points exactly once.

## Production safeguards

- Back up the database before schema or transaction-function changes.
- Review migration SQL and security grants before applying.
- Do not test by creating fake orders or modifying real stock/points in production.
- Keep the last known-good Vercel production deployment available for rollback.
