import assert from 'node:assert/strict';
import fs from 'node:fs';

const rbac = fs.readFileSync('supabase/migration-drafts/06-staff-rbac-audit.sql', 'utf8');
const customer = fs.readFileSync('supabase/migration-drafts/07-verified-customer-access.sql', 'utf8');
const checkout = fs.readFileSync('supabase/migration-drafts/03-authoritative-checkout.sql', 'utf8');
const allowlist = fs.readFileSync('supabase/migration-drafts/04-function-execution-allowlist.sql', 'utf8');
const edge = fs.readFileSync('supabase/functions/manage-staff/index.ts', 'utf8');
const staffUi = fs.readFileSync('assets/js/27-admin-staff.js', 'utf8');
const securityUi = fs.readFileSync('assets/js/26-admin-security.js', 'utf8');
const customerUi = fs.readFileSync('assets/js/10-customer-session.js', 'utf8');
const financeColumns = fs.readFileSync('supabase/migration-drafts/08-finance-column-protection.sql', 'utf8');
const finalPolicies = fs.readFileSync('supabase/migration-drafts/09-final-policy-allowlist.sql', 'utf8');
const rbacMigration = fs.readFileSync('supabase/migration-drafts/06-staff-rbac-audit.sql', 'utf8');
const customerMigration = fs.readFileSync('supabase/migration-drafts/07-verified-customer-access.sql', 'utf8');
const auditMigration = rbacMigration;

for (const role of ['owner', 'manager', 'staff']) {
  assert.ok(rbac.includes(`v_role = '${role}'`), `RBAC permission matrix is missing ${role}.`);
}

assert.ok(rbac.includes("'staff.manage'") && rbac.includes("'finance.read'"), 'Owner-only permissions must exist.');
assert.ok(rbac.includes("v_aal <> 'aal2'"), 'Sensitive actions must require AAL2.');
assert.ok(rbac.includes('admin_users_select_self'), 'Staff identity rows must be self-readable only.');
assert.ok(rbac.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.orders'), 'Browser roles must not directly mutate orders.');
assert.ok(rbac.includes('REVOKE INSERT, UPDATE, DELETE ON TABLE public.admin_users'), 'Browser roles must not directly mutate staff roles.');
assert.ok(rbac.includes('admin_audit_logs') && rbac.includes('changed_fields'), 'Audit log must store metadata.');
assert.ok(rbac.includes('p_permission <> ALL (ARRAY['), 'Unknown permission names must fail closed.');
assert.ok(rbac.includes('SECURITY INVOKER') && rbac.includes('CREATE OR REPLACE FUNCTION public.is_admin()'), 'Admin membership checks should use caller RLS rather than a broad definer function.');
assert.ok(rbac.indexOf('CREATE TABLE IF NOT EXISTS public.admin_audit_logs') < rbac.indexOf('REVOKE ALL ON TABLE public.admin_audit_logs'), 'Audit table privileges must be revoked only after the table is created.');
assert.ok(!rbac.includes('to_jsonb(OLD)') || !rbac.includes('v_old, v_new'), 'Audit log must not persist raw before/after row values.');

for (const fn of ['get_customer_info_by_phone(text)', 'get_customer_orders_by_phone(text)']) {
  assert.ok(customer.includes(`REVOKE ALL ON FUNCTION public.${fn} FROM PUBLIC, anon, authenticated`), `Legacy phone lookup ${fn} must be revoked.`);
}
assert.ok(customer.includes('get_my_customer_info()') && customer.includes('get_my_customer_orders()'), 'Verified customer RPCs must exist.');
assert.ok(customer.includes('phone_confirmed_at IS NOT NULL'), 'Customer RPCs must require a confirmed phone.');
assert.ok(checkout.includes('Verifikasi nomor WhatsApp') && checkout.includes('v_auth_phone <> v_phone'), 'Points redemption must require the verified phone that owns the points.');

assert.ok(allowlist.includes('REVOKE ALL ON FUNCTION public.admin_reset_all_points()'), 'Unsafe point reset RPC must be revoked.');
assert.ok(allowlist.includes('REVOKE ALL ON FUNCTION public.grant_order_points_safe(uuid)'), 'Legacy point grant RPC must be revoked.');
assert.ok(edge.includes('verifiedClaims.aal !== \'aal2\'') && edge.includes('actor?.role !== \'owner\''), 'Staff Edge Function must enforce owner and MFA.');
assert.ok(edge.includes('auth.getUser(token)'), 'Staff Edge Function must validate the bearer JWT with Supabase Auth before reading its AAL claim.');
assert.ok(edge.includes("['manager', 'staff'].includes(role)"), 'Routine staff edits must not promote accounts to owner.');
assert.ok(edge.includes("if (target.role === 'owner')") && edge.includes('Owner accounts cannot be changed'), 'Routine staff management must not demote or deactivate owner accounts.');
assert.ok(!edge.includes("['owner', 'manager', 'staff'].includes(role)"), 'Owner promotion must not be available through routine staff edits.');
assert.ok(!edge.includes('.auth.mfa.getAuthenticatorAssuranceLevel('), 'Edge Function must not rely on absent browser session storage for MFA assurance.');
assert.ok(edge.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Service key must exist only in server Edge Function source.');
assert.ok(!staffUi.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Staff browser UI must never contain a service key.');
assert.ok(securityUi.includes('mfa.enroll') && securityUi.includes('mfa.verify'), 'TOTP enrollment and verification UI must exist.');
assert.ok(customerUi.includes('signInWithOtp') && customerUi.includes('verifyOtp'), 'Customer OTP flow must be real, not localStorage-only.');
assert.ok(financeColumns.includes('REVOKE SELECT ON TABLE public.products FROM authenticated'), 'Operational roles must not directly read product HPP.');
assert.ok(financeColumns.includes('REVOKE SELECT ON TABLE public.orders FROM authenticated'), 'Operational roles must not directly read finance snapshot columns.');
assert.ok(financeColumns.includes('REVOKE SELECT (id,name,hpp,price'), 'Legacy column-level product grants must be revoked before restoring the safe allow-list.');
assert.ok(financeColumns.includes('REVOKE SELECT (id,iso_date,display_date'), 'Legacy column-level order grants must be revoked before restoring the safe allow-list.');
assert.ok(financeColumns.includes('GRANT SELECT (id,name,price,promo_price,stock,points,tier_prices,variants,image_url,img_fit,img_height,created_at)') && financeColumns.includes('ON public.products TO anon;'), 'Anonymous catalogue reads must be limited to the public product projection.');
assert.ok(financeColumns.includes('private.get_owner_finance_orders_impl') && financeColumns.includes('SECURITY INVOKER'), 'Owner finance data must be returned through private MFA-gated implementation wrappers.');
assert.ok(financeColumns.includes('items_public'), 'Bundle reads must use the HPP-free public item projection.');
assert.ok(finalPolicies.includes('DROP POLICY') && finalPolicies.includes('pg_policy'), 'Final migration must remove all legacy permissive policy overlaps before creating its allow-list.');
assert.ok(finalPolicies.includes('customers_admin_read') && finalPolicies.includes('orders_admin_read'), 'Final RLS allow-list must protect customer and order reads.');
assert.ok(auditMigration.includes("TG_TABLE_NAME = 'customers' THEN NULL"), 'Audit record IDs must not store customer phone numbers.');
assert.ok(auditMigration.includes('Saldo poin pelanggan sudah terpakai'), 'Cancellation must not silently clamp away points already spent.');
assert.ok(auditMigration.includes('Jumlah item pesanan tidak valid'), 'Cancellation must not guess stock quantities from malformed order snapshots.');
assert.ok(customerMigration.includes('SECURITY INVOKER') && customerMigration.includes('private.get_my_customer_orders_impl'), 'Customer RPC wrappers must be invoker-only and delegate to private verified-session logic.');
for (const sql of [rbacMigration, customerMigration, financeColumns, finalPolicies]) {
  assert.equal((sql.match(/^AS \$(?!\$)$/gm) || []).length, 0, 'SQL function bodies must use valid paired dollar quotes.');
  assert.equal((sql.match(/^\$;$/gm) || []).length, 0, 'SQL function bodies must close with paired dollar quotes.');
}

console.log('Security contract passed: role matrix, AAL2 gates, customer OTP, protected staff Edge Function, audit metadata and RPC revocations.');
