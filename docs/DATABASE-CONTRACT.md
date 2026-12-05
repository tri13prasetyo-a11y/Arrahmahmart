# Supabase database contract

This document records the schema details confirmed from the current `arrahmahmartsurabaya` project. Treat the database as the source of truth; verify this document against schema changes before coding.

## Primary keys and important tables

| Table | Primary key | Application purpose |
|---|---|---|
| `admin_users` | `user_id uuid` | Supabase Auth users allowed into admin |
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
- `get_customer_info_by_phone(p_phone text)` — existing customer details/points lookup.
- `get_customer_orders_by_phone(p_phone text)` — existing customer order-history lookup.
- `is_admin()` — returns whether `auth.uid()` belongs to `admin_users`.
- `admin_update_order_status(p_order_id text, p_status text)` — guarded admin status transition.
- `admin_toggle_order_payment_status(p_order_id text)` — guarded admin payment toggle.
- `delete_order_with_restore(p_order_id uuid, p_auth_code text)` currently has a UUID argument that does not match the text order ID; replace with a reviewed text overload before the UI relies on it.

## Security intent

- Public users may read catalogue-safe fields and submit a product request.
- Public users may submit an order only through the transaction RPC.
- Admin users may read private orders/customers and manage products/promotions/settings.
- Customers currently retrieve history and points by WhatsApp number to preserve the existing UX. This is not proof of phone ownership and remains a documented privacy risk until a stronger verification method is approved.
- Direct anonymous writes to products, customers, orders, vouchers, bundles, tebus offers and store settings must be removed after replacement RPC/view access is verified.

## Migration rules

Never change primary keys, rename columns or remove legacy columns as part of a routine feature release. Add compatible columns/functions first, deploy code that uses them, backfill only when reviewed, and remove old contracts only in a separate release after usage is confirmed.
