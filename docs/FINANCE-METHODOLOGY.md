# Financial reporting rules

## Recognition basis

The admin overview and financial report use a cash-basis view:

- A sale is recognized only when `payment_status = 'Lunas'` and `status <> 'Dibatalkan'`.
- An unpaid order is shown separately as potential order value. It is not omzet, revenue or profit.
- A cancelled order contributes zero recognized revenue, HPP and profit, even if its payment flag was changed incorrectly in old data.
- Date filters and daily charts use Asia/Jakarta (WIB), not UTC date boundaries.

## Definitions

| Metric | Rule |
|---|---|
| Omzet kotor | Sum of the stored order subtotal for recognized paid orders |
| Diskon | Stored total discount, falling back to voucher + points discount fields |
| Omzet bersih | Sum of final amount actually marked paid and not cancelled |
| HPP | Sum of HPP captured from the product/bundle/tebus rows at checkout |
| Laba kotor | Omzet bersih minus HPP |
| Margin laba | Laba kotor divided by omzet bersih, multiplied by 100 |
| Potensi belum lunas | Value of non-cancelled orders that are not marked Lunas; not included in omzet |

Profit is not clamped to zero. If HPP exceeds net revenue, the report must show a negative loss and negative margin.

## HPP trust and historical orders

Current product HPP is mutable. It must never be used to recalculate the cost of an old order.

New orders created by the reviewed checkout migration will store:
- `orders.total_hpp`;
- `orders.net_profit`;
- per-item HPP snapshots in `items_json`;
- `orders.finance_snapshot_version = 1`.

Existing rows receive version 0 when the migration is applied. Their historical HPP is treated as unverified unless the owner performs a separate, documented reconciliation from purchase records. The UI shows "HPP belum memiliki snapshot tepercaya" and withholds profit and margin when any recognized paid order in the selected period is missing trusted HPP.

This is deliberate: an incomplete profit figure is safer than a fabricated one.

## Live database audit at 2026-12-05

The current production database contains:
- 8 orders in total;
- 7 cancelled orders;
- 1 non-cancelled order that is still unpaid;
- 0 paid, non-cancelled orders.

Therefore the current cash-basis report must show:
- omzet bersih: Rp 0;
- HPP: Rp 0 (no recognized paid sales);
- laba kotor: Rp 0;
- margin laba: — (undefined when omzet is zero);
- 1 unpaid order as potential value, not recognized revenue.

The cancelled order amounts must not be presented as current omzet. This audit is a snapshot and should be refreshed after new real orders are recorded.

## Export workbook

The Excel export contains:
1. Ringkasan Keuangan — the selected-period metrics and their recognition basis.
2. Rincian Transaksi — each order's amount, recognized revenue, verified HPP, profit, margin and finance-data status.

Blank HPP/profit/margin cells mean "not verified / not available", not zero.

## Permanent controls required before production release

- Apply and verify the authoritative checkout migration with HPP snapshots and idempotency.
- Prevent cancelled orders from having their payment status toggled.
- Keep point granting in one idempotent database trigger path only.
- Apply reviewed RLS and RPC execution allow-lists.
- Verify that stock, vouchers, points and finance snapshots all commit or roll back together.
- Reconcile legacy paid orders from source purchase records before including them in profit reporting.
