/* Admin overview, statistics and order operations.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= OVERVIEW & STATISTIK DASHBOARD =================
        function renderOverviewDashboard() {
            const paidOrders = orders.filter(o => o.payment_status === 'Lunas' && o.status !== 'Dibatalkan');
            const totalOmzet = paidOrders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

            let totalHpp = 0;
            const productSalesMap = {};

            paidOrders.forEach(o => {
                if (Array.isArray(o.items_json) && o.items_json.length > 0) {
                    o.items_json.forEach(it => {
                        const qty = Number(it.qty || 1);
                        const label = it.name || 'Produk';
                        productSalesMap[label] = (productSalesMap[label] || 0) + qty;
                        if (it.type === 'product' || it.type === 'tebus') {
                            const p = products.find(x => String(x.id) === String(it.productId));
                            if (p) totalHpp += Number(p.hpp || 0) * qty;
                        } else if (it.type === 'bundle' && Array.isArray(it.items)) {
                            it.items.forEach(sub => {
                                const p = products.find(x => String(x.id) === String(sub.product_id));
                                if (p) totalHpp += Number(p.hpp || 0) * Number(sub.qty || 1) * qty;
                            });
                        }
                    });
                } else if (o.items_summary) {
                    const matches = [...String(o.items_summary).matchAll(/(.+?)\s*\((\d+)x\)(?:,\s*|$)/g)];
                    matches.forEach(m => {
                        const label = m[1].trim();
                        const qty = Number(m[2] || 1);
                        productSalesMap[label] = (productSalesMap[label] || 0) + qty;
                    });
                }
            });

            const totalProfit = Math.max(0, totalOmzet - totalHpp);
            const lowStockCount = products.filter(p => Number(p.stock || 0) <= 5).length;
            const pendingCount = orders.filter(o => o.status === 'Menunggu Konfirmasi').length;

            document.getElementById('stat-total-omzet').textContent = `Rp ${totalOmzet.toLocaleString('id-ID')}`;
            document.getElementById('stat-total-profit').textContent = `Rp ${totalProfit.toLocaleString('id-ID')}`;
            document.getElementById('stat-total-orders').textContent = orders.length;
            document.getElementById('stat-low-stock').textContent = `${lowStockCount} Produk`;
            const badge = document.getElementById('admin-pending-badge');
            if (badge) badge.textContent = pendingCount;

            const topList = document.getElementById('top-products-list');
            if (topList) {
                const sortedTop = Object.entries(productSalesMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
                topList.innerHTML = sortedTop.length === 0
                    ? `<p class="text-slate-400">Belum ada data penjualan lunas.</p>`
                    : sortedTop.map(([name, qty], i) => `
                        <div class="flex justify-between items-center bg-slate-50 px-3 py-2 rounded-xl">
                            <span class="font-semibold text-slate-700 truncate">${i + 1}. ${escapeHtml(name)}</span>
                            <span class="font-extrabold text-orange-600 shrink-0">${qty} terjual</span>
                        </div>
                    `).join('');
            }

            const canvas = document.getElementById('sales-chart');
            if (canvas && window.Chart) {
                const labels = [];
                const values = [];
                for (let i = 6; i >= 0; i--) {
                    const d = new Date();
                    d.setDate(d.getDate() - i);
                    const isoDay = d.toISOString().slice(0, 10);
                    labels.push(d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short' }));
                    const daySum = paidOrders
                        .filter(o => String(o.created_at || '').startsWith(isoDay))
                        .reduce((s, o) => s + Number(o.total_amount || 0), 0);
                    values.push(daySum);
                }
                if (salesChartInstance) salesChartInstance.destroy();
                salesChartInstance = new Chart(canvas, {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [{
                            label: 'Omzet (Rp)',
                            data: values,
                            backgroundColor: '#f97316',
                            borderRadius: 8
                        }]
                    },
                    options: {
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: { legend: { display: false } }
                    }
                });
            }
        }

        // ================= MANAJEMEN PESANAN & HAPUS OTORISASI =================
        function renderAdminOrders() {
            const container = document.getElementById('admin-orders-list');
            if (!container) return;
            const statusFilter = document.getElementById('admin-order-status-filter')?.value || 'all';
            const searchVal = (document.getElementById('admin-order-search')?.value || '').trim().toLowerCase();

            const filtered = orders.filter(o => {
                if (statusFilter !== 'all' && o.status !== statusFilter) return false;
                if (!searchVal) return true;
                return (o.customer_name || '').toLowerCase().includes(searchVal)
                    || (o.customer_phone || '').toLowerCase().includes(searchVal)
                    || (o.order_code || '').toLowerCase().includes(searchVal);
            });

            if (filtered.length === 0) {
                container.innerHTML = `<div class="bg-white p-6 rounded-2xl text-center text-xs text-slate-400">Tidak ada pesanan yang sesuai filter.</div>`;
                return;
            }

            container.innerHTML = filtered.map(o => `
                <div class="bg-white p-3.5 rounded-2xl border border-slate-100 shadow-2xs space-y-2 text-xs">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div>
                            <span class="font-extrabold text-slate-800">#${escapeHtml(String(o.order_code || o.id))}</span>
                            <span class="text-slate-500 ml-1">• ${escapeHtml(o.customer_name)} (${escapeHtml(o.customer_phone)})</span>
                        </div>
                        <div class="flex flex-wrap items-center gap-1.5">
                            <button type="button" onclick="toggleOrderPaymentStatus('${escapeHtml(String(o.id))}', '${escapeHtml(o.payment_status || 'Belum Lunas')}')" class="px-2.5 py-1 rounded-lg font-bold text-[11px] ${o.payment_status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                                ${escapeHtml(o.payment_status || 'Belum Lunas')}
                            </button>
                            <select onchange="updateAdminOrderStatus('${escapeHtml(String(o.id))}', this.value)" class="border border-slate-200 rounded-lg px-2 py-1 font-bold text-[11px] bg-slate-50">
                                ${['Menunggu Konfirmasi', 'Diproses', 'Dikirim', 'Selesai', 'Dibatalkan'].map(st => `<option value="${st}" ${o.status === st ? 'selected' : ''}>${st}</option>`).join('')}
                            </select>
                            <button type="button" onclick="deleteOrderWithAuth('${escapeHtml(String(o.id))}', '${escapeHtml(String(o.order_code || o.id))}')" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                                🗑️ Hapus
                            </button>
                        </div>
                    </div>
                    <p class="text-slate-600">${escapeHtml(o.items_summary || '-')}</p>
                    <p class="text-[11px] text-slate-500">📍 ${escapeHtml(o.customer_address || '-')} • 💳 ${escapeHtml(o.payment_method || '-')}</p>
                    <div class="flex justify-between items-center pt-1">
                        <span class="text-[10px] text-slate-400">${o.created_at ? new Date(o.created_at).toLocaleString('id-ID') : ''} ${Number(o.points_earned || 0) > 0 ? `• Bonus +${o.points_earned} Poin` : ''}</span>
                        <span class="font-extrabold text-sm text-orange-600">Rp ${Number(o.total_amount || 0).toLocaleString('id-ID')}</span>
                    </div>
                </div>
            `).join('');
        }

        async function toggleOrderPaymentStatus(orderId, currentStatus) {
            if (blockPreviewWrite('Perubahan status pembayaran')) return;
            const { error } = await sbClient.rpc('admin_toggle_order_payment_status', {
                p_order_id: String(orderId)
            });
            if (error) {
                showToast('Gagal mengubah status bayar: ' + error.message, true);
                return;
            }
            showToast('Status pembayaran berhasil diperbarui.');
            await syncAdminPrivateTables();
        }

        async function updateAdminOrderStatus(orderId, newStatus) {
            if (blockPreviewWrite('Perubahan status pesanan')) return;
            const ord = orders.find(o => String(o.id) === String(orderId));
            if (newStatus === 'Dibatalkan' && ord?.status !== 'Dibatalkan') {
                const ok = confirm(`Batalkan pesanan #${ord?.order_code || orderId}? Stok, kuota voucher, dan poin yang dipakai akan dikembalikan.`);
                if (!ok) {
                    renderAdminOrders();
                    return;
                }
            }
            const { error } = await sbClient.rpc('admin_update_order_status', {
                p_order_id: String(orderId),
                p_status: newStatus
            });
            if (error) {
                showToast('Gagal memperbarui status pesanan: ' + error.message, true);
                await syncAdminPrivateTables();
                return;
            }
            showToast(`Status pesanan #${ord?.order_code || orderId} diperbarui: ${newStatus}`);
            await syncFromCloud(false);
        }

        async function deleteOrderWithAuth(orderId, orderCode) {
            if (blockPreviewWrite('Penghapusan transaksi')) return;
            const inputCode = prompt(`⚠️ HAPUS TRANSAKSI #${orderCode}\nStok dan kuota voucher transaksi akan dipulihkan bila belum pernah dibatalkan.\n\nMasukkan Kode Otorisasi Penghapusan:`);
            if (inputCode === null) return;
            if (!inputCode.trim()) {
                showToast('Kode otorisasi wajib diisi.', true);
                return;
            }
            try {
                const { error } = await sbClient.rpc('delete_order_with_restore', {
                    p_order_id: String(orderId),
                    p_auth_code: inputCode.trim()
                });
                if (error) throw error;
                showToast(`Transaksi #${orderCode} dihapus.`);
                await syncFromCloud(false);
            } catch (err) {
                showToast(err.message || 'Kode otorisasi salah atau gagal menghapus transaksi.', true);
            }
        }
