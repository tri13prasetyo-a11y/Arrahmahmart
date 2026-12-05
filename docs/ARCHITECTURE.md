# Application architecture

## Current design

The application is intentionally being modularized without a full UI rewrite. The existing storefront and admin markup remain in `index.html`; CSS and JavaScript are separated into stable, named files. This keeps the current design and behavior while making future changes local to the relevant feature.

### Front-end files and load order

| Order | File | Responsibility |
|---|---|---|
| 00 | `assets/js/00-core.js` | Supabase client, shared state, utilities, price helpers, cache and cloud sync |
| 10 | `assets/js/10-customer-session.js` | Customer phone session, points and order history |
| 11 | `assets/js/11-customer-catalog.js` | Products, vouchers, bundles and tebus murah catalogue |
| 12 | `assets/js/12-customer-cart.js` | Cart, discounts, points, checkout and order submission |
| 13 | `assets/js/13-customer-requests.js` | Product requests, WhatsApp helpers and image compression |
| 20 | `assets/js/20-admin-core.js` | Routing, login, admin authorization and lazy admin-module loader |
| 21 | `assets/js/21-admin-dashboard-orders.js` | Overview, statistics and order operations — lazy-loaded |
| 22 | `assets/js/22-admin-products.js` | Product CRUD and spreadsheet import/export — lazy-loaded |
| 23 | `assets/js/23-admin-promotions.js` | Voucher, bundle and tebus murah administration — lazy-loaded |
| 24 | `assets/js/24-admin-customers-reports-settings.js` | Customers, reports and store settings — lazy-loaded |
| 25 | `assets/js/25-admin-finance.js` | Shared finance calculations — lazy-loaded |
| 26 | `assets/js/26-admin-security.js` | Admin TOTP MFA enrollment and AAL2 verification — lazy-loaded |
| 27 | `assets/js/27-admin-staff.js` | Owner-only staff management UI — lazy-loaded |
| 90 | `assets/js/90-bootstrap.js` | Event registration and application startup |

The customer/core scripts (00, 10–13, 20 and 90) are classic scripts loaded with `defer` in dependency order. Admin feature modules (21–27) are loaded sequentially only after the admin route is opened. The current app uses shared top-level state and global handler functions because the existing HTML contains inline event handlers. Do not add a second declaration of a shared top-level `const` or `let`. A later migration to ES modules should be incremental and must expose only required UI handlers on `window`.

## Feature change rules

- Put new customer behavior in the relevant `10–13` file.
- Put new admin behavior in the relevant `20–27` file.
- Keep shared configuration, reusable formatting, data synchronization and cross-feature state in `00-core.js`.
- Keep startup/listener registration in `90-bootstrap.js` only.
- Keep CSS additions in `assets/css/app.css`; avoid adding new inline style blocks.
- Do not duplicate pricing, voucher, points or stock rules in multiple UI functions. Shared rules belong in one helper and database validation remains authoritative.
- Avoid changing existing DOM IDs or global handler names unless every reference is updated together.

## Data and trust boundaries

- Supabase is the source of truth for products, stock, orders, customers, points, vouchers and store settings.
- Browser calculations are for display only. The database transaction must validate prices, stock, vouchers and points before committing an order.
- Public browser code may contain only the Supabase URL and publishable key. Never expose service-role keys, passwords or secret tokens.
- Customer history and points in the new branch require a verified WhatsApp Phone Auth session; the old phone-number-only RPCs are revoked by migration 07.
- Admin access requires a valid Supabase Auth session, an active `public.admin_users` row, a role-specific permission and AAL2 for sensitive operations. RLS and column grants enforce this even if UI controls are forced.

## Environments

- `main` is production source.
- `fix/arrahmahmart-stability` is the working branch.
- Vercel preview deployments use a read-only Supabase client guard. Real order submission, customer-private RPC calls and admin routes must remain disabled in preview.
- Production Supabase migrations are applied only after backup, review and release checks. No paid Supabase development branch is required for routine code work.
