# Security policy

## Secrets

- Never commit Supabase service-role keys, secret API keys, database passwords, SMTP credentials or WhatsApp provider tokens.
- The browser may contain only the Supabase project URL and publishable/legacy anon key.
- Keep local credentials in ignored environment files and rotate any credential that is accidentally committed.

## Data handling

- Do not create synthetic customer orders or modify real customer points for testing.
- Do not export customer phone numbers, addresses or order history into issue reports or screenshots.
- Use the read-only Vercel preview for UI checks; it is not a substitute for database RLS.
- Customer profile, points and order history must require a verified WhatsApp Phone Auth session. The development branch replaces phone-number-only lookup with OTP, but production remains exposed until migrations 07 and 09 are applied and the WhatsApp provider is configured.

## Database changes

- Review RLS policies, table- and column-level grants, views and SECURITY DEFINER functions together.
- Apply migrations 01–09 in order; migration 09 must run last to remove every legacy permissive policy.
- Require AAL2 for sensitive admin operations and use unique owner/manager/staff accounts.
- Back up production before applying schema or transaction-function changes.
- Never promote a preview branch to production while security or transaction checks are failing.

## Reporting

Report suspected vulnerabilities privately to the repository owner. Include the affected component and safe reproduction details, but do not include real customer records or secrets.
