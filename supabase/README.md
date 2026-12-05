# Supabase project

Production project: `arrahmahmartsurabaya` (Free plan).

The production database is the source of truth. This repository contains the database contract and reviewed migration drafts; it must not contain service-role keys, passwords or other secrets.

## Safe schema-change process

1. Inspect the live schema and relevant function definitions.
2. Create each executable migration using the Supabase CLI migration workflow.
3. Review SQL for data loss, RLS/view security, function grants and transaction atomicity.
4. Back up production before applying any schema or function change.
5. Apply one focused migration at a time and verify with read-only SQL plus Supabase security/performance checks.
6. Deploy matching application code only after the database contract is ready.

No paid Supabase development branch is assumed or required for ordinary front-end development. Do not use production data for synthetic test orders.
