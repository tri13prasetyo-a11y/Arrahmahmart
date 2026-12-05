/* Customer management, reports and store settings.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= PELANGGAN (DENGAN TOMBOL WA & UBAH POIN), REQUEST, LAPORAN & TOKO =================
        function renderAdminCustomers() {
            const list = document.getElementById('admin-customers-list');
            if (!list) return;
            if (customersList.length === 0) {
                list.innerHTML = `<div class="col-span-full bg-white p-5 rounded-2xl text-center text-slate-400">Belum ada data pelanggan terdaftar.</div>`;
                return;
            }
            const unitRp = Number(storeSettings.point_value_rupiah ?? 10);
            list.innerHTML = customersList.map(c => {
                const pts = Number(c.points || 0);
                return `
                    <div class="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap justify-between items-center gap-2">
                        <div class="min-w-0">
                            <p class="font-bold text-slate-800 truncate">${escapeHtml(c.name || 'Pelanggan')}</p>
                            <p class="text-[11px] text-slate-500">${escapeHtml(c.phone || '-')}</p>
                            <p class="text-[10px] text-emerald-700 font-semibold mt-0.5">${pts} Poin (= Rp ${(pts * unitRp).toLocaleString('id-ID')})</p>
                        </div>
                        <div class="flex items-center gap-1.5 shrink-0">
                            <button type="button" onclick="openCustomerWaChat('${escapeHtml(String(c.phone || ''))}', '${escapeHtml(String(c.name || ''))}')" class="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-2.5 py-1.5 rounded-xl flex items-center gap-1">
                                <span>💬</span><span>WA</span>
                            </button>
${hasStaffPermission('points.adjust') ? `<button type="button" onclick="editCustomerPointsManual('${escapeHtml(String(c.phone))}', ${pts})" class="bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold px-2.5 py-1.5 rounded-xl">Ubah Poin</button>` : ''}
                        </div>
                    </div>
                `;
            }).join('');
        }

        async function editCustomerPointsManual(custId, currentPts) {
            if (blockPreviewWrite('Perubahan poin pelanggan')) return;
            if (!hasStaffPermission('points.adjust')) {
                showToast('Hanya owner dengan MFA aktif yang dapat mengubah saldo poin.', true);
                return;
            }
            const val = prompt('Masukkan jumlah poin baru untuk pelanggan ini:', String(currentPts));
            if (val === null) return;
            const newPts = Math.max(0, Math.floor(Number(val)));
            if (Number.isNaN(newPts)) {
                showToast('Masukkan angka poin yang valid.', true);
                return;
            }
            const { error } = await sbClient.from('customers').update({ points: newPts }).eq('phone', custId);
            if (error) {
                showToast('Gagal mengubah poin: ' + error.message, true);
                return;
            }
            showToast('Saldo poin pelanggan diperbarui!');
            await syncAdminPrivateTables();
        }

        async function resetAllCustomerPoints() {
            if (blockPreviewWrite('Reset poin pelanggan')) return;
            if (!hasStaffPermission('points.adjust')) {
                showToast('Hanya owner dengan MFA aktif yang dapat mereset poin pelanggan.', true);
                return;
            }
            if (!confirm('Yakin ingin mereset seluruh poin semua pelanggan menjadi 0?')) return;
            const { error } = await sbClient.from('customers').update({ points: 0 }).not('phone', 'is', null);
            if (error) {
                showToast('Gagal reset poin: ' + error.message, true);
                return;
            }
            showToast('Seluruh poin pelanggan berhasil direset ke 0.');
            await syncAdminPrivateTables();
        }

        function renderAdminRequests() {
            const list = document.getElementById('admin-requests-list');
            if (!list) return;
            if (productRequests.length === 0) {
                list.innerHTML = `<div class="bg-white p-5 rounded-2xl text-center text-slate-400">Belum ada request produk.</div>`;
                return;
            }
            list.innerHTML = productRequests.map(r => {
                const isDone = r.status === 'Tersedia';
                return `
                    <div class="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap justify-between items-center gap-2">
                        <div>
                            <div class="flex items-center gap-2">
                                <p class="font-extrabold text-slate-800">${escapeHtml(r.product_name)}</p>
                                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isDone ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${escapeHtml(r.status || 'Menunggu')}</span>
                            </div>
                            <p class="text-[11px] text-slate-500 mt-0.5">Peminta: ${escapeHtml(r.customer_name)} (${escapeHtml(r.customer_phone)}) • ${escapeHtml(r.note || '-')}</p>
                        </div>
                        <div class="flex items-center gap-1.5">
                            <button type="button" onclick="openCustomerWaChat('${escapeHtml(String(r.customer_phone || ''))}', '${escapeHtml(String(r.customer_name || ''))}')" class="bg-emerald-600 text-white font-bold px-2.5 py-1 rounded-lg">💬 WA</button>
                            <button type="button" onclick="toggleProductRequestStatus('${escapeHtml(String(r.id))}', '${escapeHtml(r.status || 'Menunggu')}')" class="bg-sky-50 text-sky-700 font-bold px-2.5 py-1 rounded-lg">
                                ${isDone ? 'Tandai Menunggu' : 'Tandai Tersedia'}
                            </button>
                            <button type="button" onclick="deleteProductRequest('${escapeHtml(String(r.id))}')" class="bg-rose-50 text-rose-700 font-bold px-2.5 py-1 rounded-lg">Hapus</button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        async function toggleProductRequestStatus(id, currentStatus) {
            if (blockPreviewWrite('Perubahan status request produk')) return;
            const nextStatus = currentStatus === 'Tersedia' ? 'Menunggu' : 'Tersedia';
            const { error } = await sbClient.from('product_requests').update({ status: nextStatus }).eq('id', id);
            if (error) {
                showToast('Gagal mengubah status request.', true);
                return;
            }
            showToast(`Status request diubah menjadi ${nextStatus}.`);
            await syncAdminPrivateTables();
        }

        async function deleteProductRequest(id) {
            if (blockPreviewWrite('Penghapusan request produk')) return;
            if (!confirm('Hapus request produk ini?')) return;
            const { error } = await sbClient.from('product_requests').delete().eq('id', id);
            if (error) {
                showToast('Gagal menghapus request produk: ' + error.message, true);
                return;
            }
            showToast('Request produk dihapus.');
            await syncAdminPrivateTables();
        }

        function resetReportFilters() {
            document.getElementById('report-date-start').value = '';
            document.getElementById('report-date-end').value = '';
            document.getElementById('report-payment-filter').value = 'all';
            document.getElementById('report-status-filter').value = 'all';
            renderAdminReports();
        }

        function getFilteredReportOrders() {
            const start = document.getElementById('report-date-start')?.value || '';
            const end = document.getElementById('report-date-end')?.value || '';
            const payFilter = document.getElementById('report-payment-filter')?.value || 'all';
            const statusFilter = document.getElementById('report-status-filter')?.value || 'all';
            const finance = window.ArrahmahFinance;

            return orders.filter(order => {
                const day = finance ? finance.getOrderDateKey(order) : String(order.created_at || order.iso_date || '').slice(0, 10);
                if (start && (!day || day < start)) return false;
                if (end && (!day || day > end)) return false;
                if (payFilter !== 'all' && (order.payment_status || 'Belum Lunas') !== payFilter) return false;
                if (statusFilter !== 'all' && order.status !== statusFilter) return false;
                return true;
            });
        }

        function renderAdminReports() {
            const filtered = getFilteredReportOrders();
            const sumEl = document.getElementById('admin-reports-summary');
            const listEl = document.getElementById('admin-reports-list');
            if (!sumEl || !listEl) return;

            const finance = window.ArrahmahFinance;
            if (!finance) {
                sumEl.innerHTML = '<p class="col-span-full text-rose-600">Modul perhitungan keuangan belum dimuat. Muat ulang panel admin.</p>';
                return;
            }

            const summary = finance.summarizeOrders(filtered);
            const rupiah = value => `Rp ${Number(value || 0).toLocaleString('id-ID')}`;
            const hppText = summary.hpp === null
                ? 'Belum lengkap'
                : rupiah(summary.hpp);
            const profitText = summary.grossProfit === null
                ? 'Belum dapat dihitung'
                : rupiah(summary.grossProfit);
            const marginText = summary.marginPercent === null
                ? (summary.paidOrders > 0 ? 'Belum dapat dihitung' : '—')
                : `${summary.marginPercent.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;

            const cards = [
                { title: 'Omzet kotor (lunas)', value: rupiah(summary.grossRevenue), tone: 'slate' },
                { title: 'Diskon & poin (lunas)', value: rupiah(summary.discounts), tone: 'amber' },
                { title: 'Omzet bersih (lunas)', value: rupiah(summary.netRevenue), tone: 'emerald' },
                { title: 'HPP terverifikasi', value: hppText, tone: 'amber' },
                { title: 'Laba kotor', value: profitText, tone: 'sky' },
                { title: 'Margin laba', value: marginText, tone: 'indigo' },
                { title: 'Belum lunas (potensi)', value: rupiah(summary.potentialRevenue), tone: 'slate' },
                { title: 'Lunas / aktif / batal', value: `${summary.paidOrders} / ${summary.activeOrders} / ${summary.cancelledOrders}`, tone: 'slate' }
            ];
            const tones = {
                slate: 'border-slate-100 text-slate-800',
                amber: 'border-amber-100 text-amber-800',
                emerald: 'border-emerald-100 text-emerald-800',
                sky: 'border-sky-100 text-sky-800',
                indigo: 'border-indigo-100 text-indigo-800'
            };

            sumEl.className = 'grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5';
            sumEl.innerHTML = cards.map(card => `
                <div class="bg-white p-3.5 rounded-2xl border ${tones[card.tone]} shadow-2xs min-w-0">
                    <p class="text-[10px] text-slate-500 font-semibold">${card.title}</p>
                    <p class="font-extrabold text-sm mt-1 break-words">${card.value}</p>
                </div>
            `).join('');

            const warning = summary.missingHppOrders > 0
                ? `<div class="col-span-full bg-amber-50 border border-amber-200 rounded-xl p-3 text-[11px] text-amber-900">Laba dan margin belum ditampilkan karena ${summary.missingHppOrders} transaksi lunas belum memiliki snapshot HPP tepercaya. Jangan memakai HPP produk saat ini untuk menebak biaya transaksi lama.</div>`
                : '';
            const noPaid = summary.paidOrders === 0
                ? '<div class="col-span-full bg-sky-50 border border-sky-200 rounded-xl p-3 text-[11px] text-sky-900">Belum ada pesanan lunas pada filter ini. Pesanan belum lunas dan dibatalkan tidak dihitung sebagai omzet atau laba.</div>'
                : '';

            const rows = filtered.map(order => {
                const metrics = finance.getOrderFinancials(order);
                const orderAmount = rupiah(order.total_amount ?? order.final_total ?? 0);
                const profit = metrics.profit === null ? '—' : rupiah(metrics.profit);
                const margin = metrics.marginPercent === null
                    ? '—'
                    : `${metrics.marginPercent.toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
                const paymentDisabled = metrics.cancelled ? 'disabled' : '';
                const paymentClass = metrics.cancelled
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                    : (order.payment_status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800');

                return `
                    <div class="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col gap-2">
                        <div class="flex flex-wrap justify-between items-start gap-2">
                            <div class="min-w-0">
                                <p class="font-extrabold text-slate-800 break-words">#${escapeHtml(String(order.order_code || order.id))} — ${escapeHtml(order.customer_name || 'Pelanggan')}</p>
                                <p class="text-[10px] text-slate-500">${escapeHtml(finance.formatDateTime(order.created_at || order.iso_date))} • ${escapeHtml(order.status || '-')}</p>
                            </div>
                            <span class="font-extrabold text-orange-600">${orderAmount}</span>
                        </div>
                        <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[10px]">
                            <div class="bg-slate-50 rounded-lg p-2"><p class="text-slate-500">Omzet diakui</p><p class="font-bold text-slate-800">${rupiah(metrics.recognizedRevenue)}</p></div>
                            <div class="bg-slate-50 rounded-lg p-2"><p class="text-slate-500">HPP snapshot</p><p class="font-bold text-slate-800">${metrics.hpp === null ? '—' : rupiah(metrics.hpp)}</p></div>
                            <div class="bg-slate-50 rounded-lg p-2"><p class="text-slate-500">Laba kotor</p><p class="font-bold text-slate-800">${profit}</p></div>
                            <div class="bg-slate-50 rounded-lg p-2"><p class="text-slate-500">Margin</p><p class="font-bold text-slate-800">${margin}</p></div>
                        </div>
                        <div class="flex flex-wrap justify-between items-center gap-2">
                            <p class="text-[10px] ${metrics.hasTrustedHpp ? 'text-emerald-700' : 'text-amber-700'}">${escapeHtml(metrics.financeStatus)}</p>
                            <div class="flex flex-wrap items-center gap-2">
                                <button type="button" ${paymentDisabled} onclick="toggleOrderPaymentStatus('${escapeHtml(String(order.id))}', '${escapeHtml(order.payment_status || 'Belum Lunas')}')" class="px-2.5 py-1 rounded-lg font-bold text-[11px] ${paymentClass}">
                                    ${escapeHtml(order.payment_status || 'Belum Lunas')}
                                </button>
                                <button type="button" onclick="deleteOrderWithAuth('${escapeHtml(String(order.id))}', '${escapeHtml(String(order.order_code || order.id))}')" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                                    🗑️ Hapus
                                </button>
                            </div>
                        </div>
                    </div>
                `;
            }).join('');

            listEl.innerHTML = warning + noPaid + (rows || '<div class="bg-white border border-slate-200 rounded-2xl p-5 text-center text-xs text-slate-400">Tidak ada transaksi pada filter ini.</div>');
        }

        async function exportReportsExcel() {
            try {
                await ensureXlsxLibrary();
                const XLSX = window.XLSX;
                const finance = window.ArrahmahFinance;
                if (!finance) throw new Error('Modul keuangan belum dimuat.');

                const filtered = getFilteredReportOrders();
                const summary = finance.summarizeOrders(filtered);
                const rupiah = value => Number(value || 0);
                const summaryRows = [
                    ['LAPORAN KEUANGAN ARRAHMAHMART'],
                    ['Basis pengakuan', 'Cash basis: lunas dan tidak dibatalkan'],
                    ['Jumlah transaksi pada filter', summary.totalOrders],
                    ['Pesanan lunas', summary.paidOrders],
                    ['Pesanan belum lunas', summary.unpaidOrders],
                    ['Pesanan dibatalkan', summary.cancelledOrders],
                    ['Omzet kotor (subtotal lunas)', summary.grossRevenue],
                    ['Diskon dan penukaran poin', summary.discounts],
                    ['Omzet bersih (total pembayaran lunas)', summary.netRevenue],
                    ['HPP terverifikasi', summary.hpp === null ? 'BELUM LENGKAP' : summary.hpp],
                    ['Laba kotor', summary.grossProfit === null ? 'BELUM DAPAT DIHITUNG' : summary.grossProfit],
                    ['Margin laba (%)', summary.marginPercent === null ? 'BELUM DAPAT DIHITUNG' : Number(summary.marginPercent.toFixed(2))],
                    ['Potensi pesanan belum lunas (bukan omzet)', summary.potentialRevenue],
                    ['Transaksi lunas tanpa snapshot HPP', summary.missingHppOrders],
                    ['Tanggal ekspor', new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })]
                ];

                const detailRows = filtered.map(order => {
                    const metrics = finance.getOrderFinancials(order);
                    return {
                        Kode_Order: order.order_code || order.id,
                        Tanggal_WIB: finance.formatDateTime(order.created_at || order.iso_date),
                        Pelanggan: order.customer_name || '',
                        No_WA: order.customer_phone || '',
                        Pesanan: order.items_summary || '',
                        Status_Order: order.status || '',
                        Status_Bayar: order.payment_status || 'Belum Lunas',
                        Nilai_Pesanan: rupiah(order.total_amount ?? order.final_total ?? 0),
                        Omzet_Kotor_Diakui: metrics.recognizedGross,
                        Diskon_Diakui: metrics.recognizedDiscount,
                        Omzet_Bersih_Diakui: metrics.recognizedRevenue,
                        HPP_Terverifikasi: metrics.hpp === null ? '' : metrics.hpp,
                        Laba_Kotor: metrics.profit === null ? '' : metrics.profit,
                        Margin_Laba_Persen: metrics.marginPercent === null ? '' : Number(metrics.marginPercent.toFixed(2)),
                        Potensi_Belum_Lunas: metrics.potentialRevenue,
                        Status_Data_Keuangan: metrics.financeStatus
                    };
                });

                const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
                const detailSheet = XLSX.utils.json_to_sheet(detailRows);
                const workbook = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(workbook, summarySheet, 'Ringkasan Keuangan');
                XLSX.utils.book_append_sheet(workbook, detailSheet, 'Rincian Transaksi');
                XLSX.writeFile(workbook, 'Laporan_Keuangan_ArrahmahMart.xlsx');
            } catch (error) {
                showToast('Gagal mengekspor laporan keuangan: ' + (error.message || 'Periksa koneksi internet.'), true);
                console.error('XLSX report export error:', error);
            }
        }

        async function saveStoreSettings() {
            if (blockPreviewWrite('Penyimpanan pengaturan toko')) return;
            const logoUrlInput = document.getElementById('set-store-logo-url').value.trim();
            const logoFileInput = document.getElementById('set-store-logo-file').files[0];
            let logo_url = storeSettings.logo_url || '';
            if (logoFileInput) {
                logo_url = await compressImageFile(logoFileInput, 220, 0.78);
            } else if (logoUrlInput) {
                logo_url = logoUrlInput;
            }

            const payload = {
                store_name: document.getElementById('set-store-name').value.trim() || 'ArrahmahMart',
                tagline: document.getElementById('set-store-tagline').value.trim(),
                wa_admin: normalizeIdPhone(document.getElementById('set-admin-wa').value),
                store_address: document.getElementById('set-store-address').value.trim(),
                logo_url,
                bank_accounts: document.getElementById('set-bank-accounts').value.trim(),
                points_enabled: Boolean(document.getElementById('set-points-enabled')?.checked),
                point_value_rupiah: Math.max(1, Number(document.getElementById('set-point-value')?.value || storeSettings.point_value_rupiah || 100))
            };

            const { error } = storeSettings.id
                ? await sbClient.from('store_settings').update(payload).eq('id', storeSettings.id)
                : await sbClient.from('store_settings').insert([payload]);
            if (error) {
                showToast('Gagal menyimpan pengaturan toko: ' + error.message, true);
                return;
            }
            document.getElementById('set-store-logo-file').value = '';
            showToast('Pengaturan toko berhasil diperbarui!');
            await syncFromCloud(false);
        }
