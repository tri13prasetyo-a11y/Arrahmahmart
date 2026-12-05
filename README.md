# ArrahmahMart

ArrahmahMart is a lightweight customer storefront and admin dashboard backed by Supabase and hosted on Vercel.

## Source of truth

- `index.html` is the stable page shell and customer/admin markup.
- `assets/css/app.css` contains shared brand styles.
- `assets/js/` contains feature-focused JavaScript files loaded in a fixed order.
- `supabase/` documents database contracts and migration conventions.
- `docs/` records architecture, known issues, development workflow and release checks.

## Development branch

Work on `fix/arrahmahmart-stability`. Do not push unfinished work to `main`. Vercel creates a preview deployment from this branch. The preview is read-only against the production Supabase project; it must not be used to submit real orders.

## Local validation

Run:

```sh
node scripts/validate-app.mjs
for file in assets/js/*.js; do node --check "$file"; done
node scripts/test-finance.mjs
node scripts/test-security-contract.mjs
```

No build framework is required for the current static application.

## Important safety rules

1. Never put a Supabase service-role or secret key in browser code. Only the publishable/anon key may be public.
2. Keep production data intact. Never reset or seed production with test records.
3. All database schema changes must be reviewed and stored as Supabase migrations before release.
4. Guest checkout remains available, but customer profile, points and order history require verified WhatsApp OTP. Never restore phone-number-only access.
5. Do not merge to `main` or promote a production deployment until the release checklist is complete.

See [Architecture](docs/ARCHITECTURE.md), [Security operations](docs/SECURITY-OPERATIONS.md), [Development workflow](docs/DEVELOPMENT.md), [Performance](docs/PERFORMANCE.md), [Finance methodology](docs/FINANCE-METHODOLOGY.md), [QA matrix](docs/QA-MATRIX.md), [Database contract](docs/DATABASE-CONTRACT.md), [Transaction flow](docs/TRANSACTION-FLOW.md), [Known issues](docs/KNOWN-ISSUES.md), [Release checklist](docs/RELEASE-CHECKLIST.md) and [Security policy](SECURITY.md).
