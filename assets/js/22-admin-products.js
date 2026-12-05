/* Product management and import/export.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= CRUD PRODUK ADMIN =================
        function renderAdminProducts() {
            const listEl = document.getElementById('admin-products-list');
            const countEl = document.getElementById('admin-prod-count');
            const searchVal = (document.getElementById('admin-product-search')?.value || '').trim().toLowerCase();
            if (!listEl) return;

            const filtered = products.filter(p => !searchVal || (p.name || '').toLowerCase().includes(searchVal));
            if (countEl) countEl.textContent = filtered.length;

            listEl.innerHTML = filtered.map(p => `
                <div class="border border-slate-200 rounded-2xl p-3 flex items-center justify-between gap-2.5 text-xs">
                    <div class="flex items-center gap-2.5 min-w-0">
                        <div class="w-12 h-12 rounded-xl bg-slate-50 border border-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
                            ${p.image_url ? `<img src="${escapeHtml(p.image_url)}" class="w-full h-full object-contain">` : `<span>📦</span>`}
                        </div>
                        <div class="min-w-0">
                            <p class="font-bold text-slate-800 truncate">${escapeHtml(p.name)}</p>
                            <p class="text-orange-600 font-extrabold">Rp ${Number(p.price || 0).toLocaleString('id-ID')} ${Number(p.promo_price) > 0 ? `<span class="text-emerald-600">(Promo: Rp ${Number(p.promo_price).toLocaleString('id-ID')})</span>` : ''}</p>
                            <p class="text-[10px] text-slate-500">Stok: <strong>${p.stock}</strong>${hasStaffPermission('finance.read') ? ` • HPP: Rp ${Number(p.hpp || 0).toLocaleString('id-ID')}` : ''} • Poin: <strong>${Number(p.points || 0)}</strong></p>
                        </div>
                    </div>
                    <div class="flex flex-col gap-1 shrink-0">
                        <button type="button" onclick="startEditProduct('${escapeHtml(String(p.id))}')" class="bg-sky-50 text-sky-700 font-bold px-2.5 py-1 rounded-lg">Edit</button>
                        ${hasStaffPermission('products.delete') ? `<button type="button" onclick="deleteProductSupabase('${escapeHtml(String(p.id))}')" class="bg-rose-50 text-rose-700 font-bold px-2.5 py-1 rounded-lg">Hapus</button>` : ''}
                    </div>
                </div>
            `).join('');
        }

        function startEditProduct(productId) {
            const p = products.find(x => String(x.id) === String(productId));
            if (!p) return;
            document.getElementById('edit-product-id').value = p.id;
            document.getElementById('product-form-title').textContent = `✏️ Edit Produk: ${p.name}`;
            document.getElementById('cancel-edit-prod-btn').classList.remove('hidden');
            document.getElementById('new-p-name').value = p.name || '';
            document.getElementById('new-p-hpp').value = Number(p.hpp || 0);
            document.getElementById('new-p-price').value = Number(p.price || 0);
            document.getElementById('new-p-promo').value = Number(p.promo_price || 0);
            document.getElementById('new-p-stock').value = Number(p.stock || 0);
            document.getElementById('new-p-points').value = Number(p.points || 0);
            document.getElementById('new-p-variants').value = p.variants || '';
            document.getElementById('new-p-tiers').value = p.tier_prices || '';
            document.getElementById('new-p-img-fit').value = p.img_fit || 'contain';

            const isBase64 = String(p.image_url || '').startsWith('data:image');
            document.getElementById('new-p-img-url').value = isBase64 ? '' : (p.image_url || '');
            document.getElementById('new-p-img-file').value = '';
            const keepNote = document.getElementById('product-img-keep-note');
            if (keepNote) keepNote.classList.toggle('hidden', !p.image_url);
            document.getElementById('admin-tab-products').scrollIntoView({ behavior: 'smooth' });
        }

        function resetProductForm() {
            document.getElementById('edit-product-id').value = '';
            document.getElementById('product-form-title').textContent = '➕ Tambah Produk Baru';
            document.getElementById('cancel-edit-prod-btn').classList.add('hidden');
            ['new-p-name', 'new-p-hpp', 'new-p-price', 'new-p-promo', 'new-p-stock', 'new-p-points', 'new-p-variants', 'new-p-tiers', 'new-p-img-url', 'new-p-img-file'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.value = '';
            });
            const keepNote = document.getElementById('product-img-keep-note');
            if (keepNote) keepNote.classList.add('hidden');
        }

        async function saveProductSupabase() {
            if (blockPreviewWrite('Penyimpanan produk')) return;
            const editId = document.getElementById('edit-product-id').value;
            const name = document.getElementById('new-p-name').value.trim();
            const hpp = Math.max(0, Number(document.getElementById('new-p-hpp').value || 0));
            const price = Math.max(0, Number(document.getElementById('new-p-price').value || 0));
            const promo_price = Math.max(0, Number(document.getElementById('new-p-promo').value || 0));
            const stock = Math.max(0, Number(document.getElementById('new-p-stock').value || 0));
            const points = Math.max(0, Number(document.getElementById('new-p-points').value || 0));
            const variants = document.getElementById('new-p-variants').value.trim();
            const tier_prices = document.getElementById('new-p-tiers').value.trim();
            const img_fit = document.getElementById('new-p-img-fit').value || 'contain';
            const urlInput = document.getElementById('new-p-img-url').value.trim();
            const fileInput = document.getElementById('new-p-img-file').files[0];

            if (!name || price <= 0) {
                showToast('Nama produk dan Harga Jual wajib diisi.', true);
                return;
            }

            const existingProd = editId ? products.find(p => String(p.id) === String(editId)) : null;
            let image_url = existingProd?.image_url || '';
            if (fileInput) {
                image_url = await compressImageFile(fileInput, 420, 0.68);
            } else if (urlInput) {
                image_url = urlInput;
            }

            const payload = { name, price, promo_price, stock, points, variants, tier_prices, img_fit, image_url };
            const canManageCost = hasStaffPermission('finance.read');
            try {
                let savedProductId = editId;
                if (editId) {
                    const { error } = await sbClient.from('products').update(payload).eq('id', editId);
                    if (error) throw error;
                    showToast('Produk berhasil diperbarui!');
                } else {
                    const { data, error } = await sbClient.from('products').insert([payload]).select('id').single();
                    if (error) throw error;
                    savedProductId = data.id;
                    showToast('Produk baru berhasil ditambahkan!');
                }

                if (canManageCost && savedProductId) {
                    const { error: costError } = await sbClient.rpc('set_product_hpp', {
                        p_product_id: Number(savedProductId),
                        p_hpp: hpp
                    });
                    if (costError) throw costError;
                }
                resetProductForm();
                await syncFromCloud(false);
            } catch (e) {
                showToast('Gagal menyimpan produk: ' + (e.message || 'Coba lagi'), true);
            }
        }

        async function deleteProductSupabase(productId) {
            if (blockPreviewWrite('Penghapusan produk')) return;
            if (!confirm('Hapus produk ini secara permanen?')) return;
            const { error } = await sbClient.from('products').delete().eq('id', productId);
            if (error) {
                showToast('Gagal menghapus produk.', true);
                return;
            }
            showToast('Produk dihapus.');
            await syncFromCloud(false);
        }

        async function exportProductsExcel() {
            try {
                await ensureXlsxLibrary();
                const XLSX = window.XLSX;
                const rows = products.map(p => {
                    const row = {
                        Nama_Produk: p.name,
                        Harga_Jual: Number(p.price || 0),
                        Harga_Promo: Number(p.promo_price || 0),
                        Stok: Number(p.stock || 0),
                        Poin: Number(p.points || 0),
                        Varian: p.variants || '',
                        Harga_Grosir: p.tier_prices || ''
                    };
                    if (hasStaffPermission('finance.read')) row.HPP = Number(p.hpp || 0);
                    return row;
                });
                const ws = XLSX.utils.json_to_sheet(rows);
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, 'Produk');
                XLSX.writeFile(wb, 'Produk_ArrahmahMart.xlsx');
            } catch (error) {
                showToast('Fitur Excel belum dapat dimuat. Periksa koneksi internet.', true);
                console.error('XLSX load error:', error);
            }
        }

        async function importProductsExcel(e) {
            if (blockPreviewWrite('Impor produk dari Excel')) return;
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                await ensureXlsxLibrary();
            } catch (error) {
                showToast('Fitur Excel belum dapat dimuat. Periksa koneksi internet.', true);
                console.error('XLSX load error:', error);
                return;
            }
            const XLSX = window.XLSX;
            const reader = new FileReader();
            reader.onload = async ev => {
                try {
                    const data = new Uint8Array(ev.target.result);
                    const wb = XLSX.read(data, { type: 'array' });
                    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
                    const canManageCost = hasStaffPermission('finance.read');
                    const formatted = rows.map(r => ({
                        name: String(r.Nama_Produk || r.name || '').trim(),
                        hpp: Math.max(0, Number(r.HPP || r.hpp || 0)),
                        price: Math.max(0, Number(r.Harga_Jual || r.price || 0)),
                        promo_price: Math.max(0, Number(r.Harga_Promo || r.promo_price || 0)),
                        stock: Math.max(0, Number(r.Stok || r.stock || 0)),
                        points: Math.max(0, Number(r.Poin || r.points || 0)),
                        variants: String(r.Varian || r.variants || ''),
                        tier_prices: String(r.Harga_Grosir || r.tier_prices || '')
                    })).filter(x => x.name && x.price > 0);

                    if (formatted.length === 0) {
                        showToast('Tidak ada data produk valid di file Excel.', true);
                        return;
                    }
                    const safePayload = formatted.map(({ hpp, ...product }) => product);
                    const { data: inserted, error } = await sbClient.from('products').insert(safePayload).select('id');
                    if (error) throw error;

                    if (canManageCost && Array.isArray(inserted)) {
                        for (let index = 0; index < inserted.length; index++) {
                            const { error: costError } = await sbClient.rpc('set_product_hpp', {
                                p_product_id: Number(inserted[index].id),
                                p_hpp: formatted[index].hpp
                            });
                            if (costError) throw costError;
                        }
                    }
                    showToast(`${formatted.length} produk berhasil diimpor!`);
                    e.target.value = '';
                    await syncFromCloud(false);
                } catch (err) {
                    showToast('Gagal impor Excel: ' + (err.message || 'Format tidak sesuai'), true);
                }
            };
            reader.readAsArrayBuffer(file);
        }
