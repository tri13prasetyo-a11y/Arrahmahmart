/* Product catalogue, vouchers, bundles and tebus murah display.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= KATALOG & PROMO CUSTOMER =================
        let catalogSearchTimer = null;
        let productGridPage = 1;
        let productGridLastSearch = null;
        let productGridLastCategory = null;
        const PRODUCTS_PER_PAGE = 24;

        function debouncedRenderCatalog() {
            clearTimeout(catalogSearchTimer);
            catalogSearchTimer = setTimeout(() => renderCatalog(), 140);
        }

        function loadMoreProducts() {
            productGridPage += 1;
            const searchVal = (document.getElementById('customer-search-input')?.value || '').trim().toLowerCase();
            renderProductGrid(searchVal);
        }
        function getReservedStockInCart(productId) {
            let total = 0;
            for (const c of cart) {
                if ((c.type === 'product' || c.type === 'tebus') && String(c.productId) === String(productId)) {
                    total += Number(c.qty || 0);
                } else if (c.type === 'bundle' && Array.isArray(c.items)) {
                    for (const it of c.items) {
                        if (String(it.product_id) === String(productId)) {
                            total += Number(it.qty || 1) * Number(c.qty || 1);
                        }
                    }
                }
            }
            return total;
        }

        function setCustomerCategoryFilter(cat) {
            customerCategoryFilter = cat;
            const styles = {
                all: ['bg-orange-500 text-white ring-2 ring-orange-200', 'bg-orange-50 text-orange-800 border border-orange-200'],
                diskon: ['bg-rose-500 text-white ring-2 ring-rose-200', 'bg-rose-50 text-rose-700 border border-rose-200/80'],
                bundle: ['bg-indigo-500 text-white ring-2 ring-indigo-200', 'bg-indigo-50 text-indigo-700 border border-indigo-200/80'],
                tebus: ['bg-teal-500 text-white ring-2 ring-teal-200', 'bg-teal-50 text-teal-700 border border-teal-200/80'],
                voucher: ['bg-sky-500 text-white ring-2 ring-sky-200', 'bg-sky-50 text-sky-700 border border-sky-200/80']
            };
            Object.keys(styles).forEach(k => {
                const btn = document.getElementById(`cat-pill-${k}`);
                if (!btn) return;
                const active = k === cat;
                btn.className = `${active ? styles[k][0] : styles[k][1]} px-4 py-2.5 rounded-xl font-bold shrink-0 flex items-center gap-2 transition text-xs sm:text-sm`;
            });
            renderCatalog();
        }

        function clearCustomerSearch() {
            const inp = document.getElementById('customer-search-input');
            if (inp) inp.value = '';
            renderCatalog();
        }

        function copyVoucherCode(code) {
            const cleanCode = String(code || '').trim().toUpperCase();
            if (navigator.clipboard) navigator.clipboard.writeText(cleanCode).catch(() => {});
            const vInput = document.getElementById('cart-voucher-input');
            if (vInput) vInput.value = cleanCode;
            showToast(`Kode voucher "${cleanCode}" disalin & siap dipakai di keranjang!`);
        }

        function renderCatalog() {
            const searchInput = document.getElementById('customer-search-input');
            const clearBtn = document.getElementById('clear-search-btn');
            const searchVal = (searchInput?.value || '').trim().toLowerCase();
            if (clearBtn) clearBtn.classList.toggle('hidden', !searchVal);

            renderCustomerVouchers();
            renderCustomerBundles(searchVal);
            renderCustomerTebusMurah(searchVal);
            renderProductGrid(searchVal);
        }

        function renderProductGrid(searchVal = '') {
            const grid = document.getElementById('product-grid');
            if (!grid) return;

            const normalizedSearch = String(searchVal || '').trim().toLowerCase();
            if (normalizedSearch !== productGridLastSearch || customerCategoryFilter !== productGridLastCategory) {
                productGridPage = 1;
                productGridLastSearch = normalizedSearch;
                productGridLastCategory = customerCategoryFilter;
            }

            if (customerCategoryFilter === 'voucher' || customerCategoryFilter === 'bundle' || customerCategoryFilter === 'tebus') {
                grid.innerHTML = '';
                return;
            }

            const pointsEnabled = storeSettings.points_enabled !== false;
            const filtered = products.filter(p => {
                const hasPromo = Number(p.promo_price || 0) > 0 && Number(p.promo_price) < Number(p.price);
                if (customerCategoryFilter === 'diskon' && !hasPromo) return false;
                if (!normalizedSearch) return true;
                return (p.name || '').toLowerCase().includes(normalizedSearch)
                    || (Array.isArray(p.variants) ? p.variants.join(' ') : String(p.variants || '')).toLowerCase().includes(normalizedSearch);
            });

            if (filtered.length === 0) {
                grid.innerHTML = `<p class="text-xs text-slate-500 col-span-full text-center py-8 bg-white rounded-2xl border border-orange-100">Produk tidak ditemukan.</p>`;
                return;
            }

            const visibleCount = Math.min(filtered.length, productGridPage * PRODUCTS_PER_PAGE);
            const visibleProducts = filtered.slice(0, visibleCount);
            const productCards = visibleProducts.map((p, index) => {
                const normalPrice = Number(p.price || 0);
                const promoPrice = Number(p.promo_price || 0);
                const hasPromo = promoPrice > 0 && promoPrice < normalPrice;
                const finalPrice = hasPromo ? promoPrice : normalPrice;
                const stock = Number(p.stock || 0);
                const reservedQty = getReservedStockInCart(p.id);
                const stockMaxed = stock > 0 && reservedQty >= stock;
                const variants = Array.isArray(p.variants)
                    ? p.variants.map(v => String(v).trim()).filter(Boolean)
                    : String(p.variants || '').split(',').map(v => v.trim()).filter(Boolean);
                const imgFit = p.img_fit === 'cover' ? 'object-cover' : 'object-contain';
                const prodPts = Number(p.points || 0);
                const eagerImage = index < 4;

                return `
                    <article class="customer-product-card bg-white rounded-2xl border border-orange-100/90 shadow-2xs overflow-hidden flex flex-col justify-between">
                        <div class="customer-product-card-main">
                            <div class="customer-product-media relative h-36 sm:h-40 bg-orange-50/40 flex items-center justify-center overflow-hidden p-2">
                                ${p.image_url ? `<img src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="${eagerImage ? 'eager' : 'lazy'}" decoding="async" fetchpriority="${eagerImage ? 'high' : 'low'}" class="w-full h-full ${imgFit}">` : `<span class="text-3xl">🛍️</span>`}
                                ${hasPromo ? `<span class="absolute top-2 left-2 bg-rose-500 text-white text-[9px] font-extrabold px-2 py-0.5 rounded-full">PROMO</span>` : ''}
                                ${pointsEnabled && prodPts > 0 ? `<span class="absolute top-2 right-2 bg-amber-100 text-amber-900 border border-amber-200 text-[9px] font-bold px-2 py-0.5 rounded-full">+${prodPts} Poin</span>` : ''}
                            </div>
                            <div class="customer-product-content p-3 space-y-1.5">
                                <h4 class="customer-product-name font-bold text-xs text-slate-800 line-clamp-2 leading-snug">${escapeHtml(p.name)}</h4>
                                <div class="customer-product-price flex items-baseline gap-1.5 flex-wrap">
                                    <span class="font-extrabold text-sm text-orange-600">Rp ${finalPrice.toLocaleString('id-ID')}</span>
                                    ${hasPromo ? `<span class="text-[10px] text-slate-400 line-through">Rp ${normalPrice.toLocaleString('id-ID')}</span>` : ''}
                                </div>
                                <p class="customer-product-stock text-[10px] ${stock <= 5 ? 'text-rose-600 font-bold' : 'text-slate-500'}">Stok: ${stock} pcs ${reservedQty > 0 ? `• Di keranjang: ${reservedQty}` : ''}</p>
                                ${variants.length > 0 ? `
                                    <select id="var-select-${escapeHtml(String(p.id))}" aria-label="Pilih varian ${escapeHtml(p.name)}" class="customer-product-variant w-full border border-slate-200 rounded-lg px-2 py-1 text-[11px] bg-slate-50">
                                        ${variants.map(v => `<option value="${escapeHtml(v)}">${escapeHtml(v)}</option>`).join('')}
                                    </select>
                                ` : ''}
                            </div>
                        </div>
                        <div class="customer-product-actions px-3 pb-3">
                            <button type="button" onclick="addProductToCart('${escapeHtml(String(p.id))}')" ${stock <= 0 || stockMaxed ? 'disabled' : ''} class="customer-add-button w-full ${stock <= 0 || stockMaxed ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-orange-500 hover:bg-orange-600 text-white'} text-xs font-bold py-2 rounded-xl transition">
                                ${stock <= 0 ? 'Stok Habis' : stockMaxed ? 'Maks. Stok di Keranjang' : '+ Keranjang'}
                            </button>
                        </div>
                    </article>
                `;
            }).join('');

            const remaining = filtered.length - visibleCount;
            const loadMore = remaining > 0 ? `
                <div class="customer-load-more col-span-full flex justify-center pt-2">
                    <button type="button" onclick="loadMoreProducts()" class="rounded-full border border-orange-200 bg-white px-5 py-2.5 text-xs font-bold text-orange-700 shadow-sm hover:bg-orange-50 transition">
                        Muat ${Math.min(remaining, PRODUCTS_PER_PAGE)} produk berikutnya
                        <span class="ml-1 text-orange-400">(${remaining} tersisa)</span>
                    </button>
                </div>
            ` : '';

            grid.innerHTML = productCards + loadMore;
        }

                function renderCustomerVouchers() {
            const container = document.getElementById('customer-vouchers');
            const stripVal = document.getElementById('strip-voucher-value');
            const stripSub = document.getElementById('strip-voucher-sub');
            if (!container) return;

            const activeVouchers = vouchers.filter(v => {
                if (v.is_active === false || !isOfferWithinDateRange(v)) return false;
                const limit = v.quota ?? v.max_uses ?? v.max_usage;
                if (limit !== null && limit !== undefined && Number(v.used_count || 0) >= Number(limit)) return false;
                return true;
            });

            if (stripVal && stripSub) {
                if (activeVouchers.length > 0) {
                    const topV = activeVouchers[0];
                    const topDiscount = Number(topV.discount_value ?? topV.discount_amount ?? 0);
                    const labelVal = topV.discount_type === 'percent'
                        ? `Diskon ${topDiscount}% (${topV.code})`
                        : `Potongan Rp ${topDiscount.toLocaleString('id-ID')} (${topV.code})`;
                    stripVal.textContent = labelVal;
                    stripSub.textContent = Number(topV.min_spend) > 0
                        ? `Min. belanja Rp ${Number(topV.min_spend).toLocaleString('id-ID')} • ${activeVouchers.length} voucher aktif`
                        : `Tanpa minimal belanja • ${activeVouchers.length} voucher aktif`;
                } else {
                    stripVal.textContent = 'Belum Ada Voucher Aktif';
                    stripSub.textContent = 'Pantau terus promo hemat ArrahmahMart';
                }
            }

            if (customerCategoryFilter !== 'all' && customerCategoryFilter !== 'voucher') {
                container.innerHTML = '';
                return;
            }
            if (activeVouchers.length === 0) {
                container.innerHTML = customerCategoryFilter === 'voucher'
                    ? `<div class="bg-white border border-sky-200 rounded-2xl p-4 text-center text-xs text-slate-500">Belum ada voucher belanja yang tersedia saat ini.</div>`
                    : '';
                return;
            }

            container.innerHTML = `
                <div class="bg-sky-50/70 border border-sky-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div class="flex items-center justify-between">
                        <h3 class="font-extrabold text-xs sm:text-sm text-sky-900">🎟️ Voucher Belanja Tersedia</h3>
                        <span class="text-[10px] text-sky-700 font-semibold">Salin kode &amp; pakai di keranjang</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                        ${activeVouchers.map(v => {
                            const discountValue = Number(v.discount_value ?? v.discount_amount ?? 0);
                            const discText = v.discount_type === 'percent'
                                ? `Diskon ${discountValue}%`
                                : `Potongan Rp ${discountValue.toLocaleString('id-ID')}`;
                            const minText = Number(v.min_spend) > 0
                                ? `Min. belanja Rp ${Number(v.min_spend).toLocaleString('id-ID')}`
                                : 'Tanpa minimal belanja';
                            return `
                                <div class="bg-white border border-sky-200/80 rounded-xl p-3 flex items-center justify-between gap-2 shadow-2xs">
                                    <div class="min-w-0">
                                        <span class="inline-block bg-sky-100 text-sky-800 text-[10px] font-extrabold px-2 py-0.5 rounded-md">${escapeHtml(v.code)}</span>
                                        <p class="font-extrabold text-xs text-slate-800 mt-1">${discText}</p>
                                        <p class="text-[10px] text-slate-500 truncate">${minText}</p>
                                    </div>
                                    <button type="button" onclick="copyVoucherCode('${escapeHtml(v.code)}')" class="bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold px-3 py-1.5 rounded-xl shrink-0 transition">
                                        Salin
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        function renderCustomerBundles(searchVal = '') {
            const container = document.getElementById('customer-bundles-container');
            if (!container) return;
            if (customerCategoryFilter !== 'all' && customerCategoryFilter !== 'bundle') {
                container.innerHTML = '';
                return;
            }
            const activeBundles = bundles.filter(b => {
                if (b.is_active === false || !isOfferWithinDateRange(b) || !Array.isArray(b.items) || b.items.length === 0 || Number(b.bundle_price || 0) <= 0) return false;
                if (!searchVal) return true;
                const itemNames = (b.items || []).map(it => it.name).join(' ').toLowerCase();
                return (b.name || '').toLowerCase().includes(searchVal) || itemNames.includes(searchVal);
            });
            if (activeBundles.length === 0) {
                container.innerHTML = '';
                return;
            }

            const pointsEnabled = storeSettings.points_enabled !== false;

            container.innerHTML = `
                <div class="bg-indigo-50/70 border border-indigo-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div class="flex items-center justify-between">
                        <h3 class="font-extrabold text-xs sm:text-sm text-indigo-900">📦 Paket Bundling Hemat</h3>
                        <span class="text-[10px] text-indigo-700 font-semibold">${activeBundles.length} Paket Tersedia</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        ${activeBundles.map(b => {
                            const items = Array.isArray(b.items) ? b.items : [];
                            const normalTotal = getBundleNormalTotal(b);
                            const bundlePrice = Number(b.bundle_price || 0);
                            const saving = Math.max(0, normalTotal - bundlePrice);
                            const bundlePts = getBundlePoints(b);
                            const firstProd = items.length > 0 ? products.find(p => String(p.id) === String(items[0].product_id)) : null;
                            const imgUrl = b.image_url || firstProd?.image_url || '';
                            const outOfStock = items.some(it => {
                                const prod = products.find(p => String(p.id) === String(it.product_id));
                                const available = Number(prod?.stock || 0) - getReservedStockInCart(it.product_id);
                                return !prod || available < Number(it.qty || 1);
                            });

                            return `
                                <div class="bg-white rounded-2xl border border-indigo-100 p-3 shadow-2xs flex flex-col justify-between gap-2.5">
                                    <div class="flex gap-3 items-start">
                                        <div class="w-16 h-16 rounded-xl bg-indigo-50/60 border border-indigo-100 overflow-hidden shrink-0 flex items-center justify-center">
                                            ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(b.name)}" class="w-full h-full object-contain">` : `<span class="text-2xl">📦</span>`}
                                        </div>
                                        <div class="min-w-0 flex-1">
                                            <div class="flex items-center gap-1 flex-wrap">
                                                <span class="inline-block bg-indigo-100 text-indigo-800 text-[9px] font-bold px-2 py-0.5 rounded-full">Paket Hemat</span>
                                                ${pointsEnabled && bundlePts > 0 ? `<span class="inline-block bg-amber-100 text-amber-900 border border-amber-200 text-[9px] font-bold px-2 py-0.5 rounded-full">+${bundlePts} Poin</span>` : ''}
                                            </div>
                                            <h4 class="font-bold text-xs text-slate-800 line-clamp-1 mt-0.5">${escapeHtml(b.name || 'Paket Bundling')}</h4>
                                            <p class="text-[10px] text-slate-500 line-clamp-2 mt-0.5">${items.map(it => `${it.qty}x ${escapeHtml(it.name)}`).join(', ')}</p>
                                            <div class="mt-1.5 flex items-baseline gap-1.5 flex-wrap">
                                                <span class="font-extrabold text-xs sm:text-sm text-indigo-700">Rp ${bundlePrice.toLocaleString('id-ID')}</span>
                                                ${normalTotal > bundlePrice ? `<span class="text-[10px] text-slate-400 line-through">Rp ${normalTotal.toLocaleString('id-ID')}</span>` : ''}
                                                ${saving > 0 ? `<span class="text-[9px] bg-emerald-50 text-emerald-700 border border-emerald-200 px-1.5 py-0.2 rounded font-bold">Hemat Rp ${saving.toLocaleString('id-ID')}</span>` : ''}
                                            </div>
                                        </div>
                                    </div>
                                    <div class="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100">
                                        <button type="button" onclick="openBundleModal('${escapeHtml(String(b.id))}')" class="bg-indigo-50 hover:bg-indigo-100 text-indigo-800 text-[11px] font-bold py-1.5 rounded-xl transition">
                                            Lihat Isi
                                        </button>
                                        <button type="button" onclick="addBundleToCart('${escapeHtml(String(b.id))}')" ${outOfStock ? 'disabled' : ''} class="${outOfStock ? 'bg-slate-200 text-slate-500 cursor-not-allowed' : 'bg-indigo-600 hover:bg-indigo-700 text-white'} text-[11px] font-bold py-1.5 rounded-xl transition">
                                            ${outOfStock ? 'Stok Habis' : '+ Ambil Paket'}
                                        </button>
                                    </div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        function getTebusEligibility() {
            const qualifyingSubtotal = cart
                .filter(c => c.type !== 'tebus')
                .reduce((sum, c) => sum + (Number(c.price || 0) * Number(c.qty || 1)), 0);
            return { qualifyingSubtotal };
        }

        function renderCustomerTebusMurah(searchVal = '') {
            const container = document.getElementById('customer-tebus-container');
            if (!container) return;
            if (customerCategoryFilter !== 'all' && customerCategoryFilter !== 'tebus') {
                container.innerHTML = '';
                return;
            }
            const activeTebus = tebusMurahList.filter(tm => {
                if (tm.is_active === false || !isOfferWithinDateRange(tm)) return false;
                const linkedProduct = products.find(p => String(p.id) === String(tm.product_id));
                if (!linkedProduct || Number(linkedProduct.stock || 0) <= 0) return false;
                if (!searchVal) return true;
                return (tm.product_name || '').toLowerCase().includes(searchVal);
            });
            if (activeTebus.length === 0) {
                container.innerHTML = '';
                return;
            }

            const { qualifyingSubtotal } = getTebusEligibility();
            const pointsEnabled = storeSettings.points_enabled !== false;

            container.innerHTML = `
                <div class="bg-teal-50/70 border border-teal-200/80 rounded-2xl p-3.5 space-y-2.5">
                    <div class="flex flex-wrap items-center justify-between gap-1">
                        <h3 class="font-extrabold text-xs sm:text-sm text-teal-900">⚡ Promo Tebus Murah</h3>
                        <span class="text-[10px] text-teal-700 font-semibold">Belanja produk reguler: Rp ${Number(qualifyingSubtotal).toLocaleString('id-ID')}</span>
                    </div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        ${activeTebus.map(tm => {
                            const prod = products.find(p => String(p.id) === String(tm.product_id));
                            const imgUrl = tm.image_url || prod?.image_url || '';
                            const minSpend = Number(tm.min_spend || 0);
                            const maxQty = Math.max(1, Number(tm.max_qty || 1));
                            const allowMult = tm.allow_multiple !== false;
                            const unlockedSets = minSpend <= 0 ? 1 : Math.floor(qualifyingSubtotal / minSpend);
                            const allowedTotal = allowMult ? unlockedSets * maxQty : (unlockedSets >= 1 ? maxQty : 0);
                            const inCartQty = cart.filter(c => c.type === 'tebus' && String(c.tebusId) === String(tm.id)).reduce((s, c) => s + c.qty, 0);
                            const remainingPhysicalStock = prod ? Math.max(0, Number(prod.stock || 0) - getReservedStockInCart(prod.id)) : 0;
                            const canTake = remainingPhysicalStock > 0 && allowedTotal > inCartQty;
                            const kurangBelanja = Math.max(0, minSpend - qualifyingSubtotal);
                            const tmPts = getTebusPoints(tm);

                            return `
                                <div class="bg-white rounded-2xl border border-teal-100 p-3 shadow-2xs flex flex-col justify-between gap-2">
                                    <div class="flex gap-3 items-start">
                                        <div class="w-14 h-14 rounded-xl bg-teal-50/60 border border-teal-100 overflow-hidden shrink-0 flex items-center justify-center">
                                            ${imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(tm.product_name)}" class="w-full h-full object-contain">` : `<span class="text-xl">⚡</span>`}
                                        </div>
                                        <div class="min-w-0 flex-1">
                                            <div class="flex items-center gap-1 flex-wrap">
                                                <span class="inline-block bg-teal-100 text-teal-800 text-[9px] font-bold px-2 py-0.5 rounded-full">
                                                    Min. Rp ${minSpend.toLocaleString('id-ID')} ${allowMult ? '(Kelipatan)' : ''}
                                                </span>
                                                ${pointsEnabled && tmPts > 0 ? `<span class="inline-block bg-amber-100 text-amber-900 border border-amber-200 text-[9px] font-bold px-1.5 py-0.5 rounded-full">+${tmPts} Poin</span>` : ''}
                                            </div>
                                            <h4 class="font-bold text-xs text-slate-800 line-clamp-1 mt-0.5">${escapeHtml(tm.product_name)}</h4>
                                            <div class="mt-1 flex items-baseline gap-1.5">
                                                <span class="font-extrabold text-xs sm:text-sm text-teal-700">Rp ${Number(tm.tebus_price || 0).toLocaleString('id-ID')}</span>
                                                ${Number(tm.normal_price) > Number(tm.tebus_price) ? `<span class="text-[10px] text-slate-400 line-through">Rp ${Number(tm.normal_price).toLocaleString('id-ID')}</span>` : ''}
                                            </div>
                                            <p class="text-[10px] text-slate-500 mt-0.5">
                                                ${Number(prod?.stock || 0) <= 0 ? 'Stok habis' : allowedTotal > 0 ? `Kuota Anda: ${inCartQty}/${allowedTotal} pcs` : `Kurang belanja Rp ${kurangBelanja.toLocaleString('id-ID')}`}
                                            </p>
                                        </div>
                                    </div>
                                    <button type="button" onclick="addTebusToCart('${escapeHtml(String(tm.id))}')" ${canTake ? '' : 'disabled'} class="w-full ${canTake ? 'bg-teal-600 hover:bg-teal-700 text-white' : 'bg-slate-100 text-slate-400 cursor-not-allowed'} text-[11px] font-bold py-1.5 rounded-xl transition">
                                        ${Number(prod?.stock || 0) <= 0 ? 'Stok Habis' : canTake ? '+ Tebus Sekarang' : allowedTotal > 0 ? 'Kuota Maksimal Tercapai' : 'Belanja Dulu untuk Buka'}
                                    </button>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            `;
        }

        function openBundleModal(bundleId) {
            const b = bundles.find(x => String(x.id) === String(bundleId));
            if (!b) return;
            const modal = document.getElementById('promo-detail-modal');
            const titleEl = document.getElementById('promo-modal-title');
            const bodyEl = document.getElementById('promo-modal-body');
            const actionBtn = document.getElementById('promo-modal-action-btn');
            if (!modal || !titleEl || !bodyEl || !actionBtn) return;

            const items = Array.isArray(b.items) ? b.items : [];
            const normalTotal = getBundleNormalTotal(b);
            const bundlePts = getBundlePoints(b);
            const pointsEnabled = storeSettings.points_enabled !== false;

            titleEl.textContent = `📦 ${b.name}`;
            bodyEl.innerHTML = `
                <p class="text-slate-600">Rincian produk di dalam paket bundling ini:</p>
                <div class="bg-indigo-50/70 border border-indigo-100 rounded-xl p-3 space-y-1.5">
                    ${items.map(it => {
                        const prod = products.find(p => String(p.id) === String(it.product_id));
                        const unitPrice = prod ? Number(prod.price || 0) : Number(it.price || 0);
                        return `
                            <div class="flex justify-between items-center text-xs">
                                <span class="font-semibold text-slate-800">${it.qty}x ${escapeHtml(it.name)}</span>
                                <span class="text-slate-500">Rp ${(unitPrice * Number(it.qty || 1)).toLocaleString('id-ID')}</span>
                            </div>
                        `;
                    }).join('')}
                </div>
                <div class="flex justify-between items-center pt-1 font-bold text-xs">
                    <span class="text-slate-500">Harga Normal: <span class="line-through">Rp ${normalTotal.toLocaleString('id-ID')}</span></span>
                    <span class="text-indigo-700 text-sm">Harga Paket: Rp ${Number(b.bundle_price || 0).toLocaleString('id-ID')}</span>
                </div>
                ${pointsEnabled && bundlePts > 0 ? `<p class="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-1.5">🪙 Bonus Poin Paket: +${bundlePts} Poin</p>` : ''}
            `;
            actionBtn.onclick = () => {
                addBundleToCart(bundleId);
                closePromoDetailModal();
            };
            modal.classList.remove('hidden');
            modal.classList.add('flex');
        }

        function closePromoDetailModal() {
            const modal = document.getElementById('promo-detail-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }
