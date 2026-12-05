# Order and transaction rules

This document is the shared contract for the customer checkout, admin order screen and Supabase transaction functions.

## Checkout inputs

The browser sends customer name, normalized WhatsApp number, address, payment method, note, item identifiers/quantities, voucher code, points requested and an idempotency request ID. Guest checkout remains available; redeeming points requires a verified Supabase Phone Auth session whose phone matches the checkout number. Browser-supplied prices, discounts, HPP, stock and points totals are display hints only; the database must recalculate them from current rows.

## Supported cart item types

| Type | Identifier | Stock source | Server price source |
|---|---|---|---|
| Product | `productId` | `products.stock` | product promo/base price plus quantity tier |
| Tebus murah | `tebusId` and `productId` | `products.stock` | `tebus_murah.tebus_price` |
| Bundle | `bundleId` and database `bundles.items` | each component product | `bundles.bundle_price` |

Bundle stock must be reserved per component quantity multiplied by bundle quantity. Tebus eligibility is calculated from qualifying non-tebus subtotal, `min_spend`, `max_qty` and `allow_multiple`.

## Atomic order creation

One database transaction must:
1. Lock the customer row, voucher row, bundle/tebus rows and product stock rows as needed.
2. Check that all products/promotions still exist and are active.
3. Recalculate item prices, subtotal, voucher discount, points discount, HPP and earned points.
4. Reject insufficient stock, expired/inactive vouchers, exhausted voucher quota, insufficient customer points or invalid tebus eligibility.
5. Decrement each product's stock without allowing negative inventory.
6. Increment voucher usage exactly once.
7. Deduct only the verified points amount.
8. Insert the order and its normalized item snapshot.
9. Persist the request ID so a retry cannot create a duplicate order.

If any step fails, the entire transaction must roll back.

## Order status

Allowed customer-visible statuses are:
- Menunggu Konfirmasi
- Diproses
- Dikirim
- Selesai
- Dibatalkan

A cancelled order cannot be reopened. A completed order cannot return to an earlier processing state; an admin may cancel it only through the restoration transaction.

## Points

- Points are granted once on the first transition to Selesai.
- The grant must be recorded on the order so a repeated status update cannot grant again.
- Cancellation restores points used and reverses earned points only when the grant was recorded.
- Legacy orders created before the grant ledger/flag existed require conservative handling; do not infer historical grants or rewrite balances automatically.

## Cancellation and deletion

Cancellation locks the order and restores product stock, voucher usage and points in one transaction. A restoration flag prevents a second cancellation from restoring assets twice.

Deletion requires admin authorization and a successful/previously recorded restoration. Legacy cancelled orders without a restoration record must be audited manually before deletion.

## Current implementation status

The current production `submit_order_safe` function still trusts browser-supplied prices/totals, does not use the request ID for idempotency, and does not reject insufficient stock. Existing cancellation does not restore stock or voucher usage. The SQL changes in `supabase/migration-drafts/` are drafts only and have not been applied to production. Migrations 01–09 must be reviewed and applied in order before this updated flow is released.
