/* Routing, Supabase Auth and admin authorization.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= ROUTING & AUTH ADMIN =================
        function handleRouteChange() {
            const hash = window.location.hash || '#customer';
            if (IS_PREVIEW_MODE && hash.startsWith('#admin')) {
                showToast('Panel admin dinonaktifkan pada mode pratinjau.', true);
                window.location.hash = '#customer';
                return;
            }
            const custView = document.getElementById('view-customer');
            const adminView = document.getElementById('view-admin');
            const mobileBar = document.getElementById('mobile-bottom-cart-bar');

            if (hash.startsWith('#admin')) {
                if (custView) custView.classList.add('hidden');
                if (adminView) adminView.classList.remove('hidden');
                if (mobileBar) mobileBar.classList.add('hidden');
                checkAdminAuthState();
            } else {
                if (custView) custView.classList.remove('hidden');
                if (adminView) adminView.classList.add('hidden');
                if (mobileBar) mobileBar.classList.remove('hidden');
            }
        }

        async function checkAdminAuthState() {
            if (!sbClient || IS_PREVIEW_MODE) return;
            const { data: sessionData, error: sessionError } = await sbClient.auth.getSession();
            const user = !sessionError ? sessionData?.session?.user : null;
            const loginBox = document.getElementById('admin-login-box');
            const dashBox = document.getElementById('admin-dashboard-box');
            let adminAllowed = false;

            if (user) {
                const { data: adminResult, error: adminError } = await sbClient.rpc('is_admin');
                adminAllowed = !adminError && adminResult === true;
            }

            isAdminLoggedIn = adminAllowed;
            if (adminAllowed) {
                if (loginBox) loginBox.classList.add('hidden');
                if (dashBox) {
                    dashBox.classList.remove('hidden');
                    dashBox.classList.add('grid');
                }
                const emailLabel = document.getElementById('admin-logged-email');
                if (emailLabel) emailLabel.textContent = user.email || 'Admin';
                await syncFromCloud(false);
            } else {
                if (loginBox) loginBox.classList.remove('hidden');
                if (dashBox) {
                    dashBox.classList.add('hidden');
                    dashBox.classList.remove('grid');
                }
                if (user) showToast('Akun berhasil login, tetapi belum terdaftar sebagai admin toko.', true);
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
            storeSettings.delete_auth_code = '';
            showToast('Anda telah keluar dari Panel Admin.');
            checkAdminAuthState();
        }

        function switchAdminTab(tabName) {
            document.querySelectorAll('.admin-tab-panel').forEach(p => p.classList.add('hidden'));
            const activePanel = document.getElementById(`admin-tab-${tabName}`);
            if (activePanel) activePanel.classList.remove('hidden');

            document.querySelectorAll('.admin-nav-btn').forEach(btn => {
                btn.className = 'admin-nav-btn bg-white/5 hover:bg-white/10 text-slate-200 font-semibold px-3 py-2 rounded-xl text-left flex items-center justify-between';
            });
            const activeBtn = document.getElementById(`admin-nav-${tabName}`);
            if (activeBtn) {
                activeBtn.className = 'admin-nav-btn bg-orange-500 text-white font-bold px-3 py-2 rounded-xl text-left flex items-center justify-between';
            }

            if (tabName === 'overview') renderOverviewDashboard();
            if (tabName === 'orders') renderAdminOrders();
            if (tabName === 'products') renderAdminProducts();
            if (tabName === 'promos') renderAdminPromos();
            if (tabName === 'customers') renderAdminCustomers();
            if (tabName === 'requests') renderAdminRequests();
            if (tabName === 'reports') renderAdminReports();
        }
