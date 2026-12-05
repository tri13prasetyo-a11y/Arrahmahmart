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
  'assets/js/21-admin-dashboard-orders.js',
  'assets/js/22-admin-products.js',
  'assets/js/23-admin-promotions.js',
  'assets/js/24-admin-customers-reports-settings.js',
  'assets/js/90-bootstrap.js',
];
const actualScripts = [...html.matchAll(/<script defer src="\/(assets\/js\/[^"]+)"><\/script>/g)].map((m) => m[1]);

assert.deepEqual(actualScripts, expectedScripts, 'Application scripts must be included in documented dependency order.');
assert.ok(html.includes('<link rel="stylesheet" href="/assets/css/app.css">'), 'Shared stylesheet must be linked.');
assert.equal([...html.matchAll(/<script>/g)].length, 0, 'Large inline application script must not return.');
assert.ok(!html.includes('YOUR_PROJECT_ID') && !html.includes('YOUR_SUPABASE_ANON_KEY'), 'Supabase placeholders must not be shipped.');

for (const file of [...expectedScripts, 'assets/css/app.css']) {
  assert.ok(fs.existsSync(file), `Missing required application file: ${file}`);
  assert.ok(fs.statSync(file).size > 0, `Application file is empty: ${file}`);
}

const core = fs.readFileSync('assets/js/00-core.js', 'utf8');
assert.ok(core.includes('IS_PREVIEW_MODE'), 'Preview safety mode must remain in core configuration.');
assert.ok(core.includes('SUPABASE_PUBLISHABLE_KEY'), 'The browser app must use a publishable key.');
assert.ok(!core.includes('service_role') && !core.includes('SUPABASE_SERVICE_ROLE_KEY'), 'A service-role key must never appear in browser code.');

console.log(`ArrahmahMart structure validated: ${actualScripts.length} ordered JS modules and shared CSS.`);
