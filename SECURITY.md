# Security policy

## Secrets

- Never commit Supabase service-role keys, secret API keys, database passwords, SMTP credentials or WhatsApp provider tokens.
- The browser may contain only the Supabase project URL and publishable/legacy anon key.
- Keep local credentials in ignored environment files and rotate any credential that is accidentally committed.

## Data handling

- Do not create synthetic customer orders or modify real customer points for testing.
- Do not export customer phone numbers, addresses or order history into issue reports or screenshots.
- Use the read-only Vercel preview for UI checks; it is not a substitute for database RLS.
- Treat the current phone-number-only customer history flow as a known privacy limitation.

## Database changes

- Review RLS policies, grants, views and SECURITY DEFINER functions together.
- Back up production before applying schema or transaction-function changes.
- Never promote a preview branch to production while security or transaction checks are failing.

## Reporting

Report suspected vulnerabilities privately to the repository owner. Include the affected component and safe reproduction details, but do not include real customer records or secrets.
