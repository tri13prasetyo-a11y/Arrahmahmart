/* Customer phone session, points and order-history UI.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= SESI & RIWAYAT PESANAN CUSTOMER =================
        let pendingCustomerPhoneOtp = '';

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
                if (!verifiedCustomerPhone || ptsNum <= 0) {
                    usePtsCb.checked = false;
                    usePtsCb.disabled = true;
                } else {
                    usePtsCb.disabled = false;
                }
            }
        }

        async function restoreCustomerSession() {
            // A phone typed into a form or stored in localStorage is not proof
            // of identity. Only a Supabase Auth phone with phone_confirmed_at
            // can unlock private customer history and points.
            try {
                localStorage.removeItem('am_customer_phone_v3');
                if (!customerAuthClient || IS_PREVIEW_MODE) throw new Error('Customer auth unavailable');
                const { data: { user }, error } = await customerAuthClient.auth.getUser();
                if (error) throw error;

                if (user?.phone && user.phone_confirmed_at) {
                    verifiedCustomerPhone = normalizeIdPhone(user.phone);
                    const phoneInput = document.getElementById('order-phone');
                    if (phoneInput && !phoneInput.value) phoneInput.value = verifiedCustomerPhone;
                    await loadCustomerPrivateData();
                } else {
                    verifiedCustomerPhone = '';
                    currentCustomerPoints = 0;
                    customerPrivateOrders = [];
                    updateCustomerPointsBadge();
                    renderCustomerMyOrders();
                }
            } catch (error) {
                verifiedCustomerPhone = '';
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
            }
            updateCustomerAccountLogoutButton();
            updateCartUI();
        }

        async function loadCustomerPrivateData() {
            updateCustomerAccountLogoutButton();
            if (IS_PREVIEW_MODE || !sbClient || !verifiedCustomerPhone) {
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
                return;
            }

            try {
                const { data: { user }, error: userError } = await customerAuthClient.auth.getUser();
                if (userError || !user?.phone_confirmed_at || normalizeIdPhone(user.phone) !== verifiedCustomerPhone) {
                    verifiedCustomerPhone = '';
                    currentCustomerPoints = 0;
                    customerPrivateOrders = [];
                    updateCustomerPointsBadge();
                    renderCustomerMyOrders();
                    return;
                }

                const [ordersRes, infoRes] = await Promise.all([
                    customerAuthClient.rpc('get_my_customer_orders'),
                    customerAuthClient.rpc('get_my_customer_info')
                ]);

                if (ordersRes.error) throw ordersRes.error;
                if (infoRes.error) throw infoRes.error;

                customerPrivateOrders = Array.isArray(ordersRes.data) ? ordersRes.data : [];
                currentCustomerPoints = Number(infoRes.data?.points || 0);

                const nameInput = document.getElementById('order-name');
                const addrInput = document.getElementById('order-address');
                if (nameInput && !nameInput.value && infoRes.data?.name) nameInput.value = infoRes.data.name;
                if (addrInput && !addrInput.value && infoRes.data?.address) addrInput.value = infoRes.data.address;

                updateCustomerPointsBadge();
                renderCustomerMyOrders();
            } catch (error) {
                console.warn('Gagal memuat data customer terverifikasi:', error);
                currentCustomerPoints = 0;
                customerPrivateOrders = [];
                updateCustomerPointsBadge();
                renderCustomerMyOrders();
                showToast('Riwayat dan poin belum dapat dimuat. Silakan verifikasi ulang nomor WhatsApp.', true);
            }
        }

        async function logoutCustomerSession() {
            if (!verifiedCustomerPhone || !customerAuthClient) return;
            if (!confirm('Keluar dari akun pelanggan pada perangkat ini?')) return;
            try {
                await customerAuthClient.auth.signOut({ scope: 'local' });
            } catch (error) {
                console.warn('Customer sign-out warning:', error);
            }
            verifiedCustomerPhone = '';
            currentCustomerPoints = 0;
            customerPrivateOrders = [];
            pendingCustomerPhoneOtp = '';
            const phoneInput = document.getElementById('order-phone');
            if (phoneInput) phoneInput.value = '';
            const pointsCheckbox = document.getElementById('use-points-checkbox');
            if (pointsCheckbox) pointsCheckbox.checked = false;
            updateCustomerAccountLogoutButton();
            updateCustomerPointsBadge();
            renderCustomerMyOrders();
            updateCartUI();
            showToast('Anda telah keluar dari akun pelanggan pada perangkat ini.');
        }

        async function sendCustomerOtp() {
            if (verifiedCustomerPhone) {
                await loadCustomerPrivateData();
                updateCartUI();
                showToast('Akun pelanggan sudah terverifikasi.');
                return;
            }
            const orderPhone = document.getElementById('order-phone')?.value || '';
            openCustomerPhoneModal();
            const modalPhone = document.getElementById('modal-customer-phone-input');
            if (modalPhone && orderPhone) modalPhone.value = orderPhone;
        }

        function openCustomerPhoneModal() {
            const modal = document.getElementById('customer-phone-modal');
            const inp = document.getElementById('modal-customer-phone-input');
            if (!modal || !inp) return;
            inp.value = verifiedCustomerPhone || document.getElementById('order-phone')?.value || '';
            document.getElementById('customer-otp-step')?.classList.add('hidden');
            const sendBtn = document.getElementById('customer-otp-send-btn');
            if (sendBtn) sendBtn.classList.remove('hidden');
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
            if (IS_PREVIEW_MODE || !customerAuthClient) {
                showToast('Verifikasi pelanggan tersedia pada aplikasi utama setelah OTP dikonfigurasi.', true);
                return;
            }

            const raw = document.getElementById('modal-customer-phone-input')?.value || '';
            const clean = normalizeIdPhone(raw);
            if (clean.length < 10 || clean.length > 15) {
                showToast('Masukkan nomor WhatsApp yang valid.', true);
                return;
            }

            const sendBtn = document.getElementById('customer-otp-send-btn');
            if (sendBtn) {
                sendBtn.disabled = true;
                sendBtn.textContent = 'Mengirim kode...';
            }

            try {
                // WhatsApp delivery is supported by Supabase Phone Auth with
                // Twilio or Twilio Verify configured in Auth > Providers.
                const { error } = await customerAuthClient.auth.signInWithOtp({
                    phone: '+' + clean,
                    options: { channel: 'whatsapp' }
                });
                if (error) throw error;

                pendingCustomerPhoneOtp = clean;
                document.getElementById('customer-otp-step')?.classList.remove('hidden');
                if (sendBtn) {
                    sendBtn.classList.add('hidden');
                    sendBtn.disabled = false;
                    sendBtn.textContent = 'Kirim kode OTP';
                }
                showToast('Kode verifikasi dikirim melalui WhatsApp. Periksa pesan Anda.');
                document.getElementById('customer-otp-code')?.focus();
            } catch (error) {
                console.error('Customer OTP send error:', error);
                showToast('OTP belum dapat dikirim. Pastikan Phone Auth dan provider WhatsApp Twilio sudah diatur di Supabase.', true);
                if (sendBtn) {
                    sendBtn.disabled = false;
                    sendBtn.textContent = 'Kirim ulang kode';
                    sendBtn.classList.remove('hidden');
                }
            }
        }

        async function verifyCustomerOtp() {
            const code = String(document.getElementById('customer-otp-code')?.value || '').replace(/\D/g, '');
            if (!pendingCustomerPhoneOtp || code.length !== 6) {
                showToast('Masukkan kode OTP 6 digit yang dikirim ke WhatsApp Anda.', true);
                return;
            }

            const verifyBtn = document.getElementById('customer-otp-verify-btn');
            if (verifyBtn) {
                verifyBtn.disabled = true;
                verifyBtn.textContent = 'Memverifikasi...';
            }

            try {
                const { data, error } = await customerAuthClient.auth.verifyOtp({
                    phone: '+' + pendingCustomerPhoneOtp,
                    token: code,
                    type: 'sms'
                });
                if (error) throw error;

                const user = data.user;
                if (!user?.phone_confirmed_at || normalizeIdPhone(user.phone) !== pendingCustomerPhoneOtp) {
                    throw new Error('Nomor belum terverifikasi. Silakan ulangi proses OTP.');
                }

                const previousPhone = verifiedCustomerPhone;
                verifiedCustomerPhone = pendingCustomerPhoneOtp;
                updateCustomerAccountLogoutButton();
                pendingCustomerPhoneOtp = '';
                const phoneInput = document.getElementById('order-phone');
                if (phoneInput) phoneInput.value = verifiedCustomerPhone;

                if (previousPhone && previousPhone !== verifiedCustomerPhone) {
                    const checkbox = document.getElementById('use-points-checkbox');
                    if (checkbox) checkbox.checked = false;
                    const nameInput = document.getElementById('order-name');
                    const addressInput = document.getElementById('order-address');
                    if (nameInput) nameInput.value = '';
                    if (addressInput) addressInput.value = '';
                }

                const otpInput = document.getElementById('customer-otp-code');
                if (otpInput) otpInput.value = '';
                closeCustomerPhoneModal();
                await loadCustomerPrivateData();
                updateCartUI();
                showToast('Nomor WhatsApp berhasil diverifikasi. Poin dan riwayat pesanan sekarang aman di akun Anda.');
            } catch (error) {
                console.error('Customer OTP verify error:', error);
                showToast('Kode OTP salah atau kedaluwarsa. Silakan coba lagi.', true);
            } finally {
                if (verifyBtn) {
                    verifyBtn.disabled = false;
                    verifyBtn.textContent = 'Verifikasi nomor';
                }
            }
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
