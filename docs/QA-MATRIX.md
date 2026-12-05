# Quality assurance matrix

## Current branch checks

| Area | Automated/static check | Live production mutation |
|---|---|---|
| HTML shell and script order | Passed in GitHub Actions | Not applicable |
| JavaScript syntax (current eager/lazy modules) | Passed in GitHub Actions | Not applicable |
| CSS asset and module delivery | HTTP 200 checked on Vercel Preview | Not applicable |
| Customer catalogue | Preview-only read from public views | No |
| Customer search/pagination | Syntax and source checks | No |
| Voucher date/quota/discount display | Source checks; requires DB view migration for all fields | No |
| Bundle and tebus display | Requires public view migration for complete fields | No |
| Checkout | UI updated; database transaction draft not applied | No |
| Customer order history and points | Real WhatsApp OTP UI and verified-session RPC draft; requires provider setup and negative tests | No |
| Admin dashboard | Read-only synthetic-data demo route added | No |
| Admin CRUD and reports | Role-aware UI, owner-only staff manager and AAL2 MFA UI; database enforcement is draft-only | No |
| Finance reporting | Cash-basis totals, trusted HPP snapshots, negative-margin handling and Jakarta dates tested in CI | No |
| Cancellation and stock restoration | SQL draft only; not applied | No |
| RLS and SECURITY DEFINER grants | SQL drafts 01–09 only; production remains exposed until applied and rechecked | No |
| Staff RBAC and MFA | Role matrix, owner Edge Function and AAL2 checks in source; migration/deployment pending | No |
| HPP and finance column privacy | Owner-only RPC design and column-level grants drafted; database verification pending | No |

## Safe preview links

- Customer storefront: use the Vercel Preview URL.
- Admin visual demo: append #admin-preview to the Preview URL. It uses synthetic sample orders/customers and never queries private production tables.
- The real admin login and all database writes remain available only on the production domain until the migration set is reviewed and released.

## Release gate

The branch must not be merged or promoted until:
- all nine database drafts have been reviewed against the live schema;
- a verified backup and rollback plan exist;
- RLS and function grants are applied and rechecked, including the final policy allow-list in migration 09;
- transaction tests pass for product, bundle, tebus, voucher, points, duplicate retry and cancellation;
- new paid orders carry a trusted HPP snapshot version; legacy orders without one are reconciled from source records before profit is claimed;
- customer OTP provider, staff invitation SMTP, owner MFA and all role-based positive/negative tests pass in a designated test environment;
- the owner approves production release.
