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
