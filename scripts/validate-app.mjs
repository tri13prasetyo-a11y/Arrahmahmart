import fs from 'node:fs';
import assert from 'node:assert/strict';

const html = fs.readFileSync('index.html', 'utf8');
const expectedScripts = [
  'assets/js/00-core.js',
  'assets/js/10-customer-session.js',
  'assets/js/11-customer-catalog.js',
  'assets/js/12-customer-cart.js',
  'assets/js/13-customer-requests.js',
  'assets/js/20-admin-core.js',
  'assets/js/90-bootstrap.js',
];
const actualScripts = [...html.matchAll(/<script defer src="\/(assets\/js\/[^"]+)"><\/script>/g)].map((m) => m[1]);
const lazyAdminModules = [
  'assets/js/21-admin-dashboard-orders.js',
  'assets/js/22-admin-products.js',
  'assets/js/23-admin-promotions.js',
  'assets/js/24-admin-customers-reports-settings.js',
  'assets/js/25-admin-finance.js',
  'assets/js/26-admin-security.js',
  'assets/js/27-admin-staff.js',
];

assert.deepEqual(actualScripts, expectedScripts, 'Application scripts must be included in documented dependency order.');
assert.ok(html.includes('<link rel="stylesheet" href="/assets/css/app.css">'), 'Shared stylesheet must be linked.');
assert.equal([...html.matchAll(/<script>/g)].length, 0, 'Large inline application script must not return.');
assert.ok(!html.includes('YOUR_PROJECT_ID') && !html.includes('YOUR_SUPABASE_ANON_KEY'), 'Supabase placeholders must not be shipped.');

for (const file of [...expectedScripts, ...lazyAdminModules, 'assets/css/app.css']) {
  assert.ok(fs.existsSync(file), `Missing required application file: ${file}`);
  assert.ok(fs.statSync(file).size > 0, `Application file is empty: ${file}`);
}

const core = fs.readFileSync('assets/js/00-core.js', 'utf8');
const catalog = fs.readFileSync('assets/js/11-customer-catalog.js', 'utf8');
const cart = fs.readFileSync('assets/js/12-customer-cart.js', 'utf8');
const finance = fs.readFileSync('assets/js/25-admin-finance.js', 'utf8');
const reports = fs.readFileSync('assets/js/24-admin-customers-reports-settings.js', 'utf8');
const financeMigration = fs.readFileSync('supabase/migration-drafts/03-authoritative-checkout.sql', 'utf8');
const css = fs.readFileSync('assets/css/app.css', 'utf8');
const allClientJs = [...expectedScripts, ...lazyAdminModules].map((file) => fs.readFileSync(file, 'utf8')).join('\\n');

