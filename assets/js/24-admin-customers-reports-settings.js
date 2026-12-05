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
                            <button type="button" onclick="editCustomerPointsManual('${escapeHtml(String(c.phone))}', ${pts})" class="bg-amber-100 hover:bg-amber-200 text-amber-900 font-bold px-2.5 py-1.5 rounded-xl">
                                Ubah Poin
                            </button>
                        </div>
                    </div>
                `;
            }).join('');
        }

        async function editCustomerPointsManual(custId, currentPts) {
            if (blockPreviewWrite('Perubahan poin pelanggan')) return;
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

            return orders.filter(o => {
                const day = String(o.created_at || '').slice(0, 10);
                if (start && day < start) return false;
                if (end && day > end) return false;
                if (payFilter !== 'all' && (o.payment_status || 'Belum Lunas') !== payFilter) return false;
                if (statusFilter !== 'all' && o.status !== statusFilter) return false;
                return true;
            });
        }

        function renderAdminReports() {
            const filtered = getFilteredReportOrders();
            const sumEl = document.getElementById('admin-reports-summary');
            const listEl = document.getElementById('admin-reports-list');
            if (!sumEl || !listEl) return;

            const totalAll = filtered.reduce((s, o) => s + Number(o.total_amount || 0), 0);
            const totalLunas = filtered.filter(o => o.payment_status === 'Lunas').reduce((s, o) => s + Number(o.total_amount || 0), 0);
            const totalBelum = filtered.filter(o => o.payment_status !== 'Lunas').reduce((s, o) => s + Number(o.total_amount || 0), 0);

            sumEl.innerHTML = `
                <div class="bg-white p-3.5 rounded-2xl border border-slate-100"><p class="text-slate-500">Total Transaksi Filter</p><p class="font-extrabold text-sm text-slate-800 mt-1">Rp ${totalAll.toLocaleString('id-ID')}</p></div>
                <div class="bg-white p-3.5 rounded-2xl border border-emerald-100"><p class="text-emerald-700">Sudah Lunas</p><p class="font-extrabold text-sm text-emerald-700 mt-1">Rp ${totalLunas.toLocaleString('id-ID')}</p></div>
                <div class="bg-white p-3.5 rounded-2xl border border-amber-100"><p class="text-amber-700">Belum Lunas</p><p class="font-extrabold text-sm text-amber-700 mt-1">Rp ${totalBelum.toLocaleString('id-ID')}</p></div>
            `;

            listEl.innerHTML = filtered.map(o => `
                <div class="bg-white border border-slate-200 rounded-2xl p-3 flex flex-wrap justify-between items-center gap-2">
                    <div>
                        <p class="font-extrabold text-slate-800">#${escapeHtml(String(o.order_code || o.id))} — ${escapeHtml(o.customer_name)}</p>
                        <p class="text-[10px] text-slate-500">${o.created_at ? new Date(o.created_at).toLocaleDateString('id-ID') : ''} • ${escapeHtml(o.status)}</p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <span class="font-extrabold text-orange-600">Rp ${Number(o.total_amount || 0).toLocaleString('id-ID')}</span>
                        <button type="button" onclick="toggleOrderPaymentStatus('${escapeHtml(String(o.id))}', '${escapeHtml(o.payment_status || 'Belum Lunas')}')" class="px-2.5 py-1 rounded-lg font-bold text-[11px] ${o.payment_status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">
                            ${escapeHtml(o.payment_status || 'Belum Lunas')}
                        </button>
                        <button type="button" onclick="deleteOrderWithAuth('${escapeHtml(String(o.id))}', '${escapeHtml(String(o.order_code || o.id))}')" class="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 px-2.5 py-1 rounded-lg font-bold text-[11px]">
                            🗑️ Hapus
                        </button>
                    </div>
                </div>
            `).join('');
        }

        async function exportReportsExcel() {
            try {
                await ensureXlsxLibrary();
                const XLSX = window.XLSX;
                const rows = getFilteredReportOrders().map(o => ({
                    Kode_Order: o.order_code || o.id,
                    Tanggal: o.created_at ? new Date(o.created_at).toLocaleString('id-ID') : '',
                    Pelanggan: o.customer_name,
                    No_WA: o.customer_phone,
                    Pesanan: o.items_summary,
                    Total_Bayar: Number(o.total_amount || 0),
                    Metode_Bayar: o.payment_method,
                    Status_Bayar: o.payment_status || 'Belum Lunas',
                    Status_Order: o.status
                }));
                const ws = XLSX.utils.json_to_sheet(rows);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Laporan');
                XLSX.writeFile(wb, 'Laporan_ArrahmahMart.xlsx');
            } catch (error) {
                showToast('Fitur Excel belum dapat dimuat. Periksa koneksi internet.', true);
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

            const deleteCodeInput = document.getElementById('set-delete-auth-code').value.trim();
            if (!deleteCodeInput) {
                showToast('Kode otorisasi hapus transaksi tidak boleh kosong.', true);
                return;
            }

            const payload = {
                store_name: document.getElementById('set-store-name').value.trim() || 'ArrahmahMart',
                tagline: document.getElementById('set-store-tagline').value.trim(),
                wa_admin: normalizeIdPhone(document.getElementById('set-admin-wa').value),
                store_address: document.getElementById('set-store-address').value.trim(),
                logo_url,
                delete_auth_code: deleteCodeInput,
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
