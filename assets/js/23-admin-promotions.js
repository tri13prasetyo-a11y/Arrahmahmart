/* Voucher, bundle and tebus murah management.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= KELOLA PROMO ADMIN (VOUCHER, BUNDLING, TEBUS MURAH) =================
        function renderAdminPromos() {
            const prodOpts = products.map(p => {
                const costLabel = hasStaffPermission('finance.read')
                    ? `Modal: Rp ${Number(p.hpp || 0).toLocaleString('id-ID')} | `
                    : '';
                return `<option value="${escapeHtml(String(p.id))}">${escapeHtml(p.name)} (${costLabel}Jual: Rp ${Number(p.price).toLocaleString('id-ID')})</option>`;
            }).join('');
            const bSelect = document.getElementById('b-item-prod-select');
            const tmSelect = document.getElementById('tm-prod-select');
            if (bSelect) bSelect.innerHTML = prodOpts;
            if (tmSelect) tmSelect.innerHTML = prodOpts;

            const vList = document.getElementById('admin-vouchers-list');
            if (vList) {
                vList.innerHTML = vouchers.map(v => `
                    <div class="border border-sky-200 rounded-xl p-2.5 flex justify-between items-center bg-sky-50/40">
                        <div class="min-w-0 pr-2">
                            <p class="font-extrabold text-sky-900 truncate">${escapeHtml(v.code)} • ${v.discount_type === 'percent' ? Number(v.discount_value || 0) + '%' : 'Rp ' + Number(v.discount_value || 0).toLocaleString('id-ID')}</p>
                            <p class="text-[10px] text-slate-500">Min: Rp ${Number(v.min_spend || 0).toLocaleString('id-ID')} • Terpakai: ${v.used_count || 0}/${v.quota || '∞'}</p>
                        </div>
                        <div class="flex gap-1.5 shrink-0">
                            <button type="button" onclick="startEditVoucher('${escapeHtml(String(v.id))}')" class="text-sky-700 font-bold">Edit</button>
                            ${hasStaffPermission('promotions.delete') ? `<button type="button" onclick="deleteVoucherSupabase('${escapeHtml(String(v.id))}')" class="text-rose-600 font-bold">Hapus</button>` : ''}
                        </div>
                    </div>
                `).join('');
            }

            const bList = document.getElementById('admin-bundles-list');
            if (bList) {
                bList.innerHTML = bundles.map(b => {
                    const normTot = getBundleNormalTotal(b);
                    const ptsTot = getBundlePoints(b);
                    return `
                        <div class="border border-indigo-200 rounded-xl p-2.5 flex justify-between items-center bg-indigo-50/40">
                            <div class="min-w-0 pr-2">
                                <p class="font-extrabold text-indigo-950 truncate">${escapeHtml(b.name || 'Paket Bundling')}</p>
                                <p class="text-[10px] text-slate-600">Paket Rp ${Number(b.bundle_price || 0).toLocaleString('id-ID')} <span class="line-through text-slate-400">Rp ${normTot.toLocaleString('id-ID')}</span> • +${ptsTot} Poin</p>
                            </div>
                            <div class="flex gap-1.5 shrink-0">
                                <button type="button" onclick="startEditBundle('${escapeHtml(String(b.id))}')" class="text-sky-700 font-bold">Edit</button>
                                ${hasStaffPermission('promotions.delete') ? `<button type="button" onclick="deleteBundleSupabase('${escapeHtml(String(b.id))}')" class="text-rose-600 font-bold">Hapus</button>` : ''}
                            </div>
                        </div>
                    `;
                }).join('');
            }

            const tmList = document.getElementById('admin-tebus-list');
            if (tmList) {
                tmList.innerHTML = tebusMurahList.map(tm => `
                    <div class="border border-teal-200 rounded-xl p-2.5 flex justify-between items-center bg-teal-50/40">
                        <div class="min-w-0 pr-2">
                            <p class="font-extrabold text-teal-950 truncate">${escapeHtml(tm.product_name)}</p>
                            <p class="text-[10px] text-slate-600">Tebus Rp ${Number(tm.tebus_price || 0).toLocaleString('id-ID')} (Min. Rp ${Number(tm.min_spend || 0).toLocaleString('id-ID')}) • +${getTebusPoints(tm)} Poin</p>
                        </div>
                        <div class="flex gap-1.5 shrink-0">
                            <button type="button" onclick="startEditTebus('${escapeHtml(String(tm.id))}')" class="text-sky-700 font-bold">Edit</button>
                            ${hasStaffPermission('promotions.delete') ? `<button type="button" onclick="deleteTebusSupabase('${escapeHtml(String(tm.id))}')" class="text-rose-600 font-bold">Hapus</button>` : ''}
                        </div>
                    </div>
                `).join('');
            }
            updateBundleDraftSummary();
        }

        async function savePointSettings() {
            if (blockPreviewWrite('Penyimpanan pengaturan poin')) return;
            const points_enabled = Boolean(document.getElementById('set-points-enabled')?.checked);
            const point_value_rupiah = Math.max(1, Number(document.getElementById('set-point-value')?.value || storeSettings.point_value_rupiah || 100));
            const payload = { points_enabled, point_value_rupiah };
            const { error } = storeSettings.id
                ? await sbClient.from('store_settings').update(payload).eq('id', storeSettings.id)
                : await sbClient.from('store_settings').insert([payload]);
            if (error) {
                showToast('Gagal menyimpan pengaturan poin: ' + error.message, true);
                return;
            }
            showToast(`Pengaturan poin disimpan (${points_enabled ? 'Aktif' : 'Nonaktif'} • 1 Poin = Rp ${point_value_rupiah})!`);
            await syncFromCloud(false);
        }

        function startEditVoucher(id) {
            const v = vouchers.find(x => String(x.id) === String(id));
            if (!v) return;
            document.getElementById('edit-voucher-id').value = v.id;
            document.getElementById('voucher-form-title').textContent = `✏️ Edit Voucher: ${v.code}`;
            document.getElementById('cancel-edit-voucher-btn').classList.remove('hidden');
            document.getElementById('save-voucher-btn').textContent = '💾 Simpan Perubahan Voucher';
            document.getElementById('v-code').value = v.code || '';
            document.getElementById('v-type').value = v.discount_type || 'nominal';
            document.getElementById('v-value').value = Number(v.discount_value || 0);
            document.getElementById('v-min-spend').value = Number(v.min_spend || 0);
            document.getElementById('v-quota').value = v.quota ?? '';
        }

        function resetVoucherForm() {
            document.getElementById('edit-voucher-id').value = '';
            document.getElementById('voucher-form-title').textContent = '🎟️ Buat Voucher Diskon';
            document.getElementById('cancel-edit-voucher-btn').classList.add('hidden');
            document.getElementById('save-voucher-btn').textContent = '+ Tambah Voucher';
            ['v-code', 'v-value', 'v-min-spend', 'v-quota'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            document.getElementById('v-type').value = 'nominal';
        }

        async function saveVoucherSupabase() {
            if (blockPreviewWrite('Penyimpanan voucher')) return;
            const editId = document.getElementById('edit-voucher-id').value;
            const code = document.getElementById('v-code').value.trim().toUpperCase();
            const discount_type = document.getElementById('v-type').value;
            const discount_value = Math.max(0, Number(document.getElementById('v-value').value || 0));
            const min_spend = Math.max(0, Number(document.getElementById('v-min-spend').value || 0));
            const quotaVal = document.getElementById('v-quota').value;
            const quota = quotaVal ? Math.max(1, Number(quotaVal)) : null;
            if (!code || discount_value <= 0) {
                showToast('Kode voucher dan nilai potongan wajib diisi.', true);
                return;
            }
            const payload = { code, discount_type, discount_value, min_spend, quota, is_active: true };
            const { error } = editId
                ? await sbClient.from('vouchers').update(payload).eq('id', editId)
                : await sbClient.from('vouchers').insert([{ ...payload, used_count: 0 }]);
            if (error) {
                showToast('Gagal menyimpan voucher: ' + error.message, true);
                return;
            }
            resetVoucherForm();
            showToast(editId ? 'Voucher berhasil diperbarui!' : 'Voucher berhasil ditambahkan!');
            await syncFromCloud(false);
        }

        async function deleteVoucherSupabase(id) {
            if (blockPreviewWrite('Penghapusan voucher')) return;
            if (!confirm('Hapus voucher ini?')) return;
            const { error } = await sbClient.from('vouchers').delete().eq('id', id);
            if (error) {
                showToast('Gagal menghapus voucher: ' + error.message, true);
                return;
            }
            showToast('Voucher dihapus.');
            await syncFromCloud(false);
        }

        function addBundleDraftItem() {
            const prodId = document.getElementById('b-item-prod-select')?.value;
            const qty = Math.max(1, Number(document.getElementById('b-item-qty')?.value || 1));
            const prod = products.find(p => String(p.id) === String(prodId));
            if (!prod) return;
            const existing = bundleDraftItems.find(x => String(x.product_id) === String(prod.id));
            if (existing) {
                existing.qty += qty;
                existing.hpp = Number(prod.hpp || 0);
                existing.price = Number(prod.price || 0);
                existing.points = Number(prod.points || 0);
            } else {
                bundleDraftItems.push({
                    product_id: prod.id,
                    name: prod.name,
                    hpp: Number(prod.hpp || 0),
                    price: Number(prod.price || 0),
                    points: Number(prod.points || 0),
                    qty
                });
            }
            renderBundleDraftItems();
        }

        function updateBundleDraftSummary() {
            let totalHpp = 0;
            let totalNormal = 0;
            let totalPts = 0;
            bundleDraftItems.forEach(it => {
                const prod = products.find(p => String(p.id) === String(it.product_id));
                const qty = Number(it.qty || 1);
                const hpp = prod ? Number(prod.hpp || 0) : Number(it.hpp || 0);
                const price = prod ? Number(prod.price || 0) : Number(it.price || 0);
                const pts = prod ? Number(prod.points || 0) : Number(it.points || 0);
                totalHpp += hpp * qty;
                totalNormal += price * qty;
                totalPts += pts * qty;
            });
            const bundlePrice = Math.max(0, Number(document.getElementById('b-price')?.value || 0));
            const estProfit = bundlePrice > 0 ? (bundlePrice - totalHpp) : 0;

            const hppEl = document.getElementById('b-sum-hpp');
            const normEl = document.getElementById('b-sum-normal');
            const profEl = document.getElementById('b-sum-profit');
            const ptsEl = document.getElementById('b-sum-points');
            if (hppEl) hppEl.textContent = `Rp ${totalHpp.toLocaleString('id-ID')}`;
            if (normEl) normEl.textContent = `Rp ${totalNormal.toLocaleString('id-ID')}`;
            if (profEl) {
                profEl.textContent = bundlePrice > 0 ? `Rp ${estProfit.toLocaleString('id-ID')}` : 'Isi harga paket';
                profEl.className = `text-xs font-extrabold ${estProfit < 0 ? 'text-rose-600' : 'text-emerald-700'}`;
            }
            if (ptsEl) ptsEl.textContent = `${totalPts} Poin`;
        }

        function renderBundleDraftItems() {
            const list = document.getElementById('b-draft-items-list');
            if (!list) return;
            list.innerHTML = bundleDraftItems.map((it, idx) => {
                const prod = products.find(p => String(p.id) === String(it.product_id));
                const hpp = prod ? Number(prod.hpp || 0) : Number(it.hpp || 0);
                const price = prod ? Number(prod.price || 0) : Number(it.price || 0);
                return `
                    <div class="flex justify-between items-center bg-slate-50 px-3 py-1.5 rounded-lg">
                        <span>${it.qty}x ${escapeHtml(it.name)} (Modal: Rp ${(hpp * it.qty).toLocaleString('id-ID')} | Jual: Rp ${(price * it.qty).toLocaleString('id-ID')})</span>
                        <button type="button" onclick="bundleDraftItems.splice(${idx},1);renderBundleDraftItems()" class="text-rose-600 font-bold">✕</button>
                    </div>
                `;
            }).join('');
            updateBundleDraftSummary();
        }

        function startEditBundle(id) {
            const b = bundles.find(x => String(x.id) === String(id));
            if (!b) return;
            document.getElementById('edit-bundle-id').value = b.id;
            document.getElementById('bundle-form-title').textContent = `✏️ Edit Bundling: ${b.name || 'Paket'}`;
            document.getElementById('cancel-edit-bundle-btn').classList.remove('hidden');
            document.getElementById('b-name').value = b.name || '';
            document.getElementById('b-price').value = Number(b.bundle_price || 0);
            document.getElementById('b-img-file').value = '';
            bundleDraftItems = Array.isArray(b.items) ? JSON.parse(JSON.stringify(b.items)) : [];
            renderBundleDraftItems();
        }

        function resetBundleForm() {
            document.getElementById('edit-bundle-id').value = '';
            document.getElementById('bundle-form-title').textContent = '📦 Buat Paket Bundling Hemat';
            document.getElementById('cancel-edit-bundle-btn').classList.add('hidden');
            document.getElementById('b-name').value = '';
            document.getElementById('b-price').value = '';
            document.getElementById('b-img-file').value = '';
            bundleDraftItems = [];
            renderBundleDraftItems();
        }

        async function saveBundleSupabase() {
            if (blockPreviewWrite('Penyimpanan bundling')) return;
            const editId = document.getElementById('edit-bundle-id').value;
            const name = document.getElementById('b-name').value.trim();
            const bundle_price = Math.max(0, Number(document.getElementById('b-price').value || 0));
            const fileInput = document.getElementById('b-img-file').files[0];
            if (!name || bundle_price <= 0 || bundleDraftItems.length === 0) {
                showToast('Lengkapi nama paket, harga bundling, dan minimal 1 isi produk.', true);
                return;
            }
            const existing = editId ? bundles.find(x => String(x.id) === String(editId)) : null;
            let image_url = existing?.image_url || '';
            if (fileInput) image_url = await compressImageFile(fileInput, 420, 0.68);

            const safeItems = bundleDraftItems.map(({ hpp, cost, total_hpp, ...item }) => item);
            const payload = { name, bundle_price, items: safeItems, image_url, is_active: true };
            const { error } = editId
                ? await sbClient.from('bundles').update(payload).eq('id', editId)
                : await sbClient.from('bundles').insert([payload]);
            if (error) {
                showToast('Gagal menyimpan bundling: ' + error.message, true);
                return;
            }
            resetBundleForm();
            showToast('Paket bundling berhasil disimpan!');
            await syncFromCloud(false);
        }

        async function deleteBundleSupabase(id) {
            if (blockPreviewWrite('Penghapusan bundling')) return;
            if (!confirm('Hapus paket bundling ini?')) return;
            const { error } = await sbClient.from('bundles').delete().eq('id', id);
            if (error) {
                showToast('Gagal menghapus bundling: ' + error.message, true);
                return;
            }
            showToast('Paket bundling dihapus.');
            await syncFromCloud(false);
        }

        function startEditTebus(id) {
            const tm = tebusMurahList.find(x => String(x.id) === String(id));
            if (!tm) return;
            document.getElementById('edit-tebus-id').value = tm.id;
            document.getElementById('tebus-form-title').textContent = `✏️ Edit Tebus Murah: ${tm.product_name}`;
            document.getElementById('cancel-edit-tebus-btn').classList.remove('hidden');
            document.getElementById('tm-prod-select').value = tm.product_id;
            document.getElementById('tm-price').value = Number(tm.tebus_price || 0);
            document.getElementById('tm-min-spend').value = Number(tm.min_spend || 0);
            document.getElementById('tm-max-qty').value = Number(tm.max_qty || 1);
            document.getElementById('tm-allow-mult').checked = tm.allow_multiple !== false;
            document.getElementById('tm-img-file').value = '';
        }

        function resetTebusForm() {
            document.getElementById('edit-tebus-id').value = '';
            document.getElementById('tebus-form-title').textContent = '⚡ Buat Promo Tebus Murah';
            document.getElementById('cancel-edit-tebus-btn').classList.add('hidden');
            document.getElementById('tm-price').value = '';
            document.getElementById('tm-min-spend').value = '';
            document.getElementById('tm-max-qty').value = '1';
            document.getElementById('tm-img-file').value = '';
        }

        async function saveTebusSupabase() {
            if (blockPreviewWrite('Penyimpanan promo tebus murah')) return;
            const editId = document.getElementById('edit-tebus-id').value;
            const prodId = document.getElementById('tm-prod-select').value;
            const prod = products.find(p => String(p.id) === String(prodId));
            const tebus_price = Math.max(0, Number(document.getElementById('tm-price').value || 0));
            const min_spend = Math.max(0, Number(document.getElementById('tm-min-spend').value || 0));
            const max_qty = Math.max(1, Number(document.getElementById('tm-max-qty').value || 1));
            const allow_multiple = Boolean(document.getElementById('tm-allow-mult').checked);
            const fileInput = document.getElementById('tm-img-file').files[0];

            if (!prod || tebus_price <= 0) {
                showToast('Pilih produk dan masukkan harga tebus murah.', true);
                return;
            }
            const existing = editId ? tebusMurahList.find(x => String(x.id) === String(editId)) : null;
            let image_url = existing?.image_url || '';
            if (fileInput) image_url = await compressImageFile(fileInput, 420, 0.68);

            const payload = {
                product_id: prod.id,
                product_name: prod.name,
                normal_price: Number(prod.price || 0),
                tebus_price,
                min_spend,
                max_qty,
                allow_multiple,
                image_url,
                is_active: true
            };
            const { error } = editId
                ? await sbClient.from('tebus_murah').update(payload).eq('id', editId)
                : await sbClient.from('tebus_murah').insert([payload]);
            if (error) {
                showToast('Gagal menyimpan tebus murah: ' + error.message, true);
                return;
            }
            resetTebusForm();
            showToast('Promo tebus murah disimpan!');
            await syncFromCloud(false);
        }

        async function deleteTebusSupabase(id) {
            if (blockPreviewWrite('Penghapusan promo tebus murah')) return;
            if (!confirm('Hapus promo tebus murah ini?')) return;
            const { error } = await sbClient.from('tebus_murah').delete().eq('id', id);
            if (error) {
                showToast('Gagal menghapus promo tebus murah: ' + error.message, true);
                return;
            }
            showToast('Promo tebus murah dihapus.');
            await syncFromCloud(false);
        }
