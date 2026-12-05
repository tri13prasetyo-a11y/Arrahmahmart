# Changelog

## Unreleased — stability and maintainability

- Split the single inline application script into ordered, feature-focused JavaScript files without changing the storefront/admin markup.
- Move brand CSS into `assets/css/app.css`.
- Add architecture, development, database-contract, known-issues and release-checklist documentation.
- Add dependency-free static validation and JavaScript syntax checks in GitHub Actions.
- Preserve the existing WhatsApp-number customer experience and the read-only Vercel preview boundary.
- Improve customer storefront styling, responsive product cards, search debounce and 24-item pagination.
- Defer core scripts and lazy-load XLSX/Chart.js only for admin workflows.
- Sanitize and version local catalogue cache; deduplicate concurrent cloud refreshes.
- Add a read-only synthetic-data admin demo route for visual QA without exposing private production data.
- Add draft-only Supabase migrations for public-view/RLS hardening, order restoration, authoritative checkout and function grants.
- Add performance and QA documentation; production database migrations remain unapplied.
- Add a shared finance rules module for cash-basis omzet, trusted HPP, laba kotor and margin.
- Exclude cancelled and unpaid orders from recognized omzet; show unpaid value separately as potential revenue.
- Withhold profit and margin for paid legacy orders without a trusted HPP snapshot; preserve negative profit when HPP exceeds revenue.
- Add Jakarta-timezone date grouping, an Excel workbook with summary and transaction sheets, and finance calculation regression tests in CI.
- Add a finance snapshot version to the authoritative checkout migration and prevent payment status changes on cancelled orders.
- Add a reviewed draft for the critical headlines RLS finding and revoke legacy UUID overloads in the RPC allow-list draft.
- Replace phone-number-only customer identity with WhatsApp OTP backed by Supabase Phone Auth; profile/history RPCs require a verified session.
- Add owner/manager/staff role permissions, MFA enrollment/challenge UI and an owner-only staff invitation/deactivation Edge Function.
- Require AAL2 for sensitive database reads and writes; protect staff management and transaction deletion.
- Add admin audit metadata triggers that store actor/action/record/changed fields without before/after PII.
- Hide HPP, order finance snapshots and raw item JSON from operational staff through column-level grants and owner-only RPCs.
- Remove the shared transaction-delete PIN in development; owner plus MFA is required.
- Add security operations documentation and security-contract regression tests. Database migrations and Edge Function deployment remain pending.
- Add a final RLS policy allow-list migration that removes all legacy permissive policy overlaps before rebuilding explicit customer/staff permissions.
- Restrict audit metadata so customer phone numbers are never stored as audit record identifiers.
