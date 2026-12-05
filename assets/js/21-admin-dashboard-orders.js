/* Admin overview, statistics and order operations.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= OVERVIEW & STATISTIK DASHBOARD =================
        function renderOverviewDashboard() {
            const finance = window.ArrahmahFinance;
            if (!finance) {
                console.error('Finance rules module belum dimuat.');
                return;
            }

            const summary = finance.summarizeOrders(orders);
            const paidOrders = orders.filter(o => finance.getOrderFinancials(o).recognized);
            const totalOmzet = summary.netRevenue;
            const totalProfitText = summary.grossProfit === null
                ? 'Belum lengkap'
                : `Rp ${summary.grossProfit.toLocaleString('id-ID')}`;
            const totalHppText = summary.hpp === null
                ? `Belum lengkap (${summary.missingHppOrders} transaksi)`
                : `Rp ${summary.hpp.toLocaleString('id-ID')}`;
            const marginText = summary.marginPercent === null
                ? (summary.paidOrders > 0 ? 'Belum lengkap' : '—')
                : `${summary.marginPercent.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;

            const lowStockCount = products.filter(p => Number(p.stock || 0) <= 5).length;
            const pendingCount = orders.filter(o => o.status === 'Menunggu Konfirmasi' && o.status !== 'Dibatalkan').length;

            const setText = (id, value) => {
                const element = document.getElementById(id);
                if (element) element.textContent = value;
            };
            setText('stat-total-omzet', `Rp ${totalOmzet.toLocaleString('id-ID')}`);
            setText('stat-total-profit', totalProfitText);
            setText('stat-total-margin', marginText);
            setText('stat-total-hpp', totalHppText);
            setText('stat-total-orders', summary.activeOrders.toLocaleString('id-ID'));
            setText('stat-low-stock', `${lowStockCount} Produk`);

            const badge = document.getElementById('admin-pending-badge');
            if (badge) badge.textContent = pendingCount;

            const productSalesMap = {};
            paidOrders.forEach(order => {
                if (Array.isArray(order.items_json) && order.items_json.length > 0) {
                    order.items_json.forEach(item => {
                        const qty = Number(item.qty || 1);
                        const label = item.name || 'Produk';
                        productSalesMap[label] = (productSalesMap[label] || 0) + qty;
                    });
                } else if (order.items_summary) {
                    const matches = [...String(order.items_summary).matchAll(/(.+?)\\s*\\((\\d+)x\\)(?:,\\s*|$)/g)];
                    matches.forEach(match => {
                        const label = match[1].trim();
                        const qty = Number(match[2] || 1);
                        productSalesMap[label] = (productSalesMap[label] || 0) + qty;
                    });
                }
            });

            const topList = document.getElementById('top-products-list');
            if (topList) {
                const sortedTop = Object.entries(productSalesMap).sort((a, b) => b[1] - a[1]).slice(0, 5);
                topList.innerHTML = sortedTop.length === 0
                    ? `<p class="text-slate-400">Belum ada data penjualan lunas.</p>`
                    : sortedTop.map(([name, qty], index) => `
                        <div class="flex justify-between items-center bg-slate-50 px-3 py-2 rounded-xl">
                            <span class="font-semibold text-slate-700 truncate">${index + 1}. ${escapeHtml(name)}</span>
                            <span class="font-extrabold text-orange-600 shrink-0">${qty} terjual</span>
                        </div>
                    `).join('');
            }

            const canvas = document.getElementById('sales-chart');
            if (canvas && window.Chart) {
                const labels = [];
                const values = [];
                const todayKey = finance.getOrderDateKey({ created_at: new Date().toISOString() });
                const [year, month, day] = todayKey.split('-').map(Number);

                for (let offset = 6; offset >= 0; offset--) {
                    const date = new Date(Date.UTC(year, month - 1, day - offset, 12));
                    const dayKey = finance.getOrderDateKey({ created_at: date.toISOString() });
                    labels.push(new Intl.DateTimeFormat('id-ID', {
                        timeZone: 'Asia/Jakarta',
                        day: '2-digit',
                        month: 'short'
                    }).format(date));
                    const daySum = paidOrders
                        .filter(order => finance.getOrderDateKey(order) === dayKey)
                        .reduce((sum, order) => sum + finance.getOrderFinancials(order).recognizedRevenue, 0);
                    values.push(daySum);
                }

                if (salesChartInstance) salesChartInstance.destroy();
                salesChartInstance = new Chart(canvas, {
                    type: 'bar',
                    data: {
                        labels,
                        datasets: [{
                            label: 'Omzet bersih (Rp)',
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
            const order = orders.find(item => String(item.id) === String(orderId));
            if (order?.status === 'Dibatalkan') {
                showToast('Pesanan yang dibatalkan tidak dapat diubah status pembayarannya.', true);
                return;
            }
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
