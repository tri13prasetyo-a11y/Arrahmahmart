/* Customer phone session, points and order-history UI.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= SESI & RIWAYAT PESANAN CUSTOMER =================
        function scrollToAdminPromoSection(sectionId) {
            const el = document.getElementById(sectionId);
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }

        function updateCustomerPointsBadge() {
            const ptsEl = document.getElementById('cust-points-display');
            const ptsRpEl = document.getElementById('cust-points-rupiah-display');
            const phoneEl = document.getElementById('cust-phone-display');
            const modalPts = document.getElementById('modal-cust-points');
            const modalVal = document.getElementById('modal-points-value');
            const myOrdersLabel = document.getElementById('my-orders-phone-label');
            const usePtsCb = document.getElementById('use-points-checkbox');

            const unitRp = Number(storeSettings.point_value_rupiah ?? 10);
            const ptsNum = Number(currentCustomerPoints || 0);
            const pointRupiah = ptsNum * unitRp;

            if (ptsEl) ptsEl.textContent = `${ptsNum.toLocaleString('id-ID')} Poin`;
            if (ptsRpEl) ptsRpEl.textContent = `(= Rp ${pointRupiah.toLocaleString('id-ID')})`;
            if (phoneEl) phoneEl.textContent = verifiedCustomerPhone || 'Belum Terdaftar';
            if (modalPts) modalPts.textContent = ptsNum.toLocaleString('id-ID');
            if (modalVal) modalVal.textContent = `Rp ${pointRupiah.toLocaleString('id-ID')}`;
            if (myOrdersLabel) myOrdersLabel.textContent = verifiedCustomerPhone || '-';

            if (usePtsCb) {
                if (ptsNum <= 0) {
                    usePtsCb.checked = false;
                    usePtsCb.disabled = true;
                } else {
                    usePtsCb.disabled = false;
                }
            }
        }

        async function restoreCustomerSession() {
            const savedPhone = localStorage.getItem(CUSTOMER_PHONE_KEY);
            if (savedPhone) {
                verifiedCustomerPhone = savedPhone;
                const phoneInput = document.getElementById('order-phone');
                if (phoneInput && !phoneInput.value) phoneInput.value = savedPhone;
            }
            if (verifiedCustomerPhone) {
                await loadCustomerPrivateData();
            } else {
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
            }
            updateCustomerPointsBadge();
            updateCartUI();
        }

        async function loadCustomerPrivateData() {
            if (IS_PREVIEW_MODE) {
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
                return;
            }
            if (!sbClient || !verifiedCustomerPhone) {
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
                return;
            }
            try {
                const [ordersRes, infoRes] = await Promise.all([
                    sbClient.rpc('get_customer_orders_by_phone', { p_phone: verifiedCustomerPhone }),
                    sbClient.rpc('get_customer_info_by_phone', { p_phone: verifiedCustomerPhone })
                ]);
                customerPrivateOrders = (!ordersRes.error && Array.isArray(ordersRes.data)) ? ordersRes.data : [];
                if (!infoRes.error && infoRes.data) {
                    currentCustomerPoints = Number(infoRes.data.points || 0);
                    const nameInput = document.getElementById('order-name');
                    const addrInput = document.getElementById('order-address');
                    if (nameInput && !nameInput.value && infoRes.data.name) nameInput.value = infoRes.data.name;
                    if (addrInput && !addrInput.value && infoRes.data.address) addrInput.value = infoRes.data.address;
                } else {
                    currentCustomerPoints = 0;
                }
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
            } catch (e) {
                console.warn('Gagal memuat data customer:', e);
            }
        }

        async function sendCustomerOtp() {
            const rawPhone = document.getElementById('order-phone')?.value || '';
            const cleanPhone = normalizeIdPhone(rawPhone);
            if (cleanPhone.length < 10) {
                showToast('Masukkan nomor WhatsApp yang valid (min. 10 digit).', true);
                return;
            }
            const isDifferentPhone = verifiedCustomerPhone && verifiedCustomerPhone !== cleanPhone;
            verifiedCustomerPhone = cleanPhone;
            localStorage.setItem(CUSTOMER_PHONE_KEY, cleanPhone);
            if (isDifferentPhone) {
                const cb = document.getElementById('use-points-checkbox');
                if (cb) cb.checked = false;
            }
            await loadCustomerPrivateData();
            updateCartUI();
            const unitRp = Number(storeSettings.point_value_rupiah ?? 10);
            showToast(`Saldo poin dimuat: ${currentCustomerPoints} Poin (= Rp ${(currentCustomerPoints * unitRp).toLocaleString('id-ID')})`);
        }

        function openCustomerPhoneModal() {
            const modal = document.getElementById('customer-phone-modal');
            const inp = document.getElementById('modal-customer-phone-input');
            if (!modal || !inp) return;
            inp.value = verifiedCustomerPhone || '';
            modal.classList.remove('hidden');
            modal.classList.add('flex');
            setTimeout(() => inp.focus(), 50);
        }

        function closeCustomerPhoneModal() {
            const modal = document.getElementById('customer-phone-modal');
            if (!modal) return;
            modal.classList.add('hidden');
            modal.classList.remove('flex');
        }

        async function submitCustomerPhoneModal() {
            const raw = document.getElementById('modal-customer-phone-input')?.value || '';
            const clean = normalizeIdPhone(raw);
            if (clean.length < 10) {
                showToast('Nomor WhatsApp minimal 10 digit.', true);
                return;
            }
            const isDifferentPhone = verifiedCustomerPhone && verifiedCustomerPhone !== clean;
            verifiedCustomerPhone = clean;
            localStorage.setItem(CUSTOMER_PHONE_KEY, clean);

            const phoneInput = document.getElementById('order-phone');
            if (phoneInput) phoneInput.value = clean;
            if (isDifferentPhone) {
                const cb = document.getElementById('use-points-checkbox');
                if (cb) cb.checked = false;
                const nameInput = document.getElementById('order-name');
                const addrInput = document.getElementById('order-address');
                if (nameInput) nameInput.value = '';
                if (addrInput) addrInput.value = '';
            }

            closeCustomerPhoneModal();
            await loadCustomerPrivateData();
            updateCartUI();
            showToast('Nomor WhatsApp tersimpan! Saldo poin & rupiah diperbarui.');
        }

        function toggleMyOrdersPanel() {
            const panel = document.getElementById('customer-my-orders-panel');
            if (!panel) return;
            if (!verifiedCustomerPhone) {
                openCustomerPhoneModal();
                return;
            }
            panel.classList.toggle('hidden');
            if (!panel.classList.contains('hidden')) {
                loadCustomerPrivateData();
            }
        }

        function renderCustomerMyOrders() {
            const listEl = document.getElementById('customer-my-orders-list');
            if (!listEl) return;
            if (!customerPrivateOrders || customerPrivateOrders.length === 0) {
                listEl.innerHTML = `<p class="text-slate-500 text-center py-3">Belum ada riwayat pesanan untuk nomor <strong>${escapeHtml(verifiedCustomerPhone || '-')}</strong>.</p>`;
                return;
            }
            listEl.innerHTML = customerPrivateOrders.map(o => {
                const statusColor = o.status === 'Selesai' ? 'bg-emerald-100 text-emerald-800'
                    : o.status === 'Dibatalkan' ? 'bg-rose-100 text-rose-800'
                    : 'bg-amber-100 text-amber-800';
                return `
                    <div class="border border-slate-200 rounded-xl p-2.5 bg-slate-50/70 space-y-1">
                        <div class="flex items-center justify-between gap-2">
                            <span class="font-extrabold text-slate-800">#${escapeHtml(String(o.order_code || o.id))}</span>
                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${statusColor}">${escapeHtml(o.status || 'Menunggu Konfirmasi')}</span>
                        </div>
                        <p class="text-[11px] text-slate-600">${escapeHtml(o.items_summary || '-')}</p>
                        <div class="flex justify-between items-center text-[11px] pt-1 border-t border-slate-200/70">
                            <span class="text-slate-500">${escapeHtml(o.payment_status || 'Belum Lunas')} ${Number(o.points_earned || 0) > 0 ? `• +${o.points_earned} Poin` : ''}</span>
                            <span class="font-extrabold text-orange-600">Rp ${Number(o.total_amount || 0).toLocaleString('id-ID')}</span>
                        </div>
                    </div>
                `;
            }).join('');
        }
