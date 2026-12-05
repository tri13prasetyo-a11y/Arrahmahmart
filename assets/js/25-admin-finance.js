/* Finance calculations shared by the admin overview and reports.
 * All recognized sales are cash-basis: paid and not cancelled.
 * Profit is shown only when a trusted HPP snapshot exists on the order.
 */
window.ArrahmahFinance = (() => {
    'use strict';

    const amount = value => {
        const parsed = Number(value);
        return Number.isFinite(parsed) ? Math.round(parsed) : 0;
    };

    const isCancelled = order => String(order?.status || '') === 'Dibatalkan';
    const isPaid = order => String(order?.payment_status || '') === 'Lunas';

    function getOrderDateKey(order) {
        if (order?.created_at) {
            const date = new Date(order.created_at);
            if (!Number.isNaN(date.getTime())) {
                const parts = new Intl.DateTimeFormat('en-CA', {
                    timeZone: 'Asia/Jakarta',
                    year: 'numeric',
                    month: '2-digit',
                    day: '2-digit'
                }).formatToParts(date);
                const part = type => parts.find(item => item.type === type)?.value || '';
                return `${part('year')}-${part('month')}-${part('day')}`;
            }
        }
        return String(order?.iso_date || '').slice(0, 10);
    }

    function formatDateTime(value) {
        if (!value) return '-';
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return String(value);
        return date.toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' });
    }

    function getOrderFinancials(order = {}) {
        const cancelled = isCancelled(order);
        const paid = isPaid(order);
        const recognized = paid && !cancelled;
        const totalAmountValue = Number(order.total_amount);
        const finalTotalValue = Number(order.final_total);
        const netAmount = amount(
            Number.isFinite(totalAmountValue) && (totalAmountValue > 0 || !Number.isFinite(finalTotalValue))
                ? totalAmountValue
                : (order.final_total !== null && order.final_total !== undefined ? finalTotalValue : totalAmountValue)
        );
        const componentDiscount = amount(order.voucher_discount) + amount(order.points_discount);

        let discount;
        if (Number(order.total_discount) > 0) {
            discount = amount(order.total_discount);
        } else if (amount(order.discount_amount) > 0) {
            discount = amount(order.discount_amount);
        } else if (componentDiscount > 0) {
            discount = componentDiscount;
        } else if (order.total_discount !== null && order.total_discount !== undefined) {
            discount = amount(order.total_discount);
        } else {
            discount = 0;
        }

        const subtotalValue = Number(order.subtotal);
        const subtotal = Number.isFinite(subtotalValue) && (subtotalValue > 0 || netAmount === 0)
            ? amount(subtotalValue)
            : netAmount + discount;

        const hppValue = Number(order.total_hpp);
        const hasTrustedHpp = recognized
            && Number(order.finance_snapshot_version || 0) >= 1
            && order.total_hpp !== null
            && order.total_hpp !== undefined
            && Number.isFinite(hppValue)
            && hppValue >= 0;

        const recognizedRevenue = recognized ? netAmount : 0;
        const recognizedGross = recognized ? subtotal : 0;
        const recognizedDiscount = recognized ? discount : 0;
        const hpp = hasTrustedHpp ? amount(hppValue) : null;
        const profit = hasTrustedHpp ? recognizedRevenue - hpp : null;
        const marginPercent = profit !== null && recognizedRevenue > 0
            ? (profit / recognizedRevenue) * 100
            : null;

        let financeStatus = 'Belum lunas — tidak masuk omzet';
        if (cancelled) financeStatus = 'Dibatalkan — tidak masuk omzet';
        else if (recognized && !hasTrustedHpp) financeStatus = 'HPP belum memiliki snapshot tepercaya';
        else if (recognized) financeStatus = 'Lengkap';

        return {
            cancelled,
            paid,
            recognized,
            subtotal,
            netAmount,
            discount,
            recognizedGross,
            recognizedDiscount,
            recognizedRevenue,
            potentialRevenue: !cancelled && !paid ? netAmount : 0,
            hpp,
            profit,
            marginPercent,
            hasTrustedHpp,
            financeStatus
        };
    }

    function summarizeOrders(orders = []) {
        const rows = Array.isArray(orders) ? orders : [];
        const metrics = rows.map(order => getOrderFinancials(order));
        const paidRows = metrics.filter(row => row.recognized);
        const missingHppOrders = paidRows.filter(row => !row.hasTrustedHpp).length;

        const grossRevenue = paidRows.reduce((sum, row) => sum + row.recognizedGross, 0);
        const discounts = paidRows.reduce((sum, row) => sum + row.recognizedDiscount, 0);
        const netRevenue = paidRows.reduce((sum, row) => sum + row.recognizedRevenue, 0);
        const knownHpp = paidRows
            .filter(row => row.hasTrustedHpp)
            .reduce((sum, row) => sum + (row.hpp || 0), 0);
        const hppComplete = missingHppOrders === 0;
        const hpp = hppComplete ? knownHpp : null;
        const grossProfit = hppComplete ? netRevenue - knownHpp : null;
        const marginPercent = grossProfit !== null && netRevenue > 0
            ? (grossProfit / netRevenue) * 100
            : null;

        return {
            totalOrders: rows.length,
            cancelledOrders: metrics.filter(row => row.cancelled).length,
            activeOrders: metrics.filter(row => !row.cancelled).length,
            paidOrders: paidRows.length,
            unpaidOrders: metrics.filter(row => !row.cancelled && !row.paid).length,
            grossRevenue,
            discounts,
            netRevenue,
            hpp,
            knownHpp,
            grossProfit,
            marginPercent,
            missingHppOrders,
            hppComplete,
            potentialRevenue: metrics.reduce((sum, row) => sum + row.potentialRevenue, 0)
        };
    }

    return Object.freeze({
        amount,
        getOrderDateKey,
        formatDateTime,
        getOrderFinancials,
        summarizeOrders
    });
})();
