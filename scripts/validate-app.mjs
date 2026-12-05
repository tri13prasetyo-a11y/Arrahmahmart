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
assert.ok(css.includes('.customer-product-card') && css.includes('.customer-hero-banner'), 'Customer visual system must remain in the shared stylesheet.');

console.log(`ArrahmahMart structure validated: ${actualScripts.length} eager JS modules, ${lazyAdminModules.length} lazy admin modules, shared CSS and preview/performance safeguards.`);
