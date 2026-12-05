# Known issues and remediation status

This list is intentionally retained in the repository so future work continues from the current state rather than repeating the audit.

## Confirmed issues still requiring database work

- **RLS is too permissive:** several public tables have `FOR ALL USING (true)` policies, including customer and order data. Replace them with role- and operation-specific policies after checking every live application query.
- **RPC execute grants are broad:** public security-definer functions are executable by `anon` and/or `authenticated`. Revoke unused/unsafe functions, then grant only the exact roles required.
- **Order submission trusts browser totals:** `submit_order_safe` currently accepts client-supplied totals, item prices, points and voucher values. Recalculate from database rows and lock stock/voucher/customer rows inside one transaction.
- **Idempotency is incomplete:** `orders.request_id` exists, but the current submission function does not persist/check it. Add a unique partial index and return the existing order for a repeated request.
- **Cancellation restoration is incomplete:** current cancellation function returns used points but does not restore product stock or voucher quota. Use one idempotent restoration helper for cancellation and deletion.
- **Order deletion ID mismatch:** `orders.id` is text while `delete_order_with_restore` currently accepts UUID.
- **Order deletion helper is missing:** the current `delete_order_with_restore` calls `internal_restore_order_assets`, but no function with that name exists in the database. Deleting an order that is not already cancelled can therefore fail at runtime.
- **Public catalogue views are incomplete:** `public_bundles` omits `items`/`bundle_price`/`is_active`, `public_tebus_murah` omits tebus limits, `public_vouchers` omits discount metadata, and `public_store_settings` omits point settings required by the storefront.
- **Public views bypass RLS:** all five `public_*` views are currently SECURITY DEFINER views. They need a reviewed SECURITY INVOKER design with column-level grants; bundle item HPP must remain private.
- **Points may be granted twice:** the orders trigger grants points on transition to `Selesai`; older admin RPC code also contains manual point granting. Keep one authoritative grant path and make it idempotent.
- **Unsafe point-grant RPC:** `grant_order_points_safe` has no admin check and must not remain executable by public roles.
- **Customer history privacy:** customer information/history RPCs accept only a phone number. This is retained to honor the current UX request, but it does not verify ownership of that number.
- **Legacy schema naming:** store settings UI and DB use different names; customers use phone as primary key; orders use text IDs. Keep the adapters in code and do not assume conventional `id`/UUID fields.
- **Production preview boundary:** preview deployments must remain read-only and must not expose customer-private data or admin operations.

## Front-end fixes included in the current preview branch

- Correct Supabase project URL and publishable key are configured for this project.
- Preview client blocks non-read HTTP requests and hides admin/customer-private operations.
- Admin UI checks the `is_admin()` RPC after Supabase Auth session lookup.
- Order status/payment controls call guarded admin RPCs rather than directly updating order rows.
- Store settings payload maps `tagline` and `wa_admin` to their real database column names and omits the missing `store_address` field.
- Checkout opens a WhatsApp tab during the user gesture and redirects it only after the order RPC succeeds.
- Bundle stock reservation checks the quantity of the next bundle in the cart.
- Customer points editor/reset must use `customers.phone` as the primary key (checked in the modularization pass).

## Not yet production-ready

Do not promote the current preview to production until the SQL issues above are resolved, migrations are applied, database checks pass, and customer/admin regression tests pass.
