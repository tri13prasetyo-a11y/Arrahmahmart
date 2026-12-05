/* Application event registration and startup.
 * Loaded in order by index.html. Shared globals live in 00-core.js.
 * Keep this as a classic script until the gradual ES-module migration.
 */
// ================= INISIALISASI APLIKASI =================
        window.addEventListener('hashchange', handleRouteChange);
        document.addEventListener('DOMContentLoaded', async () => {
            if (IS_PREVIEW_MODE) document.getElementById('preview-mode-banner')?.classList.remove('hidden');
            restoreCartState();
            hydrateFromCache();
            updateCartUI();
            handleRouteChange();
            await syncFromCloud(false);
            await restoreCustomerSession();
        });
