/* Routing, Supabase Auth and admin authorization.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= ROUTING & AUTH ADMIN =================
        async function ensureAdminModules() {
            const modules = [
                '/assets/js/21-admin-dashboard-orders.js',
                '/assets/js/22-admin-products.js',
                '/assets/js/23-admin-promotions.js',
                '/assets/js/24-admin-customers-reports-settings.js',
                '/assets/js/25-admin-finance.js',
                '/assets/js/26-admin-security.js',
                '/assets/js/27-admin-staff.js'
            ];
            for (const src of modules) {
                await loadScriptOnce(src);
            }
        }

        async function enterPreviewAdminDemo() {
            if (!IS_PREVIEW_MODE) return;
            await ensureAdminModules();

            const custView = document.getElementById('view-customer');
            const adminView = document.getElementById('view-admin');
            const loginBox = document.getElementById('admin-login-box');
            const dashBox = document.getElementById('admin-dashboard-box');
            const mobileBar = document.getElementById('mobile-bottom-cart-bar');

            if (custView) custView.classList.add('hidden');
            if (adminView) adminView.classList.remove('hidden');
            if (mobileBar) mobileBar.classList.add('hidden');
            if (loginBox) loginBox.classList.add('hidden');
            if (dashBox) {
                dashBox.classList.remove('hidden');
                dashBox.classList.add('grid');
            }

            isAdminLoggedIn = false;
            document.querySelectorAll('[data-permission="security.read"],[data-permission="staff.manage"]').forEach(el => el.classList.add('hidden'));

            let banner = document.getElementById('admin-preview-demo-banner');
            if (!banner && adminView) {
                banner = document.createElement('div');
                banner.id = 'admin-preview-demo-banner';
                banner.className = 'mb-3 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 flex flex-wrap items-center justify-between gap-2';
                banner.innerHTML = '<div><strong>Mode demo admin — data contoh</strong><p class="mt-0.5">Dashboard ini hanya untuk memeriksa tampilan. Tidak membaca data pelanggan/pesanan pribadi dan semua penyimpanan dinonaktifkan.</p></div><button type="button" onclick="window.location.hash=\'#customer\'" class="rounded-xl bg-white px-3 py-2 font-bold text-sky-800 border border-sky-200">Kembali ke toko</button>';
                adminView.insertBefore(banner, adminView.firstChild);
            }

            // Load only public catalogue views. Do not set isAdminLoggedIn to true:
            // that would allow the preview to query private production tables.
            await syncFromCloud(false);

            const sampleProducts = products.filter(p => Number(p.stock || 0) > 0).slice(0, 4);
            products = products.map(p => ({ ...p, hpp: 0 }));
            vouchers = vouchers.map(v => ({
                ...v,
                discount_type: v.discount_type || 'nominal',
                discount_value: Number(v.discount_value ?? v.discount_amount ?? 0),
                quota: v.quota ?? v.max_uses ?? null,
                is_active: v.is_active !== false
            }));
            tebusMurahList = tebusMurahList.map(tm => ({
                ...tm,
                max_qty: Number(tm.max_qty || 1),
                allow_multiple: tm.allow_multiple !== false,
                is_active: tm.is_active !== false
            }));

            if (sampleProducts.length >= 2) {
                const first = sampleProducts[0];
                const second = sampleProducts[1];
                bundles = [{
                    id: 'DEMO-BUNDLE-01',
                    name: 'Paket Hemat Contoh',
                    theme: 'Paket Bundling',
                    bundle_price: Math.round((Number(first.price || 0) + Number(second.price || 0)) * 0.9),
                    original_price: Number(first.price || 0) + Number(second.price || 0),
                    image_url: first.image_url || '',
                    is_active: true,
                    items: [
                        { product_id: first.id, name: first.name, price: Number(first.price || 0), qty: 1, points: Number(first.points || 0) },
                        { product_id: second.id, name: second.name, price: Number(second.price || 0), qty: 1, points: Number(second.points || 0) }
                    ]
                }];
            }

            const demoProduct = sampleProducts[0] || products[0] || { id: 0, name: 'Produk Contoh', price: 10000, hpp: 0, points: 0 };
            const today = new Date().toISOString();
            orders = [
                {
                    id: 'DEMO-ORDER-001',
                    order_code: 'DEMO-001',
                    customer_name: 'Pelanggan Contoh',
                    customer_phone: '6280000000001',
                    customer_address: 'Alamat contoh — data simulasi',
                    items_summary: `${demoProduct.name} (2x)`,
                    items_json: [{ type: 'product', productId: demoProduct.id, name: demoProduct.name, price: Number(demoProduct.price || 0), qty: 2 }],
                    subtotal: Number(demoProduct.price || 0) * 2,
                    total_amount: Number(demoProduct.price || 0) * 2,
                    payment_status: 'Lunas',
                    status: 'Selesai',
                    points_earned: Number(demoProduct.points || 0) * 2,
                    created_at: today
                },
                {
                    id: 'DEMO-ORDER-002',
                    order_code: 'DEMO-002',
                    customer_name: 'Pelanggan Simulasi',
                    customer_phone: '6280000000002',
                    customer_address: 'Alamat contoh — data simulasi',
                    items_summary: `${demoProduct.name} (1x)`,
                    items_json: [{ type: 'product', productId: demoProduct.id, name: demoProduct.name, price: Number(demoProduct.price || 0), qty: 1 }],
                    subtotal: Number(demoProduct.price || 0),
                    total_amount: Number(demoProduct.price || 0),
                    payment_status: 'Belum Lunas',
                    status: 'Menunggu Konfirmasi',
                    points_earned: Number(demoProduct.points || 0),
                    created_at: today
                }
            ];
            customersList = [
                { phone: '6280000000001', name: 'Pelanggan Contoh', address: 'Alamat contoh', points: 120, total_spend: 150000 },
                { phone: '6280000000002', name: 'Pelanggan Simulasi', address: 'Alamat contoh', points: 45, total_spend: 65000 }
            ];
            productRequests = [
                { id: 'DEMO-REQUEST-001', product_name: 'Produk request contoh', customer_name: 'Pelanggan Contoh', customer_phone: '6280000000001', status: 'Menunggu', created_at: today }
            ];

            if (typeof window.Chart === 'undefined') {
                try { await ensureChartLibrary(); }
                catch (error) { console.warn('Grafik demo tidak dimuat:', error); }
            }

            renderOverviewDashboard();
            renderAdminOrders();
            renderAdminProducts();
            renderAdminPromos();
            renderAdminCustomers();
            renderAdminRequests();
            renderAdminReports();
            showToast('Mode demo admin aktif. Data tidak disimpan.');
        }

        function handleRouteChange() {
            const hash = window.location.hash || '#customer';
            const custView = document.getElementById('view-customer');
            const adminView = document.getElementById('view-admin');
            const mobileBar = document.getElementById('mobile-bottom-cart-bar');

            const inviteSetup = new URLSearchParams(window.location.search).get('invite') === '1';
            if (!IS_PREVIEW_MODE && inviteSetup) {
                if (custView) custView.classList.add('hidden');
                if (adminView) adminView.classList.remove('hidden');
                if (mobileBar) mobileBar.classList.add('hidden');
                ensureAdminModules()
                    .then(() => checkAdminAuthState())
                    .catch(error => {
                        console.error('Staff invitation setup failed:', error);
                        showToast('Halaman aktivasi akun belum dapat dimuat. Coba buka kembali tautan undangan.', true);
                    });
                return;
            }

            if (IS_PREVIEW_MODE && hash === '#admin-preview') {
                enterPreviewAdminDemo();
                return;
            }
            if (IS_PREVIEW_MODE && hash.startsWith('#admin')) {
                showToast('Panel admin produksi hanya tersedia pada website utama. Gunakan tautan demo admin untuk memeriksa tampilannya.', true);
                window.location.hash = '#customer';
                return;
            }

            if (hash.startsWith('#admin')) {
                if (custView) custView.classList.add('hidden');
                if (adminView) adminView.classList.remove('hidden');
                if (mobileBar) mobileBar.classList.add('hidden');
                ensureAdminModules()
                    .then(() => checkAdminAuthState())
                    .catch(error => {
                        console.error('Admin modules failed to load:', error);
                        showToast('Panel admin belum dapat dimuat. Periksa koneksi lalu coba lagi.', true);
                    });
            } else {
                document.body.classList.remove('preview-admin-demo');
                if (custView) custView.classList.remove('hidden');
                if (adminView) adminView.classList.add('hidden');
                if (mobileBar) mobileBar.classList.remove('hidden');
            }
        }

        function getDefaultAdminTab() {
            if (hasStaffPermission('finance.read')) return 'overview';
            if (hasStaffPermission('orders.read')) return 'orders';
            if (hasStaffPermission('catalog.read')) return 'products';
            if (hasStaffPermission('requests.manage')) return 'requests';
            return 'security';
        }

        function applyStaffPermissionsToUI() {
            document.querySelectorAll('[data-permission]').forEach(element => {
                const permission = element.getAttribute('data-permission');
                const allowed = permission === 'security.read'
                    ? Boolean(isAdminLoggedIn)
                    : hasStaffPermission(permission);
                element.classList.toggle('hidden', !allowed);
            });

            const roleLabel = document.getElementById('admin-logged-role');
            const roleNames = { owner: 'OWNER', manager: 'MANAJER', staff: 'STAF' };
            if (roleLabel) {
                roleLabel.textContent = currentStaffRole
                    ? `${roleNames[currentStaffRole] || currentStaffRole.toUpperCase()} • ${currentAdminAal === 'aal2' ? 'MFA AKTIF' : 'MFA BELUM AKTIF'}`
                    : 'Akun belum terdaftar';
            }
        }

        async function checkAdminAuthState() {
            if (!sbClient || IS_PREVIEW_MODE) return;
            const { data: sessionData, error: sessionError } = await sbClient.auth.getSession();
            const user = !sessionError ? sessionData?.session?.user : null;
            const loginBox = document.getElementById('admin-login-box');
            const dashBox = document.getElementById('admin-dashboard-box');
            let adminAllowed = false;

            currentStaffProfile = null;
            currentStaffRole = null;
            currentStaffPermissions = new Set();
            currentAdminAal = 'aal1';

            if (user) {
                const isInviteSetup = new URLSearchParams(window.location.search).get('invite') === '1';
                if (isInviteSetup) {
                    if (loginBox) loginBox.classList.remove('hidden');
                    if (dashBox) {
                        dashBox.classList.add('hidden');
                        dashBox.classList.remove('grid');
                    }
                    const invitePanel = document.getElementById('admin-invite-password-panel');
                    if (invitePanel) {
                        invitePanel.classList.remove('hidden');
                        loginBox?.querySelectorAll('input,button').forEach(element => {
                            if (!invitePanel.contains(element)) element.classList.add('hidden');
                        });
                    }
                    return;
                }

                const [adminResult, profileResult] = await Promise.all([
                    sbClient.rpc('is_admin'),
                    sbClient.from('admin_users')
                        .select('user_id,role,display_name,is_active')
                        .eq('user_id', user.id)
                        .maybeSingle()
                ]);

                adminAllowed = !adminResult.error
                    && adminResult.data === true
                    && !profileResult.error
                    && Boolean(profileResult.data?.is_active);

                if (adminAllowed) {
                    currentStaffProfile = profileResult.data;
                    currentStaffRole = profileResult.data.role;
                    currentStaffPermissions = new Set(STAFF_ROLE_PERMISSIONS[currentStaffRole] || []);
                }
            }

            isAdminLoggedIn = adminAllowed;
            if (adminAllowed) {
                if (loginBox) loginBox.classList.add('hidden');
                if (dashBox) {
                    dashBox.classList.remove('hidden');
                    dashBox.classList.add('grid');
                }

                const emailLabel = document.getElementById('admin-logged-email');
                if (emailLabel) emailLabel.textContent = currentStaffProfile.display_name || user.email || user.phone || 'Admin';

                if (typeof refreshAdminSecurityState === 'function') {
                    await refreshAdminSecurityState();
                }
                applyStaffPermissionsToUI();

                let mfaChallengePending = false;
                if (typeof beginAdminMfaChallenge === 'function') {
                    mfaChallengePending = await beginAdminMfaChallenge();
                }

                await syncFromCloud(false);
                switchAdminTab(mfaChallengePending || currentAdminAal !== 'aal2' ? 'security' : getDefaultAdminTab());
            } else {
                if (loginBox) loginBox.classList.remove('hidden');
                if (dashBox) {
                    dashBox.classList.add('hidden');
                    dashBox.classList.remove('grid');
                }
                applyStaffPermissionsToUI();
                if (user) showToast('Akun ini belum terdaftar sebagai staf aktif ArrahmahMart.', true);
            }
        }

        async function handleAdminLogin(e) {
            e.preventDefault();
            const email = document.getElementById('admin-email-input')?.value.trim();
            const password = document.getElementById('admin-pass-input')?.value;
            const btn = document.getElementById('admin-login-btn');
            if (btn) {
                btn.disabled = true;
                btn.textContent = 'Memeriksa Akun...';
            }
            try {
                const { error } = await sbClient.auth.signInWithPassword({ email, password });
                if (error) throw error;
                showToast('Berhasil masuk ke Panel Admin!');
                await checkAdminAuthState();
            } catch (err) {
                showToast('Login gagal: ' + (err.message || 'Periksa email/password'), true);
            } finally {
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = 'Masuk ke Dashboard Admin';
                }
            }
        }

        async function handleAdminLogout() {
            if (sbClient) await sbClient.auth.signOut();
            isAdminLoggedIn = false;
            showToast('Anda telah keluar dari Panel Admin.');
            checkAdminAuthState();
        }

        function switchAdminTab(tabName) {
            if (!isAdminLoggedIn) return;
            const panel = document.getElementById(`admin-tab-${tabName}`);
            const permission = panel?.getAttribute('data-permission') || 'security.read';
            const allowed = permission === 'security.read' || hasStaffPermission(permission);
            if (!allowed) {
                showToast('Akun Anda tidak memiliki izin untuk membuka menu tersebut. Aktifkan MFA jika diminta.', true);
                tabName = getDefaultAdminTab();
            }

            document.querySelectorAll('.admin-tab-panel').forEach(item => item.classList.add('hidden'));
            const activePanel = document.getElementById(`admin-tab-${tabName}`);
            if (activePanel) activePanel.classList.remove('hidden');

            document.querySelectorAll('.admin-nav-btn').forEach(btn => {
                btn.className = 'admin-nav-btn bg-white/5 hover:bg-white/10 text-slate-200 font-semibold px-3 py-2 rounded-xl text-left flex items-center justify-between';
            });
            const activeBtn = document.getElementById(`admin-nav-${tabName}`);
            if (activeBtn && !activeBtn.classList.contains('hidden')) {
                activeBtn.className = 'admin-nav-btn bg-orange-500 text-white font-bold px-3 py-2 rounded-xl text-left flex items-center justify-between';
            }

            if (tabName === 'overview' && hasStaffPermission('finance.read')) renderOverviewDashboard();
            if (tabName === 'orders' && hasStaffPermission('orders.read')) renderAdminOrders();
            if (tabName === 'products' && hasStaffPermission('catalog.read')) renderAdminProducts();
            if (tabName === 'promos' && hasStaffPermission('catalog.read')) renderAdminPromos();
            if (tabName === 'customers' && hasStaffPermission('customers.read')) renderAdminCustomers();
            if (tabName === 'requests' && hasStaffPermission('requests.manage')) renderAdminRequests();
            if (tabName === 'reports' && hasStaffPermission('finance.read')) renderAdminReports();
            if (tabName === 'staff' && hasStaffPermission('staff.manage') && typeof loadStaffMembers === 'function') loadStaffMembers();
            if (tabName === 'security' && typeof refreshAdminSecurityState === 'function') refreshAdminSecurityState();
        }
