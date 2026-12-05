# Supabase database contract

This document records the schema details confirmed from the current `arrahmahmartsurabaya` project. Treat the database as the source of truth; verify this document against schema changes before coding.

## Primary keys and important tables

| Table | Primary key | Application purpose |
|---|---|---|
| `admin_users` | `user_id uuid` | Supabase Auth users allowed into admin; migration 06 adds `role`, `is_active`, `display_name`, `created_by`, `updated_at` |
| `products` | `id bigint` | Product catalogue, price, stock and points |
| `bundles` | `id bigint` | Bundle price and JSON item composition |
| `tebus_murah` | `id bigint` | Conditional low-price product offers |
| `vouchers` | `id bigint` | Voucher eligibility, discount and quota |
| `customers` | `phone text` | Customer identity, address and points |
| `orders` | `id text` | Transactions; includes `items_json`, totals and status |
| `store_settings` | `id integer` | Store identity, WhatsApp, bank and points settings |
| `product_requests` | `id text` | Customer product requests |

## Column-name compatibility

- `store_settings.tagline` is the database column; UI state uses `store_tagline`.
- `store_settings.wa_admin` is the database column; UI state uses `admin_wa`.
- `store_settings.store_address` is not present in the current production table. Draft 01 adds it and exposes it through the safe public settings view; do not release the updated settings form before that migration is applied.
- `customers.phone` is the primary key. Do not query or update customers by a non-existent `id` column.
- `orders.id` is `text`, not UUID. RPC overloads taking `text` must be used unless the schema is deliberately migrated.

## Existing RPC contracts

- `submit_order_safe(p_order jsonb)` — customer order submission. Must become the sole transaction boundary for order creation.
- Production currently exposes `get_customer_info_by_phone(p_phone text)` and `get_customer_orders_by_phone(p_phone text)`; they are unsafe because phone possession is not verified.
- Migration 07 revokes phone-parameter lookups and replaces them with `get_my_customer_info()` and `get_my_customer_orders()`, which derive the phone from a verified Supabase Auth session.
- Migration 06 adds owner/manager/staff roles and database permission helper `private.has_staff_permission(text)`; migration 08 adds owner-only finance/HPP RPCs.
- `is_admin()` — returns whether `auth.uid()` belongs to `admin_users`.
- `admin_update_order_status(p_order_id text, p_status text)` — guarded admin status transition.
- `admin_toggle_order_payment_status(p_order_id text)` — guarded admin payment toggle.
- The live `delete_order_with_restore` overload does not match text order IDs and relies on a missing restore helper. Migration 06 replaces it with `delete_order_with_restore(p_order_id text)`, owner-only with AAL2.

## Security intent

- Public users may read catalogue-safe fields and submit a product request.
- Public users may submit an order only through the transaction RPC.
- Staff can manage products/promotions and product requests but cannot read customer/order/finance data.
- Managers can manage operations and read orders/customers after MFA, but cannot see finance/HPP, adjust points, manage staff or delete transactions.
- Owners have full permissions after MFA; staff changes go through the owner-only Edge Function.
- Guest checkout may use a WhatsApp number without login. Customer history and points require verified WhatsApp OTP. Point redemption is allowed only when the verified Auth phone matches the checkout phone.
- Direct anonymous writes to products, customers, orders, vouchers, bundles, tebus offers and store settings must be removed after replacement RPC/view access is verified.

## Migration rules

Never change primary keys, rename columns or remove legacy columns as part of a routine feature release. Add compatible columns/functions first, deploy code that uses them, backfill only when reviewed, and remove old contracts only in a separate release after usage is confirmed.
