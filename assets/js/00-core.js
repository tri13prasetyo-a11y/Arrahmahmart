/* Core configuration, shared state, utilities, pricing helpers and cloud synchronization.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= KONFIGURASI SUPABASE =================
        const SUPABASE_URL = 'https://oeoskmyvumfwihbrmfkx.supabase.co';
        const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_VriQAQ-FC3JGp7-ojoEGHw_YoU5RCDu';
        const PRODUCTION_HOSTS = ['arrahmahmart.vercel.app', 'arrahmahmart-tri-c499.vercel.app', 'arrahmahmart-git-main-tri-c499.vercel.app'];
        const IS_PREVIEW_MODE = !PRODUCTION_HOSTS.includes(window.location.hostname);
        const previewReadOnlyFetch = async (input, init = {}) => {
            const method = String(init.method || input?.method || 'GET').toUpperCase();
            if (['GET', 'HEAD', 'OPTIONS'].includes(method)) return fetch(input, init);
            return new Response(JSON.stringify({ message: 'Mode pratinjau hanya mengizinkan pembacaan data.' }), {
                status: 403,
                headers: { 'Content-Type': 'application/json' }
            });
        };
        const sbClient = window.supabase ? window.supabase.createClient(
            SUPABASE_URL,
            SUPABASE_PUBLISHABLE_KEY,
            IS_PREVIEW_MODE ? {
                global: { fetch: previewReadOnlyFetch },
                auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
            } : undefined
        ) : null;

        // Customer OTP has a separate Auth storage namespace. It cannot replace
        // an admin/staff session when both are used in the same browser.
        const customerAuthClient = window.supabase && !IS_PREVIEW_MODE
            ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
                auth: {
                    storageKey: 'am_customer_auth_v1',
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: false
                }
            })
            : null;

        // ================= STATE GLOBAL =================
        const CATALOG_CACHE_KEY = 'am_catalog_cache_v4';
        const CART_STORAGE_KEY = 'am_cart_state_v3';
        const CUSTOMER_PHONE_KEY = 'am_customer_phone_v3';

        let products = [];
        let vouchers = [];
        let bundles = [];
        let tebusMurahList = [];
        let orders = [];
        let customersList = [];
        let productRequests = [];
        let storeSettings = {
            id: null,
            store_name: 'ArrahmahMart',
            store_tagline: 'belanja anda sedekah anda',
            admin_wa: '6281234567890',
            store_address: 'Surabaya, Jawa Timur',
            logo_url: '',
            bank_accounts: '',
            points_enabled: true,
            point_value_rupiah: 100
        };

        let cart = [];
        let appliedVoucher = null;
        let customerCategoryFilter = 'all';
        let verifiedCustomerPhone = '';
        let currentCustomerPoints = 0;
        let customerPrivateOrders = [];
        let isAdminLoggedIn = false;
        let currentStaffProfile = null;
        let currentStaffRole = null;
        let currentStaffPermissions = new Set();
        let currentAdminAal = 'aal1';
        let bundleDraftItems = [];

        const STAFF_ROLE_PERMISSIONS = {
            owner: [
                'catalog.read', 'products.write', 'products.delete',
                'promotions.write', 'promotions.delete',
                'orders.read', 'orders.update', 'orders.delete',
                'customers.read', 'customers.update', 'points.adjust',
                'requests.manage', 'content.manage', 'reports.read',
                'finance.read', 'settings.manage', 'staff.manage',
                'audit.read', 'quota.manage'
            ],
            manager: [
                'catalog.read', 'products.write', 'products.delete',
                'promotions.write', 'promotions.delete',
                'orders.read', 'orders.update', 'customers.read',
                'requests.manage', 'content.manage'
            ],
            staff: [
                'catalog.read', 'products.write', 'promotions.write',
                'requests.manage'
            ]
        };

        const STAFF_MFA_PERMISSIONS = new Set([
            'products.write', 'products.delete',
            'promotions.write', 'promotions.delete',
            'orders.read', 'orders.update', 'orders.delete',
            'customers.read', 'customers.update', 'points.adjust',
            'requests.manage', 'content.manage',
            'reports.read', 'finance.read', 'settings.manage',
            'staff.manage', 'audit.read', 'quota.manage'
        ]);

        function hasStaffPermission(permission) {
            if (permission === 'security.read') return Boolean(isAdminLoggedIn);
            if (!currentStaffPermissions.has(permission)) return false;
            if (STAFF_MFA_PERMISSIONS.has(permission) && currentAdminAal !== 'aal2') return false;
            return true;
        }
        let salesChartInstance = null;
        let sessionTransferBytes = 0;
        let cloudSyncPromise = null;
        const SCRIPT_LOAD_PROMISES = new Map();

        // ================= UTILITAS UMUM =================
        function escapeHtml(str) {
            return String(str ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#039;');
        }

        function normalizeIdPhone(raw) {
            let digits = String(raw || '').replace(/\D/g, '');
            if (!digits) return '';
            if (digits.startsWith('0')) digits = '62' + digits.slice(1);
            else if (digits.startsWith('8')) digits = '62' + digits;
            return digits;
        }

        function normalizeStoreSettings(row) {
            const value = { ...(row || {}) };
            if (value.tagline !== undefined) value.store_tagline = value.tagline;
            if (value.wa_admin !== undefined) value.admin_wa = value.wa_admin;
            if (value.store_address == null) value.store_address = storeSettings.store_address || '';
            return value;
        }

        function isOfferWithinDateRange(offer, now = new Date()) {
            if (!offer) return false;
            const parseBoundary = (value, isEnd) => {
                const raw = String(value || '').trim();
                if (!raw) return null;
                const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
                const parsed = new Date(dateOnly ? `${raw}T${isEnd ? '23:59:59.999' : '00:00:00'}` : raw);
                return Number.isNaN(parsed.getTime()) ? null : parsed;
            };
            const start = parseBoundary(offer.start_date, false);
            const end = parseBoundary(offer.end_date, true);
            return (!start || now >= start) && (!end || now <= end);
        }

        function updateCloudStatusBanner(message = '') {
            const banner = document.getElementById('cloud-status-banner');
            if (!banner) return;
            if (!message) {
                banner.textContent = '';
                banner.classList.add('hidden');
                return;
            }
            banner.textContent = message;
            banner.classList.remove('hidden');
        }

        function blockPreviewWrite(action) {
            if (!IS_PREVIEW_MODE) return false;
            showToast(`${action || 'Aksi ini'} dinonaktifkan pada mode pratinjau.`, true);
            return true;
        }

        function loadScriptOnce(src, globalName) {
            if (globalName && window[globalName]) return Promise.resolve(window[globalName]);
            if (SCRIPT_LOAD_PROMISES.has(src)) return SCRIPT_LOAD_PROMISES.get(src);

            const promise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = src;
                script.async = true;
                script.onload = () => {
                    if (globalName && !window[globalName]) {
                        reject(new Error(`Library ${globalName} berhasil dimuat tetapi global tidak tersedia.`));
                        return;
                    }
                    resolve(globalName ? window[globalName] : true);
                };
                script.onerror = () => reject(new Error(`Gagal memuat library: ${src}`));
                document.head.appendChild(script);
            }).catch(error => {
                SCRIPT_LOAD_PROMISES.delete(src);
                throw error;
            });

            SCRIPT_LOAD_PROMISES.set(src, promise);
            return promise;
        }

        function ensureXlsxLibrary() {
            return loadScriptOnce('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', 'XLSX');
        }

        function ensureChartLibrary() {
            return loadScriptOnce('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js', 'Chart');
        }

        function safeCacheImage(value) {
            const image = String(value || '');
            return /^data:image\\//i.test(image) ? '' : image;
        }

        function buildPublicCatalogCache() {
            const safeProducts = products.map(({ hpp, img, ...item }) => ({
                ...item,
                image_url: safeCacheImage(item.image_url)
            }));
            const safeBundles = bundles.map(({ total_hpp, admin_pin, ...item }) => ({
                ...item,
                image_url: safeCacheImage(item.image_url),
                items: Array.isArray(item.items) ? item.items.map(({ hpp, cost, total_hpp, admin_pin, ...part }) => part) : []
            }));
            const safeTebus = tebusMurahList.map(({ hpp, admin_pin, ...item }) => ({
                ...item,
                image_url: safeCacheImage(item.image_url)
            }));
            const safeVouchers = vouchers.map(({ admin_pin, delete_auth_code, ...item }) => item);
            const safeSettings = {
                id: storeSettings.id,
                store_name: storeSettings.store_name,
                store_tagline: storeSettings.store_tagline,
                admin_wa: storeSettings.admin_wa,
                store_address: storeSettings.store_address,
                logo_url: safeCacheImage(storeSettings.logo_url),
                bank_accounts: storeSettings.bank_accounts,
                points_enabled: storeSettings.points_enabled,
                point_value_rupiah: storeSettings.point_value_rupiah,
                point_value: storeSettings.point_value,
                point_min_spend: storeSettings.point_min_spend,
                point_earn_amount: storeSettings.point_earn_amount
            };
            return {
                version: 4,
                products: safeProducts,
                vouchers: safeVouchers,
                bundles: safeBundles,
                tebusMurahList: safeTebus,
                storeSettings: safeSettings,
                savedAt: Date.now()
            };
        }

        function showToast(msg, isError = false) {
            const box = document.getElementById('toast-box');
            const msgEl = document.getElementById('toast-msg');
            if (!box || !msgEl) return;
            msgEl.textContent = msg;
            msgEl.className = `${isError ? 'bg-rose-600' : 'bg-slate-900/95'} text-white text-xs font-semibold px-4 py-2.5 rounded-full shadow-lg border border-white/10`;
            box.classList.remove('opacity-0', '-translate-y-2');
            clearTimeout(window.__toastTimer);
            window.__toastTimer = setTimeout(() => {
                box.classList.add('opacity-0', '-translate-y-2');
            }, 3000);
        }

        function trackTransferBytes(data) {
            try {
                sessionTransferBytes += new Blob([JSON.stringify(data)]).size;
                const badge = document.getElementById('quota-usage-badge');
                if (badge) badge.textContent = `${(sessionTransferBytes / 1024).toFixed(1)} KB`;
            } catch (e) {}
        }

        function saveCartState() {
            try {
                localStorage.setItem(CART_STORAGE_KEY, JSON.stringify({ cart, appliedVoucher }));
            } catch (e) {}
        }

        function restoreCartState() {
            try {
                const raw = localStorage.getItem(CART_STORAGE_KEY);
                if (!raw) return;
                const parsed = JSON.parse(raw);
                if (Array.isArray(parsed.cart)) cart = parsed.cart;
                if (parsed.appliedVoucher) appliedVoucher = parsed.appliedVoucher;
            } catch (e) {}
        }

        // ================= HELPER POIN & HARGA PROMO =================
        function getBundlePoints(bundle) {
            const items = Array.isArray(bundle?.items) ? bundle.items : [];
            return items.reduce((sum, it) => {
                const prod = products.find(p => String(p.id) === String(it.product_id));
                const unitPts = Number(prod?.points ?? it.points ?? 0);
                return sum + (unitPts * Number(it.qty || 1));
            }, 0);
        }

        function getBundleNormalTotal(bundle) {
            const items = Array.isArray(bundle?.items) ? bundle.items : [];
            return items.reduce((sum, it) => {
                const prod = products.find(p => String(p.id) === String(it.product_id));
                const unitPrice = prod ? Number(prod.price || 0) : Number(it.price || 0);
                return sum + (unitPrice * Number(it.qty || 1));
            }, 0);
        }

        function getTebusPoints(tebusItem) {
            const prod = products.find(p => String(p.id) === String(tebusItem?.product_id));
            return Number(prod?.points || 0);
        }

        function refreshCartItemsFromCatalog() {
            if (!products.length || !cart.length) return;
            for (let i = cart.length - 1; i >= 0; i--) {
                const c = cart[i];
                if (c.type === 'product') {
                    const prod = products.find(p => String(p.id) === String(c.productId));
                    if (prod) {
                        c.price = getUnitPriceForProduct(prod, c.qty);
                        c.points = Number(prod.points || 0);
                    }
                } else if (c.type === 'bundle') {
                    const b = bundles.find(x => String(x.id) === String(c.bundleId));
                    if (b) {
                        c.price = Number(b.bundle_price || 0);
                        c.points = getBundlePoints(b);
                    }
                } else if (c.type === 'tebus') {
                    const tm = tebusMurahList.find(x => String(x.id) === String(c.tebusId));
                    if (tm) {
                        c.price = Number(tm.tebus_price || 0);
                        c.points = getTebusPoints(tm);
                    }
                }
            }
            syncTebusQuotaInCart(false);
            saveCartState();
        }

        // ================= CACHE & SINKRONISASI CLOUD =================
        function hydrateFromCache() {
            try {
                // Hapus cache v3 yang mungkin pernah menyimpan kolom admin.
                localStorage.removeItem('am_catalog_cache_v3');
                const raw = localStorage.getItem(CATALOG_CACHE_KEY);
                if (!raw) return;
                const cached = JSON.parse(raw);
                if (cached.version !== 4) return;
                if (Array.isArray(cached.products)) products = cached.products;
                if (Array.isArray(cached.vouchers)) vouchers = cached.vouchers;
                if (Array.isArray(cached.bundles)) bundles = cached.bundles;
                if (Array.isArray(cached.tebusMurahList)) tebusMurahList = cached.tebusMurahList;
                if (cached.storeSettings && typeof cached.storeSettings === 'object') {
                    storeSettings = normalizeStoreSettings({ ...storeSettings, ...cached.storeSettings });
                }
                refreshCartItemsFromCatalog();
                applyStoreSettingsToUI();
                renderCatalog();
            } catch (e) {
                console.warn('Cache katalog tidak dapat dipakai:', e);
            }
        }

        function saveCatalogToCache() {
            try {
                localStorage.setItem(CATALOG_CACHE_KEY, JSON.stringify(buildPublicCatalogCache()));
            } catch (e) {
                // Cache bersifat opsional; kegagalan penyimpanan tidak boleh menghentikan toko.
                console.warn('Cache katalog dilewati karena kapasitas penyimpanan:', e);
            }
        }

        function applyStoreSettingsToUI() {
            const titleEl = document.getElementById('store-title-display');
            const tagEl = document.getElementById('store-tagline-display');
            const logoContainer = document.getElementById('header-logo-container');
            const footerName = document.getElementById('footer-store-name');
            const footerAddr = document.getElementById('footer-store-address');

            if (titleEl) titleEl.textContent = storeSettings.store_name || 'ArrahmahMart';
            if (tagEl) tagEl.textContent = storeSettings.store_tagline || 'belanja anda sedekah anda';
            if (logoContainer) {
                if (storeSettings.logo_url) {
                    logoContainer.innerHTML = `<img src="${escapeHtml(storeSettings.logo_url)}" alt="Logo Toko" class="w-full h-full object-contain">`;
                } else {
                    const initials = (storeSettings.store_name || 'AM').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase() || 'AM';
                    logoContainer.innerHTML = `<span class="text-orange-600 font-extrabold text-xs text-center leading-tight">${escapeHtml(initials)}</span>`;
                }
            }
            if (footerName) footerName.textContent = `${storeSettings.store_name || 'ArrahmahMart'} — ${storeSettings.store_tagline || 'Belanja Anda Sedekah Anda'}`;
            if (footerAddr) footerAddr.textContent = storeSettings.store_address || 'Surabaya, Jawa Timur';

            const pointsEnabled = storeSettings.points_enabled !== false;
            const stripPointsBlock = document.getElementById('strip-points-block');
            const stripPointsDivider = document.getElementById('strip-points-divider');
            const modalPointsBox = document.getElementById('modal-points-box');
            if (stripPointsBlock) {
                stripPointsBlock.classList.toggle('hidden', !pointsEnabled);
                stripPointsBlock.classList.toggle('flex', pointsEnabled);
            }
            if (stripPointsDivider) stripPointsDivider.classList.toggle('hidden', !pointsEnabled);
            if (modalPointsBox) {
                modalPointsBox.classList.toggle('hidden', !pointsEnabled);
                modalPointsBox.classList.toggle('flex', pointsEnabled);
            }
            if (!pointsEnabled) {
                const cb = document.getElementById('use-points-checkbox');
                if (cb) cb.checked = false;
            }

            const paySelect = document.getElementById('order-payment');
            if (paySelect) {
                const currentVal = paySelect.value;
                const banks = String(storeSettings.bank_accounts || '')
                    .split('\n')
                    .map(s => s.trim())
                    .filter(Boolean);
                let opts = `<option value="COD / Bayar di Tempat">COD / Bayar di Tempat</option>`;
                banks.forEach(b => {
                    opts += `<option value="${escapeHtml(b)}">${escapeHtml(b)}</option>`;
                });
                paySelect.innerHTML = opts;
                if ([...paySelect.options].some(o => o.value === currentVal)) {
                    paySelect.value = currentVal;
                }
            }

            const setStoreName = document.getElementById('set-store-name');
            if (setStoreName) {
                setStoreName.value = storeSettings.store_name || '';
                document.getElementById('set-store-tagline').value = storeSettings.store_tagline || '';
                document.getElementById('set-admin-wa').value = storeSettings.admin_wa || '';
                document.getElementById('set-store-address').value = storeSettings.store_address || '';
                const isBase64Logo = String(storeSettings.logo_url || '').startsWith('data:image');
                document.getElementById('set-store-logo-url').value = isBase64Logo ? '' : (storeSettings.logo_url || '');
                document.getElementById('set-bank-accounts').value = storeSettings.bank_accounts || '';
                const enabledEl = document.getElementById('set-points-enabled');
                if (enabledEl) enabledEl.checked = pointsEnabled;
                document.getElementById('set-point-value').value = Number(storeSettings.point_value_rupiah ?? 10);
            }
        }

        async function syncFromCloud(manual = false) {
            if (!sbClient) return;
            if (cloudSyncPromise) {
                await cloudSyncPromise;
                if (!manual) return;
            }

            cloudSyncPromise = (async () => {
                try {
                    const canReadCatalogue = isAdminLoggedIn && hasStaffPermission('catalog.read');
                    const canReadPrivateSettings = isAdminLoggedIn && hasStaffPermission('settings.manage');
                    const prodSource = canReadCatalogue ? 'products' : 'public_products';
                    const voucherSource = canReadCatalogue ? 'vouchers' : 'public_vouchers';
                    const bundleSource = canReadCatalogue ? 'bundles' : 'public_bundles';
                    const tebusSource = canReadCatalogue ? 'tebus_murah' : 'public_tebus_murah';
                    const settingsSource = canReadPrivateSettings ? 'store_settings' : 'public_store_settings';
                    const productColumns = 'id,name,price,promo_price,stock,points,variants,tier_prices,img_fit,image_url,created_at';
                    const bundleColumns = 'id,name,theme,product_1_id,product_2_id,product_3_id,product_4_id,product_5_id,original_price,promo_price,bundle_price,image_url,start_date,end_date,created_at,is_active,items_public';
                    const settingsColumns = canReadPrivateSettings
                        ? 'id,store_name,tagline,wa_admin,store_address,logo_url,bank_accounts,points_enabled,point_value_rupiah'
                        : '*';
                    const [prodRes, vouchRes, bundleRes, tebusRes, setRes] = await Promise.all([
                        canReadCatalogue
                            ? sbClient.from(prodSource).select(productColumns).order('created_at', { ascending: false })
                            : sbClient.from(prodSource).select('*').order('created_at', { ascending: false }),
                        sbClient.from(voucherSource).select('*').order('created_at', { ascending: false }),
                        canReadCatalogue
                            ? sbClient.from(bundleSource).select(bundleColumns).order('created_at', { ascending: false })
                            : sbClient.from(bundleSource).select('*').order('created_at', { ascending: false }),
                        sbClient.from(tebusSource).select('*').order('created_at', { ascending: false }),
                        sbClient.from(settingsSource).select(settingsColumns).limit(1)
                    ]);

                    const syncIssues = [prodRes, vouchRes, bundleRes, tebusRes, setRes].filter(result => result.error);
                    updateCloudStatusBanner(syncIssues.length
                        ? 'Sebagian data toko belum berhasil diperbarui. Katalog terakhir yang tersimpan tetap ditampilkan; coba Muat Ulang beberapa saat lagi.'
                        : '');

                    if (!prodRes.error && Array.isArray(prodRes.data)) {
                        products = prodRes.data;
                        if (canReadCatalogue && hasStaffPermission('finance.read')) {
                            const { data: costRows, error: costError } = await sbClient.rpc('get_owner_product_costs');
                            if (!costError && Array.isArray(costRows)) {
                                const costMap = new Map(costRows.map(row => [String(row.product_id), Number(row.hpp || 0)]));
                                products = products.map(product => ({ ...product, hpp: costMap.get(String(product.id)) ?? 0 }));
                            } else if (costError) {
                                console.warn('Data HPP produk belum dapat dimuat:', costError.message);
                            }
                        }
                        trackTransferBytes(prodRes.data);
                    } else if (prodRes.error) {
                        console.warn('Katalog produk gagal dimuat:', prodRes.error.message);
                    }
                    if (!vouchRes.error && Array.isArray(vouchRes.data)) vouchers = vouchRes.data;
                    else if (vouchRes.error) console.warn('Voucher gagal dimuat:', vouchRes.error.message);
                    if (!bundleRes.error && Array.isArray(bundleRes.data)) {
                        bundles = canReadCatalogue
                            ? bundleRes.data.map(bundle => ({ ...bundle, items: Array.isArray(bundle.items_public) ? bundle.items_public : [] }))
                            : bundleRes.data;
                    } else if (bundleRes.error) console.warn('Bundling gagal dimuat:', bundleRes.error.message);
                    if (!tebusRes.error && Array.isArray(tebusRes.data)) tebusMurahList = tebusRes.data;
                    else if (tebusRes.error) console.warn('Tebus murah gagal dimuat:', tebusRes.error.message);
                    if (!setRes.error && Array.isArray(setRes.data) && setRes.data[0]) {
                        storeSettings = normalizeStoreSettings({ ...storeSettings, ...setRes.data[0] });
                    } else if (setRes.error) {
                        console.warn('Pengaturan toko gagal dimuat:', setRes.error.message);
                    }

                    refreshCartItemsFromCatalog();
                    applyStoreSettingsToUI();
                    saveCatalogToCache();
                    renderCatalog();
                    updateCartUI();

                    if (verifiedCustomerPhone) await loadCustomerPrivateData();
                    if (isAdminLoggedIn) await syncAdminPrivateTables();
                    if (manual) showToast('Data toko & poin berhasil diperbarui!');
                } catch (err) {
                    console.error('Sync cloud error:', err);
                    updateCloudStatusBanner('Koneksi ke server sedang terganggu. Data katalog terakhir yang tersimpan tetap ditampilkan.');
                    if (manual) showToast('Gagal terhubung ke server, memakai data lokal.', true);
                }
            })();

            try {
                await cloudSyncPromise;
            } finally {
                cloudSyncPromise = null;
            }
        }

        async function syncAdminPrivateTables() {
            if (!sbClient || !isAdminLoggedIn) return;
            try {
                const canReadOrders = hasStaffPermission('orders.read');
                const canReadCustomers = hasStaffPermission('customers.read');
                const canReadRequests = hasStaffPermission('requests.manage');

                const [ordRes, custRes, reqRes] = await Promise.all([
                    canReadOrders
                        ? sbClient.from('orders').select('id,iso_date,display_date,name,phone,address,subtotal,total_discount,final_total,shipping,payment,status,paid_date,checkout_discount,order_time,created_at,request_id,order_code,customer_name,customer_phone,customer_address,shipping_method,payment_method,items_summary,voucher_discount,points_discount,points_earned,total_amount,payment_status,discount_amount,voucher_code,note').order('created_at', { ascending: false })
                        : Promise.resolve({ data: [], error: null }),
                    canReadCustomers
                        ? sbClient.from('customers').select('*').order('points', { ascending: false })
                        : Promise.resolve({ data: [], error: null }),
                    canReadRequests
                        ? sbClient.from('product_requests').select('*').order('created_at', { ascending: false })
                        : Promise.resolve({ data: [], error: null })
                ]);

                orders = !ordRes.error && Array.isArray(ordRes.data) ? ordRes.data : [];
                if (canReadOrders && hasStaffPermission('finance.read')) {
                    const { data: financeRows, error: financeError } = await sbClient.rpc('get_owner_finance_orders');
                    if (!financeError && Array.isArray(financeRows)) {
                        const financeMap = new Map(financeRows.map(row => [String(row.order_id), row]));
                        orders = orders.map(order => ({ ...order, ...(financeMap.get(String(order.id)) || {}) }));
                    } else if (financeError) {
                        console.warn('Snapshot keuangan pesanan belum dapat dimuat:', financeError.message);
                    }
                }
                customersList = !custRes.error && Array.isArray(custRes.data) ? custRes.data : [];
                productRequests = !reqRes.error && Array.isArray(reqRes.data) ? reqRes.data : [];

                if (hasStaffPermission('finance.read') && typeof window.Chart === 'undefined') {
                    try {
                        await ensureChartLibrary();
                    } catch (libraryError) {
                        console.warn('Grafik admin tidak dimuat:', libraryError);
                    }
                }

                if (hasStaffPermission('finance.read')) {
                    renderOverviewDashboard();
                    renderAdminReports();
                }
                if (hasStaffPermission('orders.read')) renderAdminOrders();
                if (hasStaffPermission('catalog.read')) {
                    renderAdminProducts();
                    renderAdminPromos();
                }
                if (hasStaffPermission('customers.read')) renderAdminCustomers();
                if (hasStaffPermission('requests.manage')) renderAdminRequests();
            } catch (e) {
                console.error('Sync admin tables error:', e);
            }
        }
