/* Cart, price calculations, voucher and points application, checkout UI.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= KERANJANG & KALKULASI PROMO =================
        function getUnitPriceForProduct(prod, qty) {
            const basePrice = (Number(prod.promo_price || 0) > 0 && Number(prod.promo_price) < Number(prod.price))
                ? Number(prod.promo_price)
                : Number(prod.price || 0);
            if (!prod.tier_prices) return basePrice;
            const tiers = String(prod.tier_prices).split(',').map(part => {
                const [q, pr] = part.split(':').map(x => Number(x.trim()));
                return { q, pr };
            }).filter(t => t.q > 0 && t.pr > 0).sort((a, b) => b.q - a.q);
            const matched = tiers.find(t => qty >= t.q);
            return matched ? matched.pr : basePrice;
        }

        function syncTebusQuotaInCart(notifyUser = true) {
            const { qualifyingSubtotal } = getTebusEligibility();
            let adjusted = false;
            for (let i = cart.length - 1; i >= 0; i--) {
                const item = cart[i];
                if (item.type !== 'tebus') continue;
                const tm = tebusMurahList.find(x => String(x.id) === String(item.tebusId));
                if (!tm || tm.is_active === false || !isOfferWithinDateRange(tm)) {
                    cart.splice(i, 1);
                    adjusted = true;
                    continue;
                }
                const minSpend = Number(tm.min_spend || 0);
                const maxQty = Math.max(1, Number(tm.max_qty || 1));
                const unlockedSets = minSpend <= 0 ? 1 : Math.floor(qualifyingSubtotal / minSpend);
                const allowedTotal = tm.allow_multiple !== false ? unlockedSets * maxQty : (unlockedSets >= 1 ? maxQty : 0);
                if (allowedTotal <= 0) {
                    cart.splice(i, 1);
                    adjusted = true;
                } else if (item.qty > allowedTotal) {
                    item.qty = allowedTotal;
                    adjusted = true;
                }
            }
            if (adjusted && notifyUser) {
                showToast('Kuota item Tebus Murah disesuaikan otomatis mengikuti total belanja reguler.');
            }
        }

        function addProductToCart(productId) {
            const prod = products.find(p => String(p.id) === String(productId));
            if (!prod) return;
            const stock = Number(prod.stock || 0);
            const varEl = document.getElementById(`var-select-${productId}`);
            const variant = varEl ? varEl.value : '';
            const key = `prod_${prod.id}_${variant}`;

            if (getReservedStockInCart(prod.id) >= stock) {
                showToast(`Stok "${prod.name}" hanya tersedia ${stock} pcs.`, true);
                return;
            }

            const existing = cart.find(c => c.key === key);
            if (existing) {
                existing.qty += 1;
                existing.price = getUnitPriceForProduct(prod, existing.qty);
                existing.points = Number(prod.points || 0);
            } else {
                cart.push({
                    key,
                    type: 'product',
                    productId: prod.id,
                    name: variant ? `${prod.name} (${variant})` : prod.name,
                    variant,
                    price: getUnitPriceForProduct(prod, 1),
                    qty: 1,
                    points: Number(prod.points || 0)
                });
            }
            saveCartState();
            updateCartUI();
            renderCatalog();
            showToast(`"${prod.name}" masuk keranjang!`);
        }

        function addBundleToCart(bundleId) {
            const b = bundles.find(x => String(x.id) === String(bundleId));
            if (!b) return;
            if (b.is_active === false || !isOfferWithinDateRange(b)) {
                showToast('Paket bundling ini belum berlaku atau sudah berakhir.', true);
                return;
            }
            const items = Array.isArray(b.items) ? b.items : [];
            if (items.length === 0) {
                showToast('Isi paket bundling belum tersedia.', true);
                return;
            }
            const existing = cart.find(c => c.type === 'bundle' && String(c.bundleId) === String(b.id));

            for (const it of items) {
                const prod = products.find(p => String(p.id) === String(it.product_id));
                const available = Number(prod?.stock || 0) - getReservedStockInCart(it.product_id);
                if (!prod || available < Number(it.qty || 1)) {
                    showToast(`Stok produk "${it.name}" tidak mencukupi untuk paket ini.`, true);
                    return;
                }
            }

            const bundlePts = getBundlePoints(b);
            if (existing) {
                existing.qty += 1;
                existing.points = bundlePts;
            } else {
                cart.push({
                    key: `bundle_${b.id}`,
                    type: 'bundle',
                    bundleId: b.id,
                    name: `Paket: ${b.name}`,
                    price: Number(b.bundle_price || 0),
                    qty: 1,
                    points: bundlePts,
                    items
                });
            }
            saveCartState();
            updateCartUI();
            renderCatalog();
            showToast(`Paket "${b.name}" ditambahkan ke keranjang!`);
        }

        function addTebusToCart(tebusId) {
            const tm = tebusMurahList.find(x => String(x.id) === String(tebusId));
            if (!tm) return;
            if (tm.is_active === false || !isOfferWithinDateRange(tm)) {
                showToast('Promo tebus murah ini belum berlaku atau sudah berakhir.', true);
                return;
            }
            const prod = products.find(p => String(p.id) === String(tm.product_id));
            const { qualifyingSubtotal } = getTebusEligibility();
            const minSpend = Number(tm.min_spend || 0);
            const maxQty = Math.max(1, Number(tm.max_qty || 1));
            const allowMult = tm.allow_multiple !== false;
            const unlockedSets = minSpend <= 0 ? 1 : Math.floor(qualifyingSubtotal / minSpend);
            const allowedTotal = allowMult ? unlockedSets * maxQty : (unlockedSets >= 1 ? maxQty : 0);

            const existing = cart.find(c => c.type === 'tebus' && String(c.tebusId) === String(tm.id));
            const nextQty = (existing ? existing.qty : 0) + 1;
            if (nextQty > allowedTotal) {
                showToast('Kuota tebus murah Anda sudah maksimal untuk nominal belanja saat ini.', true);
                return;
            }
            const available = Number(prod?.stock || 0) - getReservedStockInCart(tm.product_id);
            if (!prod || available < 1) {
                showToast('Stok produk tebus murah tidak mencukupi.', true);
                return;
            }

            const tmPts = getTebusPoints(tm);
            if (existing) {
                existing.qty = nextQty;
                existing.points = tmPts;
            } else {
                cart.push({
                    key: `tebus_${tm.id}`,
                    type: 'tebus',
                    tebusId: tm.id,
                    productId: tm.product_id,
                    name: `[Tebus Murah] ${tm.product_name}`,
                    price: Number(tm.tebus_price || 0),
                    qty: 1,
                    points: tmPts
                });
            }
            saveCartState();
            updateCartUI();
            renderCatalog();
            showToast(`Tebus murah "${tm.product_name}" ditambahkan!`);
        }

        function updateCartQty(key, delta) {
            const idx = cart.findIndex(c => c.key === key);
            if (idx === -1) return;
            const item = cart[idx];
            const nextQty = item.qty + delta;

            if (nextQty <= 0) {
                cart.splice(idx, 1);
            } else if (delta > 0) {
                if (item.type === 'product') {
                    const prod = products.find(p => String(p.id) === String(item.productId));
                    const available = Number(prod?.stock || 0) - getReservedStockInCart(item.productId);
                    if (!prod || available < 1) {
                        showToast('Jumlah sudah mencapai batas stok produk.', true);
                        return;
                    }
                    item.qty = nextQty;
                    item.price = getUnitPriceForProduct(prod, nextQty);
                } else if (item.type === 'bundle') {
                    const items = Array.isArray(item.items) ? item.items : [];
                    for (const it of items) {
                        const prod = products.find(p => String(p.id) === String(it.product_id));
                        const available = Number(prod?.stock || 0) - getReservedStockInCart(it.product_id);
                        if (!prod || available < Number(it.qty || 1)) {
                            showToast(`Stok "${it.name}" tidak cukup untuk menambah paket.`, true);
                            return;
                        }
                    }
                    item.qty = nextQty;
                } else if (item.type === 'tebus') {
                    const tm = tebusMurahList.find(x => String(x.id) === String(item.tebusId));
                    const prod = products.find(p => String(p.id) === String(item.productId));
                    if (!tm || tm.is_active === false || !isOfferWithinDateRange(tm)) {
                        showToast('Promo tebus murah ini sudah tidak berlaku.', true);
                        cart.splice(idx, 1);
                        syncTebusQuotaInCart(false);
                        saveCartState();
                        updateCartUI();
                        renderCatalog();
                        return;
                    }
                    const { qualifyingSubtotal } = getTebusEligibility();
                    const minSpend = Number(tm?.min_spend || 0);
                    const maxQty = Math.max(1, Number(tm?.max_qty || 1));
                    const unlockedSets = minSpend <= 0 ? 1 : Math.floor(qualifyingSubtotal / minSpend);
                    const allowedTotal = tm?.allow_multiple !== false ? unlockedSets * maxQty : (unlockedSets >= 1 ? maxQty : 0);
                    const available = Number(prod?.stock || 0) - getReservedStockInCart(item.productId);
                    if (nextQty > allowedTotal || !prod || available < 1) {
                        showToast('Kuota atau stok tebus murah sudah maksimal.', true);
                        return;
                    }
                    item.qty = nextQty;
                }
            } else {
                item.qty = nextQty;
                if (item.type === 'product') {
                    const prod = products.find(p => String(p.id) === String(item.productId));
                    if (prod) item.price = getUnitPriceForProduct(prod, nextQty);
                }
            }

            syncTebusQuotaInCart(true);
            saveCartState();
            updateCartUI();
            renderCatalog();
        }

        function calculateCartTotals() {
            const subtotal = cart.reduce((sum, c) => sum + (Number(c.price || 0) * Number(c.qty || 1)), 0);
            const voucherEligibleSubtotal = cart
                .filter(c => c.type !== 'tebus')
                .reduce((sum, c) => sum + (Number(c.price || 0) * Number(c.qty || 1)), 0);

            let voucherDiscount = 0;
            let voucherWarning = '';
            if (appliedVoucher) {
                const voucherLimit = appliedVoucher.quota ?? appliedVoucher.max_uses ?? appliedVoucher.max_usage;
                if (appliedVoucher.is_active === false || !isOfferWithinDateRange(appliedVoucher)) {
                    voucherWarning = `Voucher ${appliedVoucher.code} sudah tidak berlaku.`;
                } else if (voucherLimit !== null && voucherLimit !== undefined && Number(appliedVoucher.used_count || 0) >= Number(voucherLimit)) {
                    voucherWarning = `Kuota voucher ${appliedVoucher.code} sudah habis.`;
                } else {
                    const minSpend = Number(appliedVoucher.min_spend || 0);
                    if (voucherEligibleSubtotal < minSpend) {
                        voucherWarning = `Belanja produk reguler kurang Rp ${(minSpend - voucherEligibleSubtotal).toLocaleString('id-ID')} untuk memakai voucher ${appliedVoucher.code}.`;
                    } else if (appliedVoucher.discount_type === 'percent') {
                        voucherDiscount = Math.round(voucherEligibleSubtotal * (Number(appliedVoucher.discount_value || 0) / 100));
                    } else {
                        voucherDiscount = Number(appliedVoucher.discount_value || appliedVoucher.discount_amount || 0);
                    }
                    voucherDiscount = Math.min(voucherDiscount, voucherEligibleSubtotal);
                }
            }

            const afterVoucher = Math.max(0, subtotal - voucherDiscount);
            const pointsEnabled = storeSettings.points_enabled !== false;
            const usePointsChecked = pointsEnabled && Boolean(verifiedCustomerPhone)
                && Boolean(document.getElementById('use-points-checkbox')?.checked);
            const pointUnitRupiah = Math.max(1, Number(storeSettings.point_value_rupiah ?? 100));
            const availablePoints = Math.max(0, Math.floor(Number(currentCustomerPoints || 0)));
            const maxPointsByTotal = Math.floor(afterVoucher / pointUnitRupiah);
            const pointsUsed = usePointsChecked ? Math.min(availablePoints, maxPointsByTotal) : 0;
            const pointsDiscount = pointsUsed * pointUnitRupiah;

            const grandTotal = Math.max(0, afterVoucher - pointsDiscount);

            const totalEarnedPoints = pointsEnabled
                ? cart.reduce((s, c) => s + (Number(c.points || 0) * Number(c.qty || 1)), 0)
                : 0;

            return {
                subtotal,
                voucherEligibleSubtotal,
                voucherDiscount,
                voucherWarning,
                pointsDiscount,
                pointsUsed,
                grandTotal,
                totalEarnedPoints
            };
        }

        function applyVoucher() {
            const input = document.getElementById('cart-voucher-input');
            const code = String(input?.value || '').trim().toUpperCase();
            if (!code) {
                showToast('Masukkan kode voucher terlebih dahulu.', true);
                return;
            }
            const found = vouchers.find(v => String(v.code || '').toUpperCase() === code && v.is_active !== false);
            if (!found) {
                showToast('Kode voucher tidak ditemukan atau sudah tidak aktif.', true);
                return;
            }
            if (!isOfferWithinDateRange(found)) {
                showToast('Voucher belum berlaku atau masa berlakunya sudah berakhir.', true);
                return;
            }
            const voucherLimit = found.quota ?? found.max_uses ?? found.max_usage;
            if (voucherLimit !== null && voucherLimit !== undefined && Number(found.used_count || 0) >= Number(voucherLimit)) {
                showToast('Kuota voucher ini sudah habis.', true);
                return;
            }
            appliedVoucher = found;
            saveCartState();
            updateCartUI();
            const totals = calculateCartTotals();
            if (totals.voucherWarning) {
                showToast(totals.voucherWarning, true);
            } else {
                showToast(`Voucher "${found.code}" berhasil dipasang!`);
            }
        }

        function removeVoucher() {
            appliedVoucher = null;
            const input = document.getElementById('cart-voucher-input');
            if (input) input.value = '';
            saveCartState();
            updateCartUI();
            showToast('Voucher dilepas dari keranjang.');
        }

        function toggleCartModal(open) {
            const modal = document.getElementById('cart-modal');
            if (!modal) return;
            if (open) {
                if (verifiedCustomerPhone) {
                    loadCustomerPrivateData().then(() => updateCartUI());
                }
                updateCartUI();
                modal.classList.remove('hidden');
                modal.classList.add('flex');
            } else {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }

        function updateCartUI() {
            const totalQty = cart.reduce((s, c) => s + Number(c.qty || 0), 0);
            const totals = calculateCartTotals();
            const pointsEnabled = storeSettings.points_enabled !== false;

            const headerBadge = document.getElementById('header-cart-badge');
            const catalogBadge = document.getElementById('cart-count-badge');
            const mobileQty = document.getElementById('mobile-cart-qty');
            const mobileTotal = document.getElementById('mobile-cart-total');
            if (headerBadge) headerBadge.textContent = totalQty;
            if (catalogBadge) catalogBadge.textContent = `${totalQty} Produk di Keranjang`;
            if (mobileQty) mobileQty.textContent = totalQty;
            if (mobileTotal) mobileTotal.textContent = `Rp ${totals.grandTotal.toLocaleString('id-ID')}`;

            const itemsContainer = document.getElementById('cart-items-container');
            if (itemsContainer) {
                if (cart.length === 0) {
                    itemsContainer.innerHTML = `<p class="text-center text-slate-400 py-5 bg-slate-50 rounded-2xl">Keranjang belanja Anda masih kosong.</p>`;
                } else {
                    itemsContainer.innerHTML = cart.map(c => `
                        <div class="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200/80 p-2.5 rounded-xl">
                            <div class="min-w-0 flex-1">
                                <p class="font-bold text-slate-800 truncate">${escapeHtml(c.name)}</p>
                                <p class="text-[11px] text-orange-600 font-semibold">
                                    Rp ${Number(c.price).toLocaleString('id-ID')} × ${c.qty}
                                    ${pointsEnabled && Number(c.points || 0) > 0 ? `<span class="text-amber-700 ml-1">(+${Number(c.points) * Number(c.qty)} Poin)</span>` : ''}
                                </p>
                            </div>
                            <div class="flex items-center gap-1.5 shrink-0">
                                <button type="button" onclick="updateCartQty('${escapeHtml(c.key)}', -1)" class="w-6 h-6 rounded-lg bg-white border border-slate-300 font-bold text-slate-700">-</button>
                                <span class="w-5 text-center font-extrabold">${c.qty}</span>
                                <button type="button" onclick="updateCartQty('${escapeHtml(c.key)}', 1)" class="w-6 h-6 rounded-lg bg-orange-500 text-white font-bold">+</button>
                            </div>
                        </div>
                    `).join('');
                }
            }

            const vInput = document.getElementById('cart-voucher-input');
            const removeVBtn = document.getElementById('remove-voucher-btn');
            const vFeedback = document.getElementById('voucher-feedback-msg');
            if (vInput && appliedVoucher && !vInput.value) vInput.value = appliedVoucher.code;
            if (removeVBtn) removeVBtn.classList.toggle('hidden', !appliedVoucher);
            if (vFeedback) {
                if (appliedVoucher) {
                    vFeedback.classList.remove('hidden');
                    if (totals.voucherWarning) {
                        vFeedback.textContent = `⚠️ ${totals.voucherWarning}`;
                        vFeedback.className = 'text-[11px] font-semibold text-rose-600';
                    } else {
                        vFeedback.textContent = `✅ Voucher ${appliedVoucher.code} aktif (-Rp ${totals.voucherDiscount.toLocaleString('id-ID')})`;
                        vFeedback.className = 'text-[11px] font-semibold text-emerald-700';
                    }
                } else {
                    vFeedback.classList.add('hidden');
                }
            }

            document.getElementById('cart-subtotal-display').textContent = `Rp ${totals.subtotal.toLocaleString('id-ID')}`;
            const vRow = document.getElementById('cart-voucher-row');
            if (vRow) {
                vRow.classList.toggle('hidden', totals.voucherDiscount <= 0);
                vRow.classList.toggle('flex', totals.voucherDiscount > 0);
                document.getElementById('cart-voucher-disc-display').textContent = `- Rp ${totals.voucherDiscount.toLocaleString('id-ID')}`;
            }
            const pRow = document.getElementById('cart-points-row');
            if (pRow) {
                pRow.classList.toggle('hidden', totals.pointsDiscount <= 0);
                pRow.classList.toggle('flex', totals.pointsDiscount > 0);
                document.getElementById('cart-points-disc-display').textContent = `- Rp ${totals.pointsDiscount.toLocaleString('id-ID')}`;
            }
            document.getElementById('cart-grand-total-display').textContent = `Rp ${totals.grandTotal.toLocaleString('id-ID')}`;
            const earnHint = document.getElementById('cart-earn-points-hint');
            if (earnHint) {
                const unitRp = Number(storeSettings.point_value_rupiah ?? 10);
                earnHint.textContent = (pointsEnabled && totals.totalEarnedPoints > 0)
                    ? `✨ Estimasi poin produk setelah pesanan selesai: +${totals.totalEarnedPoints} Poin (= Rp ${(totals.totalEarnedPoints * unitRp).toLocaleString('id-ID')})`
                    : '';
            }
            updateCustomerPointsBadge();
        }

        async function submitOrder() {
            if (blockPreviewWrite('Pengiriman pesanan')) return;
            if (!sbClient) {
                showToast('Koneksi database belum tersedia. Muat ulang halaman.', true);
                return;
            }
            if (cart.length === 0) {
                showToast('Keranjang masih kosong!', true);
                return;
            }

            const name = document.getElementById('order-name')?.value.trim();
            const phone = normalizeIdPhone(document.getElementById('order-phone')?.value || '');
            const address = document.getElementById('order-address')?.value.trim();
            const payment = document.getElementById('order-payment')?.value || 'COD / Bayar di Tempat';
            const note = document.getElementById('order-note')?.value.trim() || '';

            if (!name || phone.length < 10 || !address) {
                showToast('Lengkapi Nama, No. WhatsApp (min. 10 digit), dan Alamat pengiriman.', true);
                return;
            }

            const totals = calculateCartTotals();
            if (appliedVoucher && totals.voucherWarning) {
                showToast(totals.voucherWarning, true);
                return;
            }

            const btn = document.getElementById('submit-order-btn');
            if (btn) {
                btn.disabled = true;
                btn.textContent = 'Memproses Pesanan...';
            }

            let waWindow = null;
            try {
                waWindow = window.open('about:blank', '_blank');
            } catch (_) {}

            try {
                const requestFingerprint = JSON.stringify({
                    name,
                    phone,
                    address,
                    payment,
                    note,
                    voucher: appliedVoucher?.code || null,
                    pointsUsed: totals.pointsUsed,
                    items: cart.map(item => ({
                        key: item.key,
                        type: item.type,
                        productId: item.productId || null,
                        bundleId: item.bundleId || null,
                        tebusId: item.tebusId || null,
                        qty: Number(item.qty || 1)
                    }))
                });
                const pendingKey = 'am_pending_order_request_v1';
                let pendingRequest = null;
                try { pendingRequest = JSON.parse(localStorage.getItem(pendingKey) || 'null'); } catch (_) {}
                const makeUuid = () => {
                    if (window.crypto && typeof window.crypto.randomUUID === 'function') return window.crypto.randomUUID();
                    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, ch => {
                        const r = Math.random() * 16 | 0;
                        return (ch === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
                    });
                };
                if (!pendingRequest || pendingRequest.fingerprint !== requestFingerprint || !pendingRequest.requestId || !pendingRequest.orderCode) {
                    const requestId = makeUuid();
                    pendingRequest = {
                        requestId,
                        orderCode: `AM-${Date.now().toString().slice(-6)}-${requestId.slice(0, 4).toUpperCase()}`,
                        fingerprint: requestFingerprint
                    };
                    try { localStorage.setItem(pendingKey, JSON.stringify(pendingRequest)); } catch (_) {}
                }
                const requestId = pendingRequest.requestId;
                const orderCode = pendingRequest.orderCode;
                const itemsSummary = cart.map(item => `${item.name} (${item.qty}x)`).join(', ');
                const orderPayload = {
                    request_id: requestId,
                    order_code: orderCode,
                    customer_name: name,
                    customer_phone: phone,
                    customer_address: address,
                    items_summary: itemsSummary,
                    items_json: cart,
                    subtotal: totals.subtotal,
                    discount_amount: totals.voucherDiscount + totals.pointsDiscount,
                    voucher_code: appliedVoucher ? appliedVoucher.code : null,
                    points_used: totals.pointsUsed,
                    points_earned: totals.totalEarnedPoints,
                    total_amount: totals.grandTotal,
                    payment_method: payment,
                    note
                };

                if (totals.pointsUsed > 0) {
                    const normalizedCheckoutPhone = normalizeIdPhone(phone);
                    if (!verifiedCustomerPhone || normalizedCheckoutPhone !== verifiedCustomerPhone || !customerAuthClient) {
                        throw new Error('Verifikasi WhatsApp dengan OTP untuk nomor pesanan ini sebelum menggunakan poin.');
                    }
                }
                const checkoutClient = totals.pointsUsed > 0 ? customerAuthClient : sbClient;
                const { data: submitResult, error } = await checkoutClient.rpc('submit_order_safe', { p_order: orderPayload });
                if (error) throw error;
                if (submitResult && submitResult.ok === false) {
                    throw new Error(submitResult.message || 'Pesanan tidak dapat diproses.');
                }

                const waText = [
                    `Assalamu'alaikum *${storeSettings.store_name || 'ArrahmahMart'}*, saya ingin memesan:`,
                    `Kode Order: *#${orderCode}*`,
                    `Nama: *${name}*`,
                    `No. WA: ${phone}`,
                    `Alamat: ${address}`,
                    '',
                    '*Daftar Belanja:*',
                    ...cart.map(item => `- ${item.name} (${item.qty}x) = Rp ${(Number(item.price || 0) * Number(item.qty || 1)).toLocaleString('id-ID')}`),
                    '',
                    `Total Bayar: *Rp ${totals.grandTotal.toLocaleString('id-ID')}*`,
                    `Pembayaran: ${payment}`,
                    note ? `Catatan: ${note}` : ''
                ].filter(Boolean).join('\n');

                // Guest checkout never establishes customer identity.
                if (verifiedCustomerPhone && verifiedCustomerPhone !== normalizeIdPhone(phone)) {
                    verifiedCustomerPhone = '';
                    currentCustomerPoints = 0;
                    customerPrivateOrders = [];
                    updateCustomerPointsBadge();
                    renderCustomerMyOrders();
                }
                try { localStorage.removeItem('am_pending_order_request_v1'); } catch (_) {}
                cart = [];
                appliedVoucher = null;
                const usePtsCb = document.getElementById('use-points-checkbox');
                if (usePtsCb) usePtsCb.checked = false;
                saveCartState();
                updateCartUI();
                toggleCartModal(false);
                await syncFromCloud(false);

                const noticeBox = document.getElementById('customer-order-notice');
                if (noticeBox) {
                    noticeBox.innerHTML = `
                        <p class="font-extrabold">✅ Pesanan #${escapeHtml(orderCode)} Berhasil Dicatat!</p>
                        <p>Anda dapat memantau status pesanan kapan saja melalui tombol <strong>Pesanan Saya</strong>.</p>
                    `;
                    noticeBox.classList.remove('hidden');
                }

                const adminWa = normalizeIdPhone(storeSettings.admin_wa || '6281234567890');
                const waUrl = `https://wa.me/${adminWa}?text=${encodeURIComponent(waText)}`;
                if (waWindow && !waWindow.closed) {
                    waWindow.location.href = waUrl;
                } else {
                    showToast('Pesanan tersimpan. Jika WhatsApp tidak terbuka, hubungi admin melalui tombol WA Admin.');
                }
            } catch (err) {
                if (waWindow && !waWindow.closed) waWindow.close();
                console.error('Submit order error:', err);
                showToast('Gagal mengirim pesanan: ' + (err.message || 'Coba lagi'), true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = '✅ Kirim Pesanan ke Toko & WhatsApp';
                }
            }
        }