assert.ok(core.includes('IS_PREVIEW_MODE'), 'Preview safety mode must remain in core configuration.');
assert.ok(core.includes('previewReadOnlyFetch'), 'Preview must block non-read HTTP requests.');
assert.ok(core.includes('SUPABASE_PUBLISHABLE_KEY'), 'The browser app must use a publishable key.');
assert.ok(core.includes('buildPublicCatalogCache'), 'Catalogue cache must use the public-safe allow-list.');
assert.ok(core.includes('cloudSyncPromise'), 'Cloud refreshes must be coalesced.');
const adminCore = fs.readFileSync('assets/js/20-admin-core.js', 'utf8');
assert.ok(adminCore.includes('ensureAdminModules'), 'Admin modules must be lazy-loaded on the admin route.');
for (const modulePath of lazyAdminModules) {
  assert.ok(adminCore.includes(modulePath), `Admin lazy loader is missing ${modulePath}.`);
}
assert.ok(!allClientJs.toLowerCase().includes('service_role'), 'A service-role key must never appear in browser code.');
assert.ok(!html.includes('xlsx.full.min.js') && !html.includes('chart.umd.min.js'), 'Admin-only libraries must not load on every customer visit.');
assert.ok(html.includes('oninput="debouncedRenderCatalog()"'), 'Customer search must use the debounced renderer.');
assert.ok(html.includes('href="#admin-preview"'), 'Preview must expose the read-only admin demo route.');
assert.ok(catalog.includes('PRODUCTS_PER_PAGE = 24'), 'Customer catalogue pagination must remain enabled.');
assert.ok(cart.includes('am_pending_order_request_v1'), 'Checkout retries must retain an idempotency request ID.');
assert.ok(finance.includes('finance_snapshot_version'), 'Finance calculations must require a versioned HPP snapshot.');
assert.ok(finance.includes('status') && finance.includes('Dibatalkan'), 'Cancelled orders must be excluded from recognized revenue.');
assert.ok(finance.includes('payment_status') && finance.includes('Lunas'), 'Only paid orders may count as recognized revenue.');
assert.ok(reports.includes('Ringkasan Keuangan') && reports.includes('Rincian Transaksi'), 'Financial export must include summary and detail worksheets.');
assert.ok(reports.includes('Margin laba'), 'Admin reports must show profit margin.');
assert.ok(financeMigration.includes('ADD COLUMN IF NOT EXISTS finance_snapshot_version'), 'Checkout migration must mark trusted HPP snapshots.');
assert.ok(financeMigration.includes('ROUND(v_total_hpp)'), 'Checkout migration must persist HPP at order time.');
const customerSession = fs.readFileSync('assets/js/10-customer-session.js', 'utf8');
const staffManager = fs.readFileSync('assets/js/27-admin-staff.js', 'utf8');
const securityModule = fs.readFileSync('assets/js/26-admin-security.js', 'utf8');
const rbacMigration = fs.readFileSync('supabase/migration-drafts/06-staff-rbac-audit.sql', 'utf8');
const customerSecurityMigration = fs.readFileSync('supabase/migration-drafts/07-verified-customer-access.sql', 'utf8');
const staffEdgeFunction = fs.readFileSync('supabase/functions/manage-staff/index.ts', 'utf8');
assert.ok(customerSession.includes("signInWithOtp") && customerSession.includes("verifyOtp"), 'Customer private data must require a real phone OTP session.');
assert.ok(core.includes("storageKey: 'am_customer_auth_v1'"), 'Customer phone auth must use a separate storage key from admin sessions.');
assert.ok(customerSession.includes('customerAuthClient.auth.getUser()') && !customerSession.includes('sbClient' + '.auth.getUser()'), 'Customer identity checks must not use the admin Auth session.');
assert.ok(cart.includes('Verifikasi WhatsApp dengan OTP') && cart.includes('customerAuthClient'), 'Points redemption must require the verified customer Auth session.');
assert.ok(!cart.includes('localStorage.setItem(CUSTOMER_PHONE_KEY'), 'Guest checkout must not persist or mark a phone number as verified.');
assert.ok(customerSession.includes("get_my_customer_orders") && customerSession.includes("get_my_customer_info"), 'Customer history must use verified-session RPCs, never phone parameters.');
assert.ok(!customerSession.includes("localStorage.setItem(CUSTOMER_PHONE_KEY"), 'A phone number in localStorage must never be treated as identity proof.');
assert.ok(securityModule.includes("mfa.enroll") && securityModule.includes("mfa.verify"), 'Admin TOTP MFA enrollment and verification must be present.');
assert.ok(staffManager.includes("functions.invoke('manage-staff'"), 'Staff changes must go through the protected Edge Function.');
assert.ok(rbacMigration.includes("private.has_staff_permission") && rbacMigration.includes("auth.jwt() ->> 'aal'"), 'Database RLS must enforce role permissions and AAL2.');
assert.ok(rbacMigration.includes("admin_audit_logs") && rbacMigration.includes("changed_fields"), 'Admin mutations must have an audit trail without storing before/after values.');
assert.ok(customerSecurityMigration.includes("phone_confirmed_at IS NOT NULL"), 'Customer history RPCs must require a confirmed phone.');
assert.ok(staffEdgeFunction.includes("verifiedClaims.aal !== 'aal2'") && staffEdgeFunction.includes("role !== 'owner'"), 'Staff management Edge Function must require owner and MFA.');
assert.ok(!allClientJs.includes('SUPABASE_SERVICE_ROLE_KEY'), 'Service-role credentials must never appear in browser modules.');
assert.ok(css.includes('.customer-product-card') && css.includes('.customer-hero-banner'), 'Customer visual system must remain in the shared stylesheet.');

assert.ok(html.includes('admin-invite-password-panel'), 'Staff invitations must require a private first password.');
assert.ok(customerSession.includes('logoutCustomerSession'), 'Customers must be able to sign out on shared devices.');
assert.ok(staffManager.includes('completeStaffInvitation'), 'Staff invitation password setup must be implemented.');
console.log(`ArrahmahMart structure validated: ${actualScripts.length} eager JS modules, ${lazyAdminModules.length} lazy admin modules, shared CSS and preview/performance safeguards.`);
