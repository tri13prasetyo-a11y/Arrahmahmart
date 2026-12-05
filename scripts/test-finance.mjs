import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync('assets/js/25-admin-finance.js', 'utf8');
const context = { window: {}, Intl, Date, Number, Math, Array, Object, String };
vm.runInNewContext(source, context);

const finance = context.window.ArrahmahFinance;
assert.ok(finance, 'Finance module must expose its pure calculation API.');

const paid = {
  status: 'Selesai',
  payment_status: 'Lunas',
  subtotal: 100000,
  total_discount: 10000,
  total_amount: 90000,
  total_hpp: 60000,
  finance_snapshot_version: 1,
  created_at: '2026-12-05T04:00:00.000Z'
};
const paidResult = finance.getOrderFinancials(paid);
assert.equal(paidResult.recognizedRevenue, 90000);
assert.equal(paidResult.recognizedGross, 100000);
assert.equal(paidResult.recognizedDiscount, 10000);
assert.equal(paidResult.hpp, 60000);
assert.equal(paidResult.profit, 30000);
assert.ok(Math.abs(paidResult.marginPercent - 33.3333333333) < 0.000001);

const unpaid = {
  status: 'Menunggu Konfirmasi',
  payment_status: 'Belum Lunas',
  subtotal: 50000,
  total_amount: 50000
};
const unpaidResult = finance.getOrderFinancials(unpaid);
assert.equal(unpaidResult.recognizedRevenue, 0);
assert.equal(unpaidResult.profit, null);
assert.equal(unpaidResult.potentialRevenue, 50000);

const cancelled = {
  status: 'Dibatalkan',
  payment_status: 'Lunas',
  subtotal: 70000,
  total_amount: 65000,
  total_hpp: 40000,
  finance_snapshot_version: 1
};
const cancelledResult = finance.getOrderFinancials(cancelled);
assert.equal(cancelledResult.recognizedRevenue, 0);
assert.equal(cancelledResult.profit, null);
assert.equal(cancelledResult.potentialRevenue, 0);

const legacyPaid = {
  status: 'Selesai',
  payment_status: 'Lunas',
  subtotal: 80000,
  total_amount: 80000,
  total_hpp: 0
};
const legacyResult = finance.getOrderFinancials(legacyPaid);
assert.equal(legacyResult.recognizedRevenue, 80000);
assert.equal(legacyResult.hpp, null);
assert.equal(legacyResult.profit, null);
assert.equal(legacyResult.financeStatus, 'HPP belum memiliki snapshot tepercaya');

const loss = finance.getOrderFinancials({
  status: 'Selesai',
  payment_status: 'Lunas',
  subtotal: 100000,
  total_amount: 90000,
  total_hpp: 95000,
  finance_snapshot_version: 1
});
assert.equal(loss.profit, -5000);
assert.ok(loss.marginPercent < 0, 'Losses must remain negative, never be clamped to zero.');

const legacyTotals = finance.getOrderFinancials({
  status: 'Selesai',
  payment_status: 'Lunas',
  subtotal: null,
  total_amount: 0,
  final_total: 45000,
  voucher_discount: 5000,
  points_discount: 0,
  total_hpp: 25000,
  finance_snapshot_version: 1
});
assert.equal(legacyTotals.netAmount, 45000);
assert.equal(legacyTotals.recognizedGross, 50000);
assert.equal(legacyTotals.recognizedDiscount, 5000);

const summary = finance.summarizeOrders([paid, unpaid, cancelled]);
assert.equal(summary.totalOrders, 3);
assert.equal(summary.cancelledOrders, 1);
assert.equal(summary.activeOrders, 2);
assert.equal(summary.paidOrders, 1);
assert.equal(summary.unpaidOrders, 1);
assert.equal(summary.grossRevenue, 100000);
assert.equal(summary.discounts, 10000);
assert.equal(summary.netRevenue, 90000);
assert.equal(summary.hpp, 60000);
assert.equal(summary.grossProfit, 30000);
assert.equal(summary.potentialRevenue, 50000);

const incompleteSummary = finance.summarizeOrders([paid, legacyPaid]);
assert.equal(incompleteSummary.missingHppOrders, 1);
assert.equal(incompleteSummary.hppComplete, false);
assert.equal(incompleteSummary.hpp, null);
assert.equal(incompleteSummary.grossProfit, null);
assert.equal(incompleteSummary.marginPercent, null);

const noSales = finance.summarizeOrders([unpaid, cancelled]);
assert.equal(noSales.netRevenue, 0);
assert.equal(noSales.grossProfit, 0);
assert.equal(noSales.marginPercent, null);

assert.equal(finance.getOrderDateKey({ created_at: '2026-12-05T17:30:00.000Z' }), '2026-12-06');
assert.equal(finance.getOrderDateKey({ iso_date: '2026-12-05' }), '2026-12-05');

console.log('Finance rules passed: cash-basis revenue, cancellation exclusion, trusted HPP, loss margin, legacy incompleteness and Jakarta dates.');
