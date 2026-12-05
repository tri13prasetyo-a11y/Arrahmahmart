# Known issues and remediation status

This list is intentionally retained in the repository so future work continues from the current state rather than repeating the audit.

## Confirmed issues still requiring database work

- **RLS is too permissive in production:** several public tables still have broad policies, and Supabase reports headlines RLS is disabled. Drafts 01, 05, 06 and 09 replace them with operation- and role-specific policies; migration 09 is the final allow-list that drops every legacy policy first. None have been applied.
- **RPC execute grants are broad in production:** public SECURITY DEFINER functions are executable by anon/authenticated. Drafts 04, 06, 07 and 08 revoke legacy paths and retain only guarded checkout, staff, verified-customer and owner-finance RPCs.
- **Order submission trusts browser totals:** `submit_order_safe` currently accepts client-supplied totals, item prices, points and voucher values. Recalculate from database rows and lock stock/voucher/customer rows inside one transaction.
- **Idempotency is incomplete:** `orders.request_id` exists, but the current submission function does not persist/check it. Add a unique partial index and return the existing order for a repeated request.
- **Cancellation restoration is incomplete in production:** the current live function returns used points but does not restore product stock or voucher quota. A replacement is drafted in 02-order-state-and-restoration.sql; it is not applied yet.
- **Order deletion ID mismatch in production:** `orders.id` is text while the live `delete_order_with_restore` accepts UUID. Draft 02 replaces the RPC with a text ID signature.
- **Order deletion helper is missing:** the current `delete_order_with_restore` calls `internal_restore_order_assets`, but no function with that name exists in the database. Deleting an order that is not already cancelled can therefore fail at runtime.
- **Public catalogue views are incomplete in production:** `public_bundles` omits `items`/`bundle_price`/`is_active`, `public_tebus_murah` omits tebus limits, `public_vouchers` omits discount metadata, and `public_store_settings` omits point settings required by the storefront. Draft 01 adds safe projections.
- **Public views bypass RLS in production:** all five `public_*` views are currently SECURITY DEFINER views. Draft 01 switches them to SECURITY INVOKER with column-level grants and strips bundle HPP from the public projection.
- **Points may be granted twice in production:** the orders trigger grants points on transition to `Selesai`; the live admin status RPC also manually grants points. Draft 02 makes the trigger the sole idempotent grant path.
- **Unsafe point-grant RPC:** `grant_order_points_safe` remains executable by public roles in production. Draft 04 revokes it.
- **Customer history privacy in production:** phone-number-only customer RPCs are still public. Migration 07 revokes them and replaces them with verified-phone-session RPCs. The OTP UI is implemented in the development branch, but WhatsApp Phone Auth provider setup and migration remain pending.
- **Financial reports were not reliable:** the old dashboard recalculated HPP from today's product cost and clamped negative profit to zero. The new report uses paid/non-cancelled orders, versioned HPP snapshots, and preserves losses. Existing historical paid orders without trusted snapshots are explicitly marked incomplete.
- **Live finance baseline:** at the latest audit there are 8 orders: 7 cancelled and 1 unpaid, with no paid non-cancelled orders. Recognized omzet and profit are therefore Rp 0; the unpaid order is shown separately as potential value.
- **Staff access was all-or-nothing:** production admin membership had no role column. Draft 06 introduces owner/manager/staff, per-operation RLS, MFA gates and an audit trail. Draft 08 explicitly revokes legacy column-level grants, restores only safe catalogue fields, and hides HPP/finance snapshots from operational staff.
- **Shared delete PIN was weak:** development now removes the shared PIN prompt and requires owner plus MFA for transaction deletion. Production function remains unchanged until migrations 06 and 09 are applied.
- **Legacy schema naming:** store settings UI and DB use different names; customers use phone as primary key; orders use text IDs. Keep the adapters in code and do not assume conventional `id`/UUID fields.
- **Production preview boundary:** preview deployments remain read-only. A separate `#admin-preview` route displays synthetic sample data only; real admin login, private customer data and writes remain blocked in Preview.

- **Legacy promotion data:** the live database contains a tebus-murah row pointing to a product ID that no longer exists, plus bundle rows with empty items and zero price. The customer UI hides unusable tebus offers and empty/zero-price bundles; an admin must correct the source rows before they can be sold.

## Front-end fixes included in the current preview branch

- Correct Supabase project URL and publishable key are configured for this project.
- Preview client blocks non-read HTTP requests and hides admin/customer-private operations.
- Admin UI checks the `is_admin()` RPC after Supabase Auth session lookup.
- Order status/payment controls call guarded admin RPCs rather than directly updating order rows.
- Store settings payload maps `tagline` and `wa_admin` to their real database column names; migration 01 adds the `store_address` field before the updated form is released.
- Checkout opens a WhatsApp tab during the user gesture and redirects it only after the order RPC succeeds.
- Customer catalogue search is debounced, product cards are paginated, and images use lazy loading/async decoding.
- XLSX and Chart.js are loaded only when admin features need them; they are no longer downloaded by every customer visit.
- The catalogue cache is versioned and strips base64 images, HPP and admin-only settings before localStorage persistence.
- Promotion dates and voucher quota fallbacks are checked in the customer UI; invalid tebus offers with missing/out-of-stock products are hidden.
- Point redemption rounds to whole points so the displayed discount matches the points deducted.
- Checkout retries reuse a stored request ID for the same cart/customer payload; the server-side idempotency draft is 03-authoritative-checkout.sql.
- Bundle stock reservation checks the additional component quantity before adding another bundle.
- Customer points editor/reset must use `customers.phone` as the primary key (checked in the modularization pass).

## Not yet production-ready

Do not promote the current preview to production until the SQL issues above are resolved, migrations are applied, database checks pass, and customer/admin regression tests pass.
