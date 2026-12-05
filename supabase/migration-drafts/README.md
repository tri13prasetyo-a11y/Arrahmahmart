# Migration drafts

Draft SQL belongs here until it has been reviewed against the live production schema and converted into a timestamped migration using the Supabase CLI.

Drafts are documentation only and must not be applied directly. Every approved migration must document:
- the reason for the change;
- the exact tables, functions, views, grants and RLS policies affected;
- compatibility with the currently deployed application;
- verification queries and rollback notes;
- confirmation that existing customer, product, order, voucher and points data are preserved.

Do not create or apply destructive changes without a verified backup and explicit release approval.
